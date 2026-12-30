from pathlib import Path

from aiohttp import ClientSession # type: ignore
from .cdp import Tab, get_tab, get_tab_lambda
from asyncio import sleep
from logging import getLogger
from ssl import create_default_context

log = getLogger("deckcord")

VENCORD_URL = "https://raw.githubusercontent.com/Vencord/builds/main/browser.js"

async def create_discord_tab():
    while True:
        try:
            tab = await get_tab("SharedJSContext")
            break

        except Exception:
            await sleep(0.5)

    await tab.open_websocket()

    while True:
        await tab.evaluate("""
                    if (window.DISCORD_TAB !== undefined) {
                        window.DISCORD_TAB.m_browserView.SetVisible(false);
                        window.DISCORD_TAB.Destroy();
                        window.DISCORD_TAB = undefined;
                    }
                    window.DISCORD_TAB = window.DFL.Router.WindowStore.GamepadUIMainWindowInstance.CreateBrowserView("discord");
                    window.DISCORD_TAB.WIDTH = 860;
                    window.DISCORD_TAB.HEIGHT = 495;
                    window.DISCORD_TAB.m_browserView.SetBounds(0,0, window.DISCORD_TAB.WIDTH, window.DISCORD_TAB.HEIGHT);
                    window.DISCORD_TAB.m_browserView.LoadURL("data:text/plain,to_be_discord");
                        
                    DFL.Router.WindowStore.GamepadUIMainWindowInstance.m_VirtualKeyboardManager.IsShowingVirtualKeyboard.m_callbacks.m_vecCallbacks.push((e) => {
                        if (!e) {
                            const bounds = window.DISCORD_TAB.m_browserView.GetBounds();
                            if (bounds.height != window.DISCORD_TAB.HEIGHT) {
                                window.DISCORD_TAB.m_browserView.SetBounds(0,0, window.DISCORD_TAB.WIDTH, window.DISCORD_TAB.HEIGHT);
                            }
                        }
                        else {
                            const bounds = window.DISCORD_TAB.m_browserView.GetBounds();
                            if (bounds.height != window.DISCORD_TAB.HEIGHT * 0.6) {
                                window.DISCORD_TAB.m_browserView.SetBounds(0,0, window.DISCORD_TAB.WIDTH, window.DISCORD_TAB.HEIGHT * 0.6);
                            }                           
                        }
                    });
        """)
        await sleep(3)

        try:
            discord_tab = await get_tab_lambda(lambda tab: tab.url == "data:text/plain,to_be_discord")

            if discord_tab:
                await tab.close_websocket()
                return discord_tab

        except Exception as e:
            log.debug(f"Discord tab not found yet: {e!r}")


def _vencord_cache() -> Path:
    from decky import DECKY_PLUGIN_RUNTIME_DIR  # type: ignore
    return Path(DECKY_PLUGIN_RUNTIME_DIR) / "vencord-browser.js"


async def fetch_vencord():
    """Get the Vencord browser build: fresh download, else the cached copy.

    The cache lets Deckcord start without network (e.g. right after waking
    the Deck before Wi-Fi is back). Raises if neither is available.
    """
    cache = _vencord_cache()
    try:
        async with ClientSession() as session:
            res = await session.get(VENCORD_URL,
                                    ssl=create_default_context(cafile="/etc/ssl/cert.pem"),
                                    timeout=30)
            if not res.ok:
                raise RuntimeError(f"HTTP {res.status}")
            script = await res.text()

        try:
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_text(script)
        except OSError as e:
            log.warning(f"Could not cache Vencord: {e!r}")
        return script

    except Exception as e:
        if cache.exists():
            log.warning(f"Downloading Vencord failed ({e!r}), using cached copy")
            return cache.read_text()
        raise RuntimeError(f"Downloading Vencord failed and no cached copy exists: {e!r}")


async def setup_discord_tab(tab: Tab):
    await tab.open_websocket()
    await tab.enable()
    await tab._send_devtools_cmd({
        "method": "Page.addScriptToEvaluateOnNewDocument",
        "params": {
            "source": 
                "Object.hasOwn = (obj, prop) => Object.prototype.hasOwnProperty.call(obj, prop)" +
                await fetch_vencord() +
                open(Path(__file__).parent.parent.joinpath("deckcord_client.js"), "r").read() +
                open(Path(__file__).parent.parent.joinpath("webrtc_client.js"), "r").read() +
                open(Path(__file__).parent.parent.joinpath("gamepad_nav.js"), "r").read(),
            "runImmediately": True
        }
    })


async def boot_discord(tab: Tab):
    await tab._send_devtools_cmd({
        "method": "Page.navigate",
        "params": {
            "url": "https://discord.com/app",
            "transitionType": "address_bar"
        }
    })


async def setOSK(tab: Tab, state):
    if state:
        await tab.evaluate("DISCORD_TAB.m_virtualKeyboardHost.m_showKeyboard()")
    else:
        await tab.evaluate("DISCORD_TAB.m_virtualKeyboardHost.m_hideKeyboard()")
