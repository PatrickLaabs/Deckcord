from aiohttp.web import (  # type: ignore
    Application,
    HTTPForbidden,
    get,
    WebSocketResponse,
    AppRunner,
    TCPSite,
)
from asyncio import wait_for, sleep, create_task, create_subprocess_exec
import aiohttp_cors  # type: ignore
from json import dumps
from pathlib import Path
from subprocess import PIPE

import sys

from decky import logger, DECKY_PLUGIN_DIR, DECKY_PLUGIN_VERSION, DECKY_USER, DECKY_USER_HOME, emit  # type: ignore
from aiohttp import ClientSession, ClientTimeout  # type: ignore
from ssl import create_default_context
from pwd import getpwnam
from logging import INFO

sys.path.append(DECKY_PLUGIN_DIR)

from tab_utils.tab import (
    create_discord_tab,
    setup_discord_tab,
    boot_discord,
    setOSK,
)
from tab_utils.cdp import Tab, get_tab
from discord_client.event_handler import EventHandler

logger.setLevel(INFO)

USER_UID = getpwnam(DECKY_USER).pw_uid
USER_RUNTIME_DIR = f"/run/user/{USER_UID}"

# The backend is only meant to be reached by the Discord tab running inside
# the Steam client on this device.
BIND_HOST = "127.0.0.1"
ALLOWED_ORIGINS = {"https://discord.com"}


async def stream_watcher(stream, is_err=False):
    async for line in stream:
        line = line.decode("utf-8")
        if not line.strip():
            continue
        if is_err:
            logger.debug("ERROR: " + line)
        else:
            logger.debug(line)


RELEASES_API = "https://api.github.com/repos/PatrickLaabs/Deckcord/releases/latest"
RELEASE_ASSET = "Deckcord.zip"


def parse_version(v: str):
    """'v1.2.3' / '1.2.3' -> (1, 2, 3); anything unparsable sorts lowest."""
    try:
        return tuple(int(x) for x in v.strip().lstrip("v").split("-")[0].split("."))
    except ValueError:
        return ()


# The CDP handle of the Discord tab, used to forward gamepad input as real
# (trusted) key events. Set on every (re)initialization.
DISCORD_TAB = None

# CDP modifier bits
ALT, CTRL, SHIFT = 1, 2, 8

# Spatial navigation, handled by gamepad_nav.js inside the Discord page.
GAMEPAD_NAV = {
    "up": "window.DECKCORD_NAV?.move('up')",
    "down": "window.DECKCORD_NAV?.move('down')",
    "left": "window.DECKCORD_NAV?.move('left')",
    "right": "window.DECKCORD_NAV?.move('right')",
    "confirm": "window.DECKCORD_NAV?.activate()",
}

# action -> (key, code, windowsVirtualKeyCode, modifiers)
GAMEPAD_KEYS = {
    "back": ("Escape", "Escape", 27, 0),
    "next": ("Tab", "Tab", 9, 0),
    "prev": ("Tab", "Tab", 9, SHIFT),
    "page_up": ("PageUp", "PageUp", 33, 0),
    "page_down": ("PageDown", "PageDown", 34, 0),
    "prev_channel": ("ArrowUp", "ArrowUp", 38, ALT),
    "next_channel": ("ArrowDown", "ArrowDown", 40, ALT),
    "prev_server": ("ArrowUp", "ArrowUp", 38, CTRL | ALT),
    "next_server": ("ArrowDown", "ArrowDown", 40, CTRL | ALT),
    "quick_switcher": ("k", "KeyK", 75, CTRL),
}


async def send_key(tab: Tab, key, code, vk, modifiers):
    down = {
        "type": "keyDown" if key == "Enter" and not modifiers else "rawKeyDown",
        "key": key,
        "code": code,
        "windowsVirtualKeyCode": vk,
        "nativeVirtualKeyCode": vk,
        "modifiers": modifiers,
    }
    if down["type"] == "keyDown":
        down["text"] = "\r"

    await tab._send_devtools_cmd({"method": "Input.dispatchKeyEvent", "params": down}, False)
    await tab._send_devtools_cmd({"method": "Input.dispatchKeyEvent", "params": {
        **{k: v for k, v in down.items() if k != "text"}, "type": "keyUp"}}, False)


# Startup progress, shown in the QAM while Discord is not loaded yet, so a
# stuck start can be diagnosed on the Deck without digging through logs.
STATUS = {"phase": "starting", "error": None}


def set_status(phase, error=None):
    STATUS["phase"] = phase
    STATUS["error"] = error
    if error:
        logger.error(f"[{phase}] {error}")
    else:
        logger.info(f"Startup phase: {phase}")


async def initialize():
    global DISCORD_TAB
    set_status("creating_tab")
    tab = await create_discord_tab()
    DISCORD_TAB = tab
    set_status("loading_vencord")
    await setup_discord_tab(tab)
    set_status("booting_discord")
    await boot_discord(tab)
    set_status("running")

    create_task(watchdog(tab))


