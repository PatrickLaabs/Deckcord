import { call, toaster } from "@decky/api"
import { Focusable, Router } from "@decky/ui"
import { useLayoutEffect } from "react"
import { useGamepadNavigation } from "../hooks/useGamepadNavigation"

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
                toaster.toast({
                    title: "Deckcord",
                    body: "Deckcord has not loaded yet!"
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