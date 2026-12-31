<!--
Changes on the dev branches (web and desktop) since the last release, written as they land.
At a release this file is renamed to <version>.md, the version and the Download table are filled in (copy them from the last release),
and a new empty next.md is started. Version: new features -> 0.x.0, only fixes -> 0.x.y.
-->
## Starblast Ship Studio X.Y.Z

### What is new

- **Match…** (in the header of the 3D view): play a **Team** or **Survival** game like those of Starblast.io with a ship series of your choice, against ships that the computer flies. Set the number of teams and bots, the map, lives, gems, ship speed, damage, prices, the size and upgrade cost of the stations and more. The screen follows the real game: lives, score and bars at the upper left, the eight stats as cards at the bottom, Esc for a menu at the right with kills, deaths, donated gems and the ship tree, a board for each team (glowing outline of the station, gems, players by score) that Tab goes through, name plates. Bots have the game's default names, a job (miner, fighter, raider, support) and a ship tree of their own, and teams choose when to attack a station. It works on phones and tablets too, and in all six languages. Stations are solid, your own too, and a depot is entered through its entrance (red sign) only. Ships that enter a depot go below its roof; press the field with gems and credits to donate as many gems as your tier every half second, and again to stop. The depot store also sells attack, defense and mining pods for 120 credits each; a destroyed ship loses the weapons it bought. Ships push and hurt each other, friends too; without a spawn module a team comes back at random places and unprotected. A warning tells you when your shield is used up, and the next ships and the weapons in the depot store are cards with their outline.
- **In a match**: the bots keep clear of asteroids, shoot back, and attack stations once they have ships of tier 6 and 7. **Signals** (key C) tell your team to follow, attack, defend or dig. In **Survival** ships team up, with you too, the **weapon store** opens anywhere (key W), and the others have no color. A destroyed ship loses half of its points, and the more it had, the more you get for it.
- **Existing ship series**: Vanilla, Nautic, U-Series, Alien Intrusion, MCST and the other sets of the Ship Index can be played in a match, and **From an existing mod…** in the Series window makes a series of your own from them. The ships are read live from the scripts of their authors and belong to them.
- **The MCP server updates itself**: installing an update of this program now also updates the server with which an AI builds ships; Claude does not have to be restarted. Open **Help → Build ships with an AI (MCP)…** once to connect Claude Desktop or Claude Code (also if you installed the extension before: older ones cannot update themselves).
- **A ship that has just come back** no longer blinks as a whole in the test flight and in duels: as in the game its highlight goes on and off.

### Fixes
- **Compare and duels**: ten ships of existing mods (such as the Crab of the Nautic Series) are now as large as the game's server flies them; the size in their script was another one.