async def initialize_with_retry():
    """Keep trying until Discord is up.

    Right after boot or wake-up the network or the Steam client may not be
    ready yet; a single failed attempt must not leave the plugin dead.
    """
    delay = 2
    while True:
        try:
            await initialize()
            return

        except Exception as e:
            set_status(STATUS["phase"], f"{e!r} (retrying in {delay}s)")
            await sleep(delay)
            delay = min(delay * 2, 30)


async def watchdog(tab: Tab):
    while True:
        while not tab.websocket.closed:
            await sleep(1)

        logger.info("Discord tab websocket is no longer open. Trying to reconnect...")

        try:
            await tab.open_websocket()
            logger.info("Reconnected")

        except Exception as e:
            logger.warning(f"Could not reconnect to the Discord tab: {e!r}")
            break

    logger.info("Discord has died. Re-initializing...")
    await initialize_with_retry()


class Plugin:
    server = Application()
    cors = aiohttp_cors.setup(
        server,
        defaults={
            origin: aiohttp_cors.ResourceOptions(
                expose_headers="*", allow_headers="*", allow_credentials=True
            )
            for origin in ALLOWED_ORIGINS
        },
    )
    evt_handler = EventHandler()
    last_ws: WebSocketResponse = None

    @classmethod
    async def _main(cls):
        logger.info("Starting Deckcord backend")

        # Start the local server first: the Discord page connects to it as
        # soon as it loads, and the QAM must be able to show the status.
        cls.server.add_routes(
            [
                get("/openkb", cls._openkb),
                get("/socket", cls._websocket_handler)
            ]
        )
        for r in list(cls.server.router.routes())[:-1]:
            cls.cors.add(r)

        cls.runner = AppRunner(cls.server, access_log=None)
        await cls.runner.setup()
        logger.info("Starting server.")
        await TCPSite(cls.runner, BIND_HOST, 65123).start()

        create_task(initialize_with_retry())

        cls.shared_js_tab = await get_tab("SharedJSContext")
        await cls.shared_js_tab.open_websocket()
        create_task(cls._notification_dispatcher())

        cls.webrtc_server = await create_subprocess_exec(
            "/usr/bin/python",
            str(Path(DECKY_PLUGIN_DIR) / "gst_webrtc.py"),
            env={
                "LD_LIBRARY_PATH": str(Path(DECKY_PLUGIN_DIR) / "bin"),
                "GI_TYPELIB_PATH": str(Path(DECKY_PLUGIN_DIR) / "bin/girepository-1.0"),
                "GST_PLUGIN_PATH": str(Path(DECKY_PLUGIN_DIR) / "bin/gstreamer-1.0"),
                "GST_VAAPI_ALL_DRIVERS": "1",
                "OPENSSL_CONF": "/etc/ssl/openssl.cnf",
                "DBUS_SESSION_BUS_ADDRESS": f"unix:path={USER_RUNTIME_DIR}/bus",
                "XDG_RUNTIME_DIR": USER_RUNTIME_DIR,
                "XDG_DATA_DIRS": f"{DECKY_USER_HOME}/.local/share/flatpak/exports/share:/var/lib/flatpak/exports/share:/usr/local/share:/usr/share",
                "LIBVA_DRIVER_NAME": "radeonsi",
            },
            stdout=PIPE,
            stderr=PIPE,
        )
        create_task(stream_watcher(cls.webrtc_server.stdout))
        create_task(stream_watcher(cls.webrtc_server.stderr, True))

        async for state in cls.evt_handler.yield_new_state():
            await emit("state", state)

    @classmethod
    async def _openkb(cls, request):
        await cls.shared_js_tab.ensure_open()
        await setOSK(cls.shared_js_tab, True)
        logger.info("Setting discord visibility to true")
        return "OK"

    @classmethod
    async def _websocket_handler(cls, request):
        origin = request.headers.get("Origin")
        if origin not in ALLOWED_ORIGINS:
            logger.warning(f"Rejected websocket connection from origin {origin!r}")
            raise HTTPForbidden()

        logger.info("Received websocket connection!")
        ws = WebSocketResponse(max_msg_size=0)
        await ws.prepare(request)
        await cls.evt_handler.main(ws)
        return ws

    @classmethod
    async def _notification_dispatcher(cls):
        async for notification in cls.evt_handler.yield_notification():
            logger.info("Dispatching notification")
            payload = dumps(
                {"title": notification["title"], "body": notification["body"]}
            )
            await cls.shared_js_tab.ensure_open()
            await cls.shared_js_tab.evaluate(
                f"window.DECKCORD.dispatchNotification({payload});"
            )

    @classmethod
    async def connect_ws(cls):
        await cls.shared_js_tab.ensure_open()
        await cls.shared_js_tab.evaluate(f"window.DECKCORD.connectWs()")

    @classmethod
    async def get_state(cls):
        return {**cls.evt_handler.build_state_dict(), "backend": dict(STATUS)}

    @classmethod
    async def toggle_mute(cls):
        logger.info("Toggling mute")
        return await cls.evt_handler.toggle_mute(act=True)

    @classmethod
    async def toggle_deafen(cls):
        logger.info("Toggling deafen")
        return await cls.evt_handler.toggle_deafen(act=True)

    @classmethod
    async def disconnect_vc(cls):
        logger.info("Disconnecting vc")
        return await cls.evt_handler.disconnect_vc()

    @classmethod
    async def check_for_update(cls):
        """Look up the latest GitHub release of this fork.

        Only GitHub releases of PatrickLaabs/Deckcord are considered. The
        sha256 digest GitHub publishes for the asset is passed on to Decky,
        which verifies the download before installing.
        """
        result = {"current": DECKY_PLUGIN_VERSION, "update_available": False}
        try:
            async with ClientSession(timeout=ClientTimeout(total=15)) as session:
                res = await session.get(
                    RELEASES_API,
                    headers={"Accept": "application/vnd.github+json"},
                    ssl=create_default_context(cafile="/etc/ssl/cert.pem"),
                )
                if not res.ok:
                    result["error"] = f"GitHub answered HTTP {res.status}"
                    return result
                release = await res.json()

            asset = next((a for a in release.get("assets", []) if a.get("name") == RELEASE_ASSET), None)
            latest = release.get("tag_name", "").lstrip("v")
            result["latest"] = latest
            if asset is None:
                result["error"] = f"Release {latest} has no {RELEASE_ASSET}"
                return result

            digest = asset.get("digest") or ""
            result.update({
                "url": asset["browser_download_url"],
                "hash": digest.removeprefix("sha256:") if digest.startswith("sha256:") else "",
                "notes_url": release.get("html_url"),
                "update_available": parse_version(latest) > parse_version(DECKY_PLUGIN_VERSION),
            })
        except Exception as e:
            logger.warning(f"Update check failed: {e!r}")
            result["error"] = str(e)
        return result

    @classmethod
    async def gamepad_action(cls, action):
        tab = DISCORD_TAB
        if tab is None or tab.websocket is None or tab.websocket.closed:
            return False

        if action == "compose":
            # focus the message box and bring up the Steam keyboard
            await tab.evaluate(
                "document.querySelector('[role=\"textbox\"]')?.focus()")
            await cls.shared_js_tab.ensure_open()
            await setOSK(cls.shared_js_tab, True)
            return True

        if action in GAMEPAD_NAV:
            await tab.evaluate(GAMEPAD_NAV[action])
            return True

        if action not in GAMEPAD_KEYS:
            logger.warning(f"Unknown gamepad action {action!r}")
            return False

        await send_key(tab, *GAMEPAD_KEYS[action])
        return True

    @classmethod
    async def set_ptt(cls, value):
        await cls.evt_handler.ws.send_json({"type": "$ptt", "value": value})

    @classmethod
    async def enable_ptt(cls, enabled):
        await cls.evt_handler.ws.send_json({"type": "$setptt", "enabled": enabled})

    @classmethod
    async def set_rpc(cls, game):
        logger.info("Setting RPC")
        await cls.evt_handler.ws.send_json({"type": "$rpc", "game": game})

    @classmethod
    async def get_last_channels(cls):
        return await cls.evt_handler.api.get_last_channels()

    @classmethod
    async def post_screenshot(cls, channel_id, data):
        logger.info("Posting screenshot to " + channel_id)
        r = await cls.evt_handler.api.post_screenshot(channel_id, data)

        if r:
            return True

        payload = dumps({"title": "Deckcord", "body": "Error while posting screenshot"})
        await cls.shared_js_tab.ensure_open()
        await cls.shared_js_tab.evaluate(
            f"DeckyPluginLoader.toaster.toast({payload});"
        )

    @classmethod
    async def get_screen_bounds(cls):
        return await cls.evt_handler.api.get_screen_bounds()

    @classmethod
    async def _golive(cls, stop):
        try:
            result = await wait_for(
                cls.evt_handler.api._store_access_request("$golive", stop=stop), 15)
        except Exception as e:
            result = {"error": f"No answer from Discord ({e!r})"}
        logger.info(f"Go Live {'stop' if stop else 'start'}: {result}")
        return result

    @classmethod
    async def go_live(cls):
        return await cls._golive(False)

    @classmethod
    async def stop_go_live(cls):
        return await cls._golive(True)

    @classmethod
    async def mic_webrtc_answer(cls, answer):
        await cls.evt_handler.ws.send_json({"type": "$webrtc", "payload": answer})

    @classmethod
    async def _unload(cls):
        if hasattr(cls, "webrtc_server"):
            cls.webrtc_server.kill()
            await cls.webrtc_server.wait()

        if hasattr(cls, "runner"):
            await cls.runner.shutdown()
            await cls.runner.cleanup()

        if hasattr(cls, "shared_js_tab"):
            await cls.shared_js_tab.ensure_open()
            await cls.shared_js_tab.evaluate(
                """
                window.DISCORD_TAB.m_browserView.SetVisible(false);
                window.DISCORD_TAB.Destroy();
                window.DISCORD_TAB = undefined;
            """
            )
            await cls.shared_js_tab.close_websocket()
