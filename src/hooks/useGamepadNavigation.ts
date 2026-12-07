import { call } from "@decky/api";
import { Navigation } from "@decky/ui";
import { useEffect } from "react";

// Values of Steam's ControllerInputGamepadButton enum (see @decky/ui).
const BTN = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  DPAD_UP: 4,
  DPAD_RIGHT: 5,
  DPAD_DOWN: 6,
  DPAD_LEFT: 7,
  MENU: 8,
  VIEW: 9,
  LSTICK_UP: 20,
  LSTICK_DOWN: 21,
  LSTICK_LEFT: 22,
  LSTICK_RIGHT: 23,
  L2: 28,
  R2: 29,
  L1: 30,
  R1: 31,
} as const;

/**
 * Button -> Discord action. The backend turns actions into real key events
 * in the Discord tab, so Discord's own keyboard navigation does the work.
 */
const BUTTON_ACTIONS: Record<number, string> = {
  [BTN.DPAD_UP]: "up",
  [BTN.DPAD_DOWN]: "down",
  [BTN.DPAD_LEFT]: "left",
  [BTN.DPAD_RIGHT]: "right",
  [BTN.LSTICK_UP]: "up",
  [BTN.LSTICK_DOWN]: "down",
  [BTN.LSTICK_LEFT]: "left",
  [BTN.LSTICK_RIGHT]: "right",
  [BTN.A]: "confirm",
  [BTN.X]: "next",
  [BTN.VIEW]: "prev",
  [BTN.Y]: "quick_switcher",
  [BTN.MENU]: "compose",
  [BTN.L1]: "prev_channel",
  [BTN.R1]: "next_channel",
  [BTN.L2]: "page_up",
  [BTN.R2]: "page_down",
};

// Actions that repeat while the button is held.
const REPEATING = new Set(["up", "down", "left", "right", "page_up", "page_down", "prev_channel", "next_channel"]);
const REPEAT_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 90;

// B: tap = Escape inside Discord (close popouts, cancel), hold = leave Discord.
const HOLD_TO_LEAVE_MS = 700;

// While the Quick Access Menu or the Steam menu is open on top of Discord, the
// buttons belong to Steam. m_eOpenSideMenu is Steam-internal, so if it ever
// disappears we fall back to always forwarding.
const isSideMenuOpen = (): boolean => {
  try {
    const menuStore = (window as any).DFL?.Router?.WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
    return !!menuStore?.m_eOpenSideMenu;
  } catch {
    return false;
  }
};

export function useGamepadNavigation(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    const repeaters = new Map<number, { delay?: number; interval?: number }>();

    const stopRepeat = (button: number) => {
      const r = repeaters.get(button);
      if (!r) return;
      clearTimeout(r.delay);
      clearInterval(r.interval);
      repeaters.delete(button);
    };

    let bPressedAt: number | null = null;
    let bLeaveTimer: number | undefined;

    const handleB = (pressed: boolean) => {
      if (pressed) {
        if (bPressedAt !== null || isSideMenuOpen()) return;
        bPressedAt = Date.now();
        bLeaveTimer = window.setTimeout(() => {
          bPressedAt = null;
          Navigation.NavigateBack();
        }, HOLD_TO_LEAVE_MS);
        return;
      }
      if (bPressedAt === null) return;
      clearTimeout(bLeaveTimer);
      bPressedAt = null;
      call("gamepad_action", "back");
    };

    const handle = (button: number, pressed: boolean) => {
      if (button === BTN.B) return handleB(pressed);

      const action = BUTTON_ACTIONS[button];
      if (!action) return;

      if (!pressed) {
        stopRepeat(button);
        return;
      }
      if (repeaters.has(button) || isSideMenuOpen()) return;

      call("gamepad_action", action);

      if (REPEATING.has(action)) {
        const r: { delay?: number; interval?: number } = {};
        r.delay = window.setTimeout(() => {
          r.interval = window.setInterval(() => call("gamepad_action", action), REPEAT_INTERVAL_MS);
        }, REPEAT_DELAY_MS);
        repeaters.set(button, r);
      } else {
        // remember the press so a held button doesn't fire again
        repeaters.set(button, {});
      }
    };

    // Steam has delivered these messages both as (controllerIndex, button,
    // pressed) and as an array of { nA, bS } objects; accept either.
    const registration = SteamClient.Input.RegisterForControllerInputMessages(
      (a: any, b?: any, c?: any) => {
        if (Array.isArray(a)) {
          for (const event of a) handle(event.nA, !!event.bS);
        } else {
          handle(b, !!c);
        }
      },
    );

    return () => {
      registration.unregister();
      clearTimeout(bLeaveTimer);
      for (const button of [...repeaters.keys()]) stopRepeat(button);
    };
  }, [enabled]);
}
