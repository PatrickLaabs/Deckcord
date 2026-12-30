import { call, toaster } from "@decky/api"
import { Focusable, Router } from "@decky/ui"
import { useLayoutEffect } from "react"
import { useGamepadNavigation } from "../hooks/useGamepadNavigation"
import { describePhase } from "./BackendStatus"

export const DiscordTab = () => {
    useGamepadNavigation(true);

    useLayoutEffect(() => {
        call<[], any>("get_state").then(res => {
            const state = res;
            if (state?.loaded && window.DISCORD_TAB) {
                window.DISCORD_TAB.m_browserView.SetVisible(true);
                window.DISCORD_TAB.m_browserView.SetFocus(true);
            }
            else {
                const backend = state?.backend;
                toaster.toast({
                    title: "Deckcord has not loaded yet",
                    body: backend?.error
                        ? `${describePhase(backend.phase)} failed: ${backend.error}`
                        : `${describePhase(backend?.phase)}... Details in the Quick Access Menu.`
                });
                Router.Navigate("/library/home");
            }
        })
        return () => {
            if (!window.DISCORD_TAB)
                return;

            window.DISCORD_TAB.m_browserView.SetVisible(false);
            window.DISCORD_TAB.m_browserView.SetFocus(false);
        }
    })
    // Swallow Steam's own B handling (which would leave the route right
    // away); B is handled in useGamepadNavigation: tap = Escape in Discord,
    // hold = leave.
    return (
        <Focusable
            style={{ width: "100%", height: "100%" }}
            // focusable itself, so Steam routes the buttons here
            onActivate={() => { }}
            noFocusRing
            onCancelButton={() => { }}
            onCancelActionDescription="Back (hold to leave Discord)"
        >
            <div />
        </Focusable>
    )
}