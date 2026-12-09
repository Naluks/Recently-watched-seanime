# Recently Watched for Seanime

A plugin that adds a **Recently watched** row to the Seanime Home screen: the last 20 anime you
played, newest first, with the episode, a progress bar and how long ago you watched it.

## Install

1. In Seanime, open **Extensions**, choose to add an extension from a URL, and paste:

   ```
   https://raw.githubusercontent.com/Naluks/Recently-watched-seanime/main/recently-watched-home.json
   ```

2. Grant the plugin its permissions (`storage`, `anilist`).
3. In **Settings**, turn on **Enable watch history**.

## Use

Open the Home settings and scroll to the bottom of **Available Items**. On the **Recently Watched**
card, press **Add**. Use **Up** and **Down** to move the row between your Home sections, or
**Remove** to hide it.

## Good to know

- Seanime does not let plugins register a native Home Layout item. The card is added by the plugin,
  so the row is not listed under **Home Layout** and cannot be dragged there.
- The history comes from Seanime's own watch history, which keeps one entry per anime, up to 100.
  Episodes watched while watch history was off, or outside Seanime, do not appear.
- Because the plugin reads Seanime's page structure, a Seanime update can break the placement.
  Tested on Seanime 3.10.5.
