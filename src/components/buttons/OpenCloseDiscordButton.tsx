import { DialogButton, Navigation } from "@decky/ui";
import { FaDiscord } from "react-icons/fa";

export function OpenDiscordButton() {
  return (
    <DialogButton
      onClick={() => {
        Navigation.Navigate("/discord");
        Navigation.CloseSideMenus();
      }}
      style={{ width: "100%" }}
    >
      <FaDiscord style={{ marginRight: "6px" }} />
      Open Discord
    </DialogButton>
  );
}
