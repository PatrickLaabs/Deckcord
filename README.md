# Deckcord

Discord on the Steam Deck, in Game Mode.

This is a maintained fork of [marios8543/Deckcord](https://github.com/marios8543/Deckcord). The goal is a Deckcord that is safe and stable to use and that makes it into the Decky Store.

## Features

- Runs web Discord as a separate tab in the background.
- Open and close it from the Steam menu while in game.
- Mute, deafen, disconnect and see the members of your voice channel from the Quick Access Menu.
- Post Steam screenshots to your recent channels with one button.
- Shows your current game as your Discord status.
- Notifications for DMs and pings while in game.
- Push-to-talk on the R5 rear button.
- Screenshare with audio.
- [Vencord](https://vencord.dev/) is injected automatically before Discord loads. Deckcord needs it for most of its features, and you get Vencord's plugins on top.

## Controls

While Discord is open, a bright frame shows where you are. The D-pad jumps to the nearest element in that direction, like in the Steam menus. Touch keeps working; touching the screen hides the frame until you use the controller again.

| Button | Action |
| --- | --- |
| D-pad / left stick | Move the frame (hold to repeat; scrolls lists at the edge) |
| A | Open / press the framed element; on the message box: open the keyboard |
| B (tap) | Back: close popouts and menus (Escape) |
| B (hold) | Leave Discord |
| X / View | Next / previous element in Discord's own focus order (Tab / Shift+Tab) |
| Y | Quick switcher: jump to a server, channel or DM by name (Ctrl+K) |
| Menu (☰) | Write a message: focuses the text box and opens the keyboard |
| L1 / R1 | Previous / next channel |
| L2 / R2 | Scroll the chat up / down |

The rear buttons stay free; R5 is used for push-to-talk.

## Installation

Deckcord is installed from this repository's [GitHub releases](https://github.com/PatrickLaabs/Deckcord/releases). There is no other official download.

1. Install [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) if you don't have it yet.
2. In Game Mode, open the Quick Access Menu (`…` button), go to the Decky tab and open its settings (cog icon).
3. Under **General**, turn on **Developer Mode**.
4. Open the new **Developer** section and enter this URL under **Install Plugin from URL**:

   ```
   https://github.com/PatrickLaabs/Deckcord/releases/latest/download/Deckcord.zip
   ```

5. Press **Install** and confirm.
6. Open **Discord** from the Steam menu and log in (QR code login works).

### Updates

Deckcord checks this repository's releases when it loads. If there is a newer version you get a notification, and an **Update** button appears at the bottom of Deckcord in the Quick Access Menu. Decky then asks for confirmation, checks the download against the SHA-256 published by GitHub and replaces the plugin; your Discord login is kept.

Installing from the URL above again also always gets you the newest release.

### Upgrading from the original Deckcord

Uninstall the old Deckcord in Decky first, then install from the URL above. Older guides point to `tzatzikiweeb.moe`; that download belongs to the original project and is not covered by this fork.

### Development builds

Every push builds the plugin with GitHub Actions. Open a run under [Actions](https://github.com/PatrickLaabs/Deckcord/actions), download the `Deckcord` artifact and install the zip from **Developer → Install Plugin from ZIP**. These builds are untested.

## Security

- Deckcord's backend listens only on `127.0.0.1` (ports 65123 and 65124) and accepts connections only from the Discord tab (`https://discord.com`). Other devices on your network cannot reach it.
- Screenshare runs directly between the Deck and the Discord tab, without any external STUN/TURN server.
- Vencord is downloaded from its official build repository (`Vencord/builds`) each time Deckcord starts.

Found a security problem? Please report it privately via [GitHub security advisories](https://github.com/PatrickLaabs/Deckcord/security/advisories/new) rather than a public issue.

## Building

```sh
pnpm install --frozen-lockfile
pnpm run build
decky plugin build .   # needs the Decky CLI and Docker for the GStreamer backend
```

## Support

Please open an [issue](https://github.com/PatrickLaabs/Deckcord/issues) with your SteamOS version, Decky Loader version, Deckcord version and, if possible, the plugin log (Decky settings → Developer → log viewer, or `~/homebrew/logs/Deckcord/`).

## Credits

- [@marios8543](https://github.com/marios8543) for creating Deckcord.
- [@aagaming](https://github.com/AAGaming00) for getting the mic working on the SteamClient tab and for ongoing support.
- [@Epictek](https://github.com/Epictek) for QR code login.
- [@jessebofill](https://github.com/jessebofill) for the menu patching code.

## License

BSD-3-Clause, see [LICENSE](LICENSE).
