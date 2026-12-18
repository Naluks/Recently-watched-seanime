# Recently Watched

> A Recently watched row on your Home screen.

Recently Watched adds a row to Home built from your watch history, with the same cards as Seanime and a full AniList editor on every card.

| | |
| --- | --- |
| **ID** | `recently-watched-home` |
| **Author** | Naluks |
| **Language** | Multi-language, written in JavaScript |
| **Manifest URL** | `https://raw.githubusercontent.com/Naluks/Recently-watched-seanime/main/recently-watched-home.json` |
| **Website** | https://github.com/Naluks/Recently-watched-seanime |

## Features

- Appears in **Home settings → Home Layout**. Drag it where you want it.
- Same card size as Seanime's rows. Drag the row sideways with the mouse to scroll.
- Hover cards identical to [Hover Redesign](https://github.com/Naluks/seanime-hover-redesign) (built in): progress, rating, status icon, romaji and English title, season | type, next episode and community score.
- Bottom-left **+ / pencil** opens the editor: status, score, progress, dates, rewatches, **custom lists**, save and remove.
- Bottom-right: **remove** (hides the anime from the row until you watch it again) and **open on AniList**.
- Gear on the Home Layout entry: title, number of anime, progress bar, episode line and reset.

## Requirements

- **Seanime 3.x** with plugin support (developed and tested on 3.10).
- *Enable watch history* turned on in Seanime's settings.
- An **AniList account** logged in to Seanime for edits.

## Recommended companions

- [Hover Redesign](https://github.com/Naluks/seanime-hover-redesign) for the same look on all other posters.

## Installation

1. In Seanime, open **Extensions**.
2. Click **Add extension** and paste this manifest URL:

   ```
   https://raw.githubusercontent.com/Naluks/Recently-watched-seanime/main/recently-watched-home.json
   ```

3. Click **Find**, then **Install**.
4. Open the plugin's permission prompt and **grant every permission** it lists (see [Permissions](#permissions) for why each one is needed).
5. Reload the page (**Ctrl+R**) so the plugin starts.

**Updating:** Seanime may not update plugins that use the script permission by itself. If a new version is not picked up, remove the plugin and add it again with the same URL, then reload and grant the permissions again.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `storage` | Remembers removed anime and your row settings. |
| `anilist` | Reads your list. |
| `database`, `anilist-token` | Saves custom lists to AniList (Seanime's plugin API cannot). The token is never stored or shown. Everything else works without these. |
| `dom-script-manipulation` (unsafe flag) | Runs a small script inside Seanime's page. This is how the plugin adds buttons and adds drag-scrolling, drag-reordering in Home settings and the editor. Seanime shows a warning for this flag and turns off auto-update for the plugin. |

## How to use it

1. Turn on *Enable watch history* in Seanime's settings and watch something.
2. Open **Home settings → Home Layout** and drag **Recently watched** into place.

## Good to know

- Row position is counted in sections and assumes the other items are regular home sections.
- After updating from 3.x, reload (Ctrl+R) and grant the permissions again.

## Changelog

- **4.0.1** - Added the plugin icon.

## More plugins by Naluks

| Plugin | What it does |
| --- | --- |
| [Entry Page Tools](https://github.com/Naluks/seanime-entry-page-tools) | Watch/Continue button, AniList editor, episode tools and skip buttons on every anime page |
| [Sequel Alert](https://github.com/Naluks/seanime-sequel-alert) | Never miss the sequel of an anime you finished |
| [Planning Watch](https://github.com/Naluks/seanime-planning-watch) | A page that reminds you what to start and what to resume |
| [Studio Follow](https://github.com/Naluks/seanime-studio-follow) | Follow studios and staff, browse everything they made |
| [For You](https://github.com/Naluks/seanime-for-you) | Personal recommendations from your highest rated anime |
| [Check Watched Episodes](https://github.com/Naluks/check-watched-episodes) | Green "Watched" marks on the episodes you finished |
| [Exclude Anime on List](https://github.com/Naluks/Remove-anime-already-on-list) | Hide anime you already have from Home carousels |
| [Hover Redesign](https://github.com/Naluks/seanime-hover-redesign) | A cleaner hover card on every poster |

---
Made by [Naluks](https://github.com/Naluks). Found a bug or have an idea? [Open an issue](https://github.com/Naluks/Recently-watched-seanime/issues).
