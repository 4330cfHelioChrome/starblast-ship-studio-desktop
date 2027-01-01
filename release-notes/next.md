<!--
Changes on the dev branches (web and desktop) since the last release, written as they land.
At a release this file is renamed to <version>.md, the version and the Download table are filled in (copy them from the last release),
and a new empty next.md is started. Version: new features -> 0.x.0, only fixes -> 0.x.y.
-->
## Starblast Ship Studio X.Y.Z

### What is new
- The new fields of the game's ship editor, beside `texture`: `color` (an exact color), `glow` (the color of the lights), `zone` (what the surface is, with fine panel lines on hull, trim and accent) and `livery`. They are in the new section Look of Properties and in the code, for a whole part or segment by segment, and every code and mod export keeps them. The 46 new textures of `livery` (plates, stripes, markings, lights) are drawn in the 3D view and chosen from pictures in Properties; "3D model with textures" saves a sheet for them too.
- The bar under the 3D view is now the one place for the ship color and the material: on a narrow view the materials are a list there. The Look menu keeps the laser style.

### Fixes
- Textures with a top and a bottom (11, 12, 17, 18) were upside down: the top is the front of a body, as in the game. An engine with texture 17 is dark at the front and glows at the rear.
