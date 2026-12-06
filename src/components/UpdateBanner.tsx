import { call, toaster } from "@decky/api";
import { ButtonItem, PanelSection, PanelSectionRow } from "@decky/ui";
import { useEffect, useState } from "react";

export interface UpdateInfo {
  current: string;
  latest?: string;
  update_available: boolean;
  url?: string;
  hash?: string;
  notes_url?: string;
  error?: string;
}

// Decky's own InstallType.UPDATE
const INSTALL_TYPE_UPDATE = 2;

export const checkForUpdate = () => call<[], UpdateInfo>("check_for_update");

/**
 * Hand the release over to Decky's installer. Decky shows its usual
 * confirmation dialog, verifies the sha256 from GitHub and replaces the plugin.
 */
export const installUpdate = (info: UpdateInfo) => {
  const backend = (window as any).DeckyBackend;
  if (!backend?.call || !info.url) {
    toaster.toast({ title: "Deckcord", body: "Automatic update is not available, please reinstall from the release URL." });
    return;
  }
  backend.call("utilities/install_plugin", info.url, "Deckcord", info.latest, info.hash ?? "", INSTALL_TYPE_UPDATE);
};

/** Notify once per plugin load if a newer release exists. */
export const notifyIfUpdateAvailable = async () => {
  try {
    const info = await checkForUpdate();
    if (info.update_available) {
      toaster.toast({
        title: "Deckcord update available",
        body: `Version ${info.latest} is ready. Open Deckcord in the Quick Access Menu to update.`,
      });
    }
  } catch {
    // no network or GitHub unavailable: stay quiet
  }
};

export const UpdateBanner = () => {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      setInfo(await checkForUpdate());
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    check();
  }, []);

  if (info?.update_available) {
    return (
      <PanelSection title="Update">
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={() => installUpdate(info)}>
            Update to {info.latest} (installed: {info.current})
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    );
  }

  return (
    <PanelSection>
      <PanelSectionRow>
        <ButtonItem layout="below" disabled={checking} onClick={check}>
          {checking
            ? "Checking for updates..."
            : info?.error
              ? "Update check failed, retry"
              : `Up to date (${info?.current ?? "?"}), check again`}
        </ButtonItem>
      </PanelSectionRow>
    </PanelSection>
  );
};
