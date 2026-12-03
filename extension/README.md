# Chat logs on savavlad.com: the Chrome extension

While you're on twitch.tv, this opens a chatter's logs on [savavlad.com's Chat logs page](https://savavlad.com/#/chatlogs)
(`#/chatlogs?channel=<channel>&user=<user>`) in a new tab, and a channel's
[Streamer stats](https://savavlad.com/#/streamer) (`#/streamer?channel=<channel>`). It only builds those addresses.
It reads nothing from Twitch beyond the page you're on, and it sends nothing anywhere.

## Install (Load unpacked)

1. Get the folder. Either download `chatlogs-extension.zip` from the Chrome extension
   section of [Settings](https://savavlad.com/#/settings) and unzip it, or use this `extension` folder from the repo.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the folder: `chatlogs-extension` from the zip, or `extension`.
5. Pin it from the puzzle-piece menu if you want the toolbar button in view.

The site's build makes the zip from this folder (`scripts/zip-extension.mjs`, into `dist/`), so a change here
reaches the download with the next deploy.

After you change a file here, click the reload arrow on the extension's card in `chrome://extensions`, then reload the
Twitch tab.

It works the same in **Edge** (`edge://extensions`, "Developer mode", "Load unpacked") and **Brave**
(`brave://extensions`), and in other Chromium browsers.

## What it does

- **Viewer card**: click a name in chat, and the card that opens gets a purple **Logs** button. It opens that
  chatter's logs in the channel you're watching. Middle-click opens them in a background tab. With 7TV installed,
  its user card gets the button instead, under the account lines.
- **Stats button**: on a channel's page, the action bar under the player (the heart, the bell, Bits, Gift a Sub,
  Subscribe) gets a grey **Stats** button left of the heart. It opens that channel's Streamer stats.
- **Right-click menu**: on twitch.tv, **Chat logs on savavlad.com** and **Streamer stats on savavlad.com** are in the
  menu.
  - On a link to `twitch.tv/<user>`, they open that user's logs in the current channel, or that channel's stats.
  - On a selected name, they open that name's logs, or its stats.
  - Anywhere else, they open the logs page with the channel filled in, or the channel's stats.
- **Toolbar button**: on a Twitch channel's tab, it opens the logs page for that channel. On any other tab, it opens
  the empty logs page. Right-click it for **Streamer stats for this channel**.

The channel comes from the address: `twitch.tv/<channel>`, `/popout/<channel>/chat`, `/moderator/<channel>` and
`/embed/<channel>/chat`. Twitch's own pages (directory, settings, videos, …) aren't channels.

## Permissions

- `*://*.twitch.tv/*`: to add the buttons to the viewer card and the channel's action bar, and to read the channel
  from a Twitch tab's address.
- `contextMenus`: for the right-click items.

There's no remote code: everything that runs is in this folder.

## Files

| File | What it is |
|---|---|
| `manifest.json` | Manifest V3 |
| `links.js` | Pure logic: the channel from an address, a login from a name or a link, the logs and stats addresses |
| `content.js`, `content.css` | The Logs button in Twitch's viewer card and 7TV's user card; the Stats button in the action bar |
| `background.js` | The right-click items and the toolbar button |
| `icons/` | 16/48/128 px icons; `sh icons/make-icons.sh` draws them again (ImageMagick 7) |

`npm test` includes `scripts/test-extension.mjs`. It checks `links.js`, runs `background.js` with `chrome.*`
stubbed, and runs `content.js` in jsdom against stand-in Twitch and 7TV cards. Twitch changes its markup now and then. If
the button stops showing up, look at the card in DevTools and update the selectors at the top
of `content.js`. Today Twitch's card is `#VIEWER_CARD_ID`, and its name is the `h4` in
`.viewer-card-header__display-name`. Chat names carry the login in `data-a-user`. 7TV's card is `.seventv-user-card`,
its name links to `twitch.tv/<login>` (`a.seventv-user-card-usertag`), and the button goes in
`.seventv-user-card-actions`.

The Stats button finds the action bar from Twitch's Follow button (`data-a-target="follow-button"`, or
`unfollow-button` once it's the heart). From the button's wrappers up, the first row that holds Twitch's other
buttons is the bar, and the Stats button goes in it before the heart's wrapper. On your own channel there's no Follow,
so the first button in `[data-target="channel-header-right"]` stands in. Follow buttons in chat and its cards don't
count. Its colours are Twitch's theme variables (`--color-background-button-secondary-default` and the rest), so it
follows the light and dark themes. When it's put in, it takes the Follow button's height and corners.
