<!--
Changes on the dev branches (web and desktop) since the last release, written as they land.
At a release this file is renamed to <version>.md, the version and the Download table are filled in (copy them from the last release),
and a new empty next.md is started. Version: new features -> 0.x.0, only fixes -> 0.x.y.
-->
## Starblast Ship Studio X.Y.Z

### What is new

- **Ship series**: a whole ship tree in one place. The new window **Series** (beside the Workspace; move, split or float it like the others) shows all ships by tier. A series is a folder of your ship library with the folders Tier 1 to Tier 7: make a new one, or turn a folder you already have into one.
- A click opens a ship of the series, dragging changes its order or tier, and numbers and upgrades follow by themselves as the game does it. You can choose the upgrades yourself too.
- **Export the series** at once: one mod with all ships, ship editor and modding code, OBJ, FBX and pictures, as a folder or one .zip.
- **Upgrades in the test flight**: fill the cargo with gems and press 9 or 0 to change to a ship of the next tier.

### Fixes

- Exported modding code now holds the compiled data (`typespec`: outline, size and cannons) without which the game skips a ship.
