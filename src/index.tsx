import {
  definePlugin,
  PanelSection,
  PanelSectionRow,
  staticClasses,
  Router,
  sleep,
  Focusable,
} from "@decky/ui";
import { FaDiscord } from "react-icons/fa";

import { patchMenu } from "./patches/menuPatch";
import { DiscordTab } from "./components/DiscordTab";
import {
  useDeckcordState,
  isLoaded,
  isLoggedIn,
} from "./hooks/useDeckcordState";

import { MuteButton } from "./components/buttons/MuteButton";
import { DeafenButton } from "./components/buttons/DeafenButton";
import { DisconnectButton } from "./components/buttons/DisconnectButton";
import { GoLiveButton } from "./components/buttons/GoLiveButton";
import { PushToTalkButton } from "./components/buttons/PushToTalk";
import {
  VoiceChatChannel,
  VoiceChatMembers,
} from "./components/VoiceChatViews";
import { UploadScreenshot } from "./components/UploadScreenshot";
import { OpenDiscordButton } from "./components/buttons/OpenCloseDiscordButton";
import { UpdateBanner, notifyIfUpdateAvailable } from "./components/UpdateBanner";
import { BackendStatus } from "./components/BackendStatus";
import {
  call,
  routerHook,
  toaster,
  addEventListener,
  removeEventListener,
} from "@decky/api";

declare global {
  interface Window {
    DISCORD_TAB: any;
    DECKCORD: {
      dispatchNotification: any;
      MIC_PEER_CONNECTION: any;
    };
  }
}

const Content = () => {
  const state = useDeckcordState();
  if (!state?.loaded) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        <h2>Initializing...</h2>
        <BackendStatus />
      </div>
    );
  } else if (!state?.logged_in) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          flexDirection: "column",
          paddingLeft: "15px",
        }}
      >
        <h2>Not logged in!</h2>
        {/* The Steam main menu entry depends on patching Valve's UI and can
            break with Steam updates, so always offer a direct way in. */}
        <div style={{ marginBottom: "12px", paddingRight: "15px" }}>
          <OpenDiscordButton />
        </div>
        <h3>
          Open Discord and log in (QR code works). You can also use the{" "}
          <b>
            <FaDiscord />
            Discord
          </b>{" "}
          entry in the Steam menu.
        </h3>
        <h4>If you did not log out, just wait for a few seconds.</h4>
      </div>
    );
  } else {
    return (
      <PanelSection>
        <div style={{ marginBottom: "12px" }}>
          <PanelSectionRow>
            <OpenDiscordButton />
          </PanelSectionRow>
        </div>
        <div style={{ marginBottom: "12px" }}>
          <PanelSectionRow>
            <Focusable style={{ display: "flex", justifyContent: "center" }}>
              <MuteButton />
              <DeafenButton />
              <DisconnectButton />
              <GoLiveButton />
            </Focusable>
          </PanelSectionRow>
        </div>
        <div style={{ marginBottom: "12px" }}>
          <PanelSectionRow>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <PushToTalkButton />
            </div>
          </PanelSectionRow>
        </div>
        <hr></hr>
        <div style={{ marginBottom: "12px" }}>
          <PanelSectionRow>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <img
                src={
                  "https://cdn.discordapp.com/avatars/" +
                  state?.me?.id +
                  "/" +
                  state?.me?.avatar +
                  ".webp"
                }
                width={32}
                height={32}
                style={{ display: "block", borderRadius: "50%" }}
              />
              {state?.me?.username}
            </span>
          </PanelSectionRow>
        </div>
        <div style={{ marginBottom: "12px" }}>
          <PanelSectionRow>
            <VoiceChatChannel />
            <VoiceChatMembers />
          </PanelSectionRow>
        </div>
        <hr></hr>
        <PanelSectionRow>
          <UploadScreenshot />
        </PanelSectionRow>
      </PanelSection>
    );
  }
};

export default definePlugin(() => {
  window.DECKCORD = {
    dispatchNotification: (payload: { title: string; body: string }) => {
      console.log("Dispatching Deckcord notification: ", payload);
      toaster.toast(payload);
    },
    MIC_PEER_CONNECTION: undefined,
  };

  let peerConnection: RTCPeerConnection;
  const webrtcEventListener = async (data: any) => {
    if (!data.webrtc) return;
    data = data.webrtc;
    console.log(data);
    if (data.offer) {
      console.log("Deckcord: Starting RTC connection");
      if (peerConnection) peerConnection.close();
      peerConnection = new RTCPeerConnection();
      window.DECKCORD.MIC_PEER_CONNECTION = peerConnection;
      const localStream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        },
      });
      localStream.getTracks().forEach((track) => {
        peerConnection.addTrack(track, localStream);
      });
      await peerConnection.setRemoteDescription(
        new RTCSessionDescription(data.offer)
      );
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      console.log("Deckcord: Sending RTC Answer");
      await call("mic_webrtc_answer", answer);
    } else if (data.ice) {
      try {
        while (peerConnection.remoteDescription == null) await sleep(10);
        await peerConnection.addIceCandidate(data.ice);
      } catch (e) {
        console.error("Deckcord: Error adding received ice candidate", e);
      }
    }
  };
  addEventListener("state", webrtcEventListener);

  let settingsChangeUnregister: any;
  const appLifetimeUnregister =
    SteamClient.GameSessions.RegisterForAppLifetimeNotifications(async () => {
      await sleep(500);
      setPlaying();
    }).unregister;
  const unpatchMenu = patchMenu();
  notifyIfUpdateAvailable();

  const setPlaying = () => {
    const app = Router.MainRunningApp;
    call("set_rpc", app !== undefined ? app?.display_name : null);
  };

  let lastDisplayIsExternal = false;
  (async () => {
    await isLoaded();

    settingsChangeUnregister = SteamClient.Settings.RegisterForSettingsChanges(
      async (settings: any) => {
        if (settings.bDisplayIsExternal != lastDisplayIsExternal) {
          lastDisplayIsExternal = settings.bDisplayIsExternal;
          const bounds: any = await call("get_screen_bounds");
          window.DISCORD_TAB.HEIGHT = bounds.height;
          window.DISCORD_TAB.WIDTH = bounds.width;
          window.DISCORD_TAB.m_browserView.SetBounds(
            0,
            0,
            bounds.width,
            bounds.height
          );
        }
      }
    );
    await isLoggedIn();
    setPlaying();
  })();

  routerHook.addRoute("/discord", () => {
    return <DiscordTab />;
  });

  return {
    title: <div className={staticClasses.Title}>Deckcord</div>,
    content: (
      <>
        <Content />
        <UpdateBanner />
      </>
    ),
    icon: <FaDiscord />,
    onDismount() {
      unpatchMenu();
      // must match the event name used in addEventListener above
      removeEventListener("state", webrtcEventListener);
      routerHook.removeRoute("/discord");
      try {
        appLifetimeUnregister();
        settingsChangeUnregister();
      } catch (error) { }
    },
    alwaysRender: true,
  };
});
