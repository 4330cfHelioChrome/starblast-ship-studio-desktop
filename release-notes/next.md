<!--
Changes on the dev branches (web and desktop) since the last release, written as they land.
At a release this file is renamed to <version>.md, the version and the Download table are filled in (copy them from the last release),
and a new empty next.md is started. Version: new features -> 0.x.0, only fixes -> 0.x.y.
-->
## Starblast Ship Studio X.Y.Z

### What is new

- **Upgrade tree of a series** (desktop program, Series window → **Tree**): the whole series drawn like the ship tree of the game. Pull a line from a ship to a ship of the next tier to make an upgrade, click a line to cut it, drag ships to another place, and take everything back with **Undo**. A click on a ship lights the whole way to it and on from it.
- **Insert ships** anywhere in a series: from your ship library, your other series, the game and its mods (Vanilla, Nautic, MCST …), files or the open ship, with pictures, search and a tier filter, several at once. Press **+** between two ships, or **Add → Insert ships…**.
- **Complete mods for a game mode** (**Export → Mod for a game mode…**, website too): one script with all ships, their numbers and upgrades, and the code of **Survival**, **Team**, **Invasion**, **Deathmatch**, **Battle Royale** or no preset mode, with every option the game allows. Rumble, Capture the Flag, SDC, SRC and Destroy the Mothership are in the same window.
- **AI (MCP server 1.5.0)**: `export_series` writes these complete mods too, with `mode` and `options`.

### Fixes

- **Upgrades… → as the game chooses them** had no effect on ships whose code names its own upgrades.
