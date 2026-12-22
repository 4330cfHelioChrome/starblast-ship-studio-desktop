<!--
Changes on the dev branches (web and desktop) since the last release, written as they land.
At a release this file is renamed to <version>.md, the version and the Download table are filled in (copy them from the last release),
and a new empty next.md is started. Version: new features -> 0.x.0, only fixes -> 0.x.y.
-->
## Starblast Ship Studio X.Y.Z

### What is new

- **Real size** (U, or View → Real size): every ship on the same scale, with its length and width in units of the game's map. *Compare with a ship…* puts any ship of the Ship Index beside yours. Changing `size` now shows.
- **Test flight** (V, or View → Test flight): fly your ship with the speed, turning, guns and dash of its stats, with the game's controls, no or full upgrades, and asteroids like those of the game to judge its size. It starts at the speed of Team / Survival. Shots look as with Fire, throw sparks when they hit an asteroid and light up the asteroids nearby, guns with recoil push the ship back and tilt its nose up (more for a stronger recoil), and a pair of guns takes turns when the energy runs low. The energy bar lights up when a pulse (cannon type 2) is ready. Ships hit asteroids: a light one bounces off, a heavy one grinds into the rock, with sparks along the side that touches. Asteroids have health, more for larger ones, and explode by their size under shots and ramming. An estimate: no network delay, and the strength of recoil, collisions and asteroids is a guess.
- Shots of small ships (A-Speedster, Trident, Howler and others) are larger, with Fire and in the test flight: they follow the damage as in the game instead of the size of the ship.

### Fixes

