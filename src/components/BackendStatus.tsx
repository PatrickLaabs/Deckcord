import { call } from "@decky/api";
import { useEffect, useState } from "react";

const PHASES: Record<string, string> = {
  starting: "Starting backend",
  creating_tab: "Opening the Discord tab",
  loading_vencord: "Loading Vencord",
  booting_discord: "Loading Discord",
  running: "Waiting for Discord to report back",
};

export const describePhase = (phase?: string) => (phase && PHASES[phase]) || phase || "Starting";

/** Live startup progress while Discord has not loaded yet. */
export const BackendStatus = () => {
  const [status, setStatus] = useState<{ phase?: string; error?: string | null }>();

  useEffect(() => {
    let active = true;
    const poll = () =>
      call<[], any>("get_state")
        .then((s) => active && setStatus(s?.backend))
        .catch(() => active && setStatus({ phase: "starting", error: "Backend not reachable" }));
    poll();
    const timer = window.setInterval(poll, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <div style={{ padding: "0 15px", fontSize: "13px" }}>
      <div>{describePhase(status?.phase)}...</div>
      {status?.error && (
        <div style={{ marginTop: "6px", color: "#ff8080", wordBreak: "break-word" }}>{status.error}</div>
      )}
    </div>
  );
};
