# Recently Watched (Seanime plugin)

Adds a **Recently watched** row to the Seanime home page, built from your watch history.

## Features
- Appears in **Home settings → Home Layout** (and in **Available Items** when removed). Drag it up or down to choose where the row sits on the home page.
- Same card size and look as Seanime's own rows; drag the row sideways with the mouse to scroll.
- Hover a card for the same design as the Hover Redesign plugin (built in, you don't need to install it): progress and your rating at the top, a releasing / not yet released icon in the middle, romaji and English titles, `Season Year | Type`, the next episode line and the community score.
- Bottom-left button: `+` if the anime is not on your list, a pencil if it is. It opens a menu with status, score, progress, start and completion dates, total rewatches, a **Custom lists** dropdown, Save and a bin to remove it from your list.
- Bottom-right: the remove button (hides the anime from the row; it comes back if you watch it again) above the open-on-AniList button.
- Gear button on the Home Layout entry: title, number of anime, progress bar, episode line, reset removed anime.

## Requirements
- Settings → "Enable watch history" turned on.
- Grant the permissions in Extensions: `storage`, `anilist`, and the unsafe `dom-script-manipulation` flag. Seanime cannot add native Home Layout items from a plugin, so the entry is injected into the page; the flag is why Seanime shows a warning and disables auto-update for this plugin.

## Custom lists
Seanime's plugin API cannot change custom lists, so the plugin sends that one change to AniList itself using the token Seanime already holds. This is why it asks for the `database` and `anilist-token` permissions. The token is never stored or shown by the plugin. If those permissions are not granted, everything else still works.

## Install
Extensions → Add extension → paste:
`https://raw.githubusercontent.com/Naluks/Recently-watched-seanime/main/recently-watched-home.json`

## Limitations
- Row position is counted in sections; it assumes the other items are regular home sections.
- Edits use AniList, so you must be logged in.
- After updating from 3.x, reload the page (Ctrl+R) and grant the permissions again if Seanime asks.
