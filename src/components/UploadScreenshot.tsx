import { call, toaster } from "@decky/api";
import { DialogButton, Dropdown, DropdownOption } from "@decky/ui";
import { useEffect, useMemo, useState } from "react";

function urlContentToDataUri(url: string) {
  return fetch(url)
    .then((response) => response.blob())
    .then(
      (blob) =>
        new Promise((callback) => {
          let reader = new FileReader();
          reader.onload = function () {
            callback(this.result);
          };
          reader.readAsDataURL(blob);
        })
    );
}

// Steam has returned strUrl both relative ("ugc/...") and absolute; normalize.
function screenshotUrl(screenshot: any): string | undefined {
  const url: string | undefined = screenshot?.strUrl;
  if (!url) return undefined;
  if (/^https?:\/\//.test(url)) return url;
  return "https://steamloopback.host/" + url.replace(/^\/+/, "");
}

export function UploadScreenshot() {
  const [screenshot, setScreenshot] = useState<any>();
  const [selectedChannel, setChannel] = useState<any>();
  const [uploadButtonDisabled, setUploadButtonDisabled] =
    useState<boolean>(false);
  const channels = useMemo((): DropdownOption[] => [], []);

  useEffect(() => {
    call<[], Record<string, any>>("get_last_channels")
      .then(res => {
        if (!res || "error" in res)
          return;

        for (const channelId in res) {
          channels.push({ data: channelId, label: res[channelId] });
        }

        if (channels.length > 0) setChannel(channels[0].data);
      })
      .catch(() => {});

    SteamClient.Screenshots.GetLastScreenshotTaken()
      .then((res: any) => setScreenshot(res))
      .catch(() => setScreenshot(undefined));
  }, []);

  const url = screenshotUrl(screenshot);
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div>
      {url && !imageFailed ? (
        <img
          width={240}
          height={160}
          style={{ objectFit: "contain" }}
          src={url}
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div style={{ padding: "8px 0", opacity: 0.7, fontSize: "13px" }}>
          {url
            ? "The last screenshot could not be loaded."
            : "No screenshot yet. Take one with STEAM + R1, then reopen this menu."}
        </div>
      )}
      <Dropdown
        menuLabel="Last Channels"
        selectedOption={selectedChannel}
        rgOptions={channels}
        onChange={(e: { data: any; }) => {
          setChannel(e.data);

          if (window.location.pathname == "/routes/discord") {
            window.DISCORD_TAB.m_browserView.SetVisible(true);
            window.DISCORD_TAB.m_browserView.SetFocus(true);
          }
        }}
        onMenuOpened={() => {
          window.DISCORD_TAB.m_browserView.SetVisible(false);
          window.DISCORD_TAB.m_browserView.SetFocus(false);
        }}
      ></Dropdown>
      <DialogButton
        style={{ marginTop: "5px" }}
        disabled={uploadButtonDisabled || !url || imageFailed || !selectedChannel}
        onClick={async () => {
          if (!url) return;
          setUploadButtonDisabled(true);
          try {
            const data = await urlContentToDataUri(url);
            await call("post_screenshot", selectedChannel, data);
            toaster.toast({ title: "Deckcord", body: "Screenshot sent." });
          } catch (e) {
            toaster.toast({ title: "Deckcord", body: "Sending the screenshot failed." });
          } finally {
            setUploadButtonDisabled(false);
          }
        }}
      >
        Upload
      </DialogButton>
    </div>
  );
}
