<!--
Changes on the dev branches (web and desktop) since the last release, written as they land.
At a release this file is renamed to <version>.md, the version and the Download table are filled in (copy them from the last release),
and a new empty next.md is started. Version: new features -> 0.x.0, only fixes -> 0.x.y.
-->
## Starblast Ship Studio X.Y.Z

### What is new

- **Match bots dig with manners**: a bot stays on one asteroid until it is gone, leaves asteroids of others alone and digs from close by. Ships with light guns beside a large one (Turtle, Aries, U-Spread and others) fire when the large gun is loaded.
- **More varied ship trees**: bots no longer all take the same way (Nautic: not everybody Crab and Turtle). They think for 0.1 to 5 seconds before they change ships, and some save a full hold until the station grows.
- **Attacks on stations by tier**: hardly ever at tier 1, ever more readily up to more than half of the bots at tier 7.
- **New habits**: many ram asteroids under the shield of their first spawn; ECP bots begin with a fully upgraded ship; the winner of a fight collects the gems first; healed bots throw a few gems to their healer, and some healers follow a strong attacker; ships of tier 7 throw gems to smaller ones when the station has lost its tier 7; lonely ships far from home are attacked more often.
- **Tier 7 can close again** when attacks have taken more than 60 % of the gems of a full station.

### Fixes

- Lasers no longer pass the parts of your own station.
- Stations are no longer nearly a straight line.
- Match bots keep off the parts of stations, and low tiers no longer chase ships right up to a foreign station.
- Ships that dash (Squid, Jellyfish and others) no longer destroy themselves at large asteroids.
