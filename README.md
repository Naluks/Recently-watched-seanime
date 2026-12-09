# Recently Watched (Seanime plugin)

Adds a **Recently watched** row to the Seanime home page, built from your watch history.

## Features
- Appears in **Home settings → Home Layout** (and in **Available Items** when removed). Drag it up or down to choose where the row sits on the home page.
- Same card size and look as Seanime's own rows; drag the row sideways with the mouse to scroll.
- Hover a card for quick actions: the edit button opens an AniList editor (status, score, progress, dates, rewatches, delete) that saves to your AniList account; the remove button hides the anime from the row (it comes back if you watch it again).
- The edit window loads your current AniList status, score and progress each time it opens. With a token it also shows an **Add to custom lists** checkbox per custom list (none, one or several).
- Gear button on the Home Layout entry: title, number of anime, progress bar, episode line, reset removed anime.

## Requirements
- Settings → "Enable watch history" turned on.
- Grant the permissions in Extensions: `storage`, `anilist`, and the unsafe `dom-script-manipulation` flag. Seanime cannot add native Home Layout items from a plugin, so the entry is injected into the page; the flag is why Seanime shows a warning and disables auto-update for this plugin.

## Custom lists
Seanime's plugin API cannot change custom lists and does not give plugins your login. To enable them, open the gear on the Home Layout entry and paste an AniList token (get one at https://anilist.co/api/v2/oauth/authorize?client_id=15168&response_type=token). It is stored only in this plugin's storage. Without a token everything else works and the window only lists the custom lists the anime is already in.

## Install
Extensions → Add extension → paste:
`https://raw.githubusercontent.com/Naluks/Recently-watched-seanime/main/recently-watched-home.json`

## Limitations
- Row position is counted in sections; it assumes the other items are regular home sections.
- Edits use AniList, so you must be logged in.
