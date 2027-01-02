# Starblast Ship Studio (desktop)

The [Starblast Ship Studio](https://github.com/4330cfHelioChrome/starblast-ship-studio) as a program for Windows and Linux: a 3D editor for Starblast ship code. Unofficial Starblast.io tool, made by 4330cfHelioChrome.

It is the same Studio as on the website, in its own window, with a few things only a program can do:

- **Real file dialogs**: Save and Export open a normal "Save as" window (and remember the folder). An export of several files (OBJ + MTL + PNG) asks once and puts all of them in the same folder.
- **Easy opening of ships** (like a program's "Open"): **Open file** button and **File → Open file…** (`Ctrl+O`) with a real file window; **File → Open recent** (the last 10 files); **drag a ship file onto the window**; start the program with a file (`Open with ...` or `program ship.txt`). **File → Find ship…** (`Ctrl+K`) searches the ships of the game. The old paste box is still there as **Paste code**.
- **A cleaner window**: no logo / title bar text and no links to the sister sites at the top, and only "Unofficial Starblast.io tool" and the GitHub icon (the program's page) at the bottom (this is done by `preload.js`; the website itself is not changed).
- **Language**: the Studio's screen follows the picker in the top bar (English, Korean, Spanish, French, Portuguese, Russian). The program's own native menus and Settings window are in English.
- **Save to the same file**: a ship opened from a file (or saved once) is saved over that file with `Ctrl+S`; `Ctrl+Shift+S` is *Save as…*. The window title shows the file name and a dot (`•`) while there are unsaved changes. A mod script or JSON file that the Studio had to convert is never overwritten: Save asks where to put the converted ship. Opening another ship while there are unsaved changes asks first (open it in a new window, replace, or cancel), and closing a window with unsaved changes asks too.
- **Windows**: `Ctrl+N` opens another window, so two ships can be open side by side.
- **Clipboard**: `Ctrl+Shift+C` copies the ship code, `Ctrl+Shift+V` opens a ship pasted from the clipboard.
- **Settings** (the **Settings** button at the top right, or `Ctrl+,`): every key of the program can be changed or switched off (click the key, press the new one; a key that is used already is refused, and a key the Studio itself uses for a tool gives a warning). The keys of the Studio's own tools (G, R, S ...) are part of the Studio and cannot be changed here. The window also holds the offline-copy switch and the ship folder.
- **Pictures in Find ship**: every ship of the list shows its picture when the Ship Index has one (about 40% of them), and the highlighted ship gets a larger preview. The pictures are read from the place the Ship Index reads them (the Starblast wiki's image host) and are not stored by the program; they belong to the wiki and the ships' authors. Offline, the list works but the pictures do not.
- **Offline Find ship**: what Find ship reads (the ship list and the ship code) is kept on this computer and used when there is no internet. The live answer is always tried first. Switch it off or delete the copies in Settings.
- **Ship library**: on the first start there is no need to choose anything: the first Save, or opening the Library or making a folder, makes a folder **Starblast Ship Studio** in your Documents folder and uses it (Change folder picks another one). Folders you make are always inside it. You can also choose the folder where you keep your ships (**Library** button, `Ctrl+L`, or **File → Choose ship folder…**). Its ships are listed as cards with a **picture, name and date**; click one to open it. **Folders inside it work like projects** (drag a ship onto a folder to move it): click a folder to go into it (a path of links at the top takes you back), make one with **New folder**, and search (in the folders too) or sort the list. **Save ship here** puts the open ship into the folder. The menu of a card (the `…` button or a right click) has *Rename*, *Make a copy*, *Move to…*, *Show in the file manager* and *Delete* (to the recycle bin, so it can be taken back). **Export…** turns every ship of a folder (and the folders inside it) into modding code, ship editor code, OBJ + MTL, FBX or PNG pictures in a folder you choose, and keeps the folder structure. New ships are saved in the folder you are looking at. **Folder look**: every folder can have its own **colour and icon** (12 icons, 10 colours or any colour, or your own picture with the upload button): point at a folder card and press the small tool button (or right-click it). **Default look** in the toolbar sets the look of all folders that have none of their own. A folder's look is kept inside the folder (`.shipfolder.json`, and `.shipfolder-icon.png` for a picture), so it stays with the folder when you move or share it. The pictures are drawn by the program (small shaded 3D views) and kept until the file changes.
- **Ship series**: a whole ship tree in one window (**Series**, beside the Workspace; it docks, splits and floats like the others). A series is a folder of the library with the folders `Tier 1` … `Tier 7`. **New series…** makes one, **From a folder…** (or the right-click menu of a library folder, **Make it a ship series**) turns a folder into one and can sort its ships by tier, and **Copy a series…** makes a new one from one of your own (all files of its folder, with order and upgrades) or from the ships of the game or a mod (Vanilla, Nautic, U-Series, MCST …), read live from the scripts of their authors, who own them. **Add** takes the open ship or files (a mod script brings all its ships). A click opens a ship; dragging changes order and tier, and so the number (second ship of tier 3 = 302). Upgrades are those the game chooses, or your own. **Export…** writes all ships at once: one mod with the whole series, ship editor and modding code, OBJ, FBX, pictures, as a folder or a .zip. **Test fly** starts with the first ship; with a full cargo of gems 9 / 0 upgrade to the next tier. Order and own upgrades are kept in `.shipseries.json` in the folder; your ship files change only with **Write the numbers into the ships**.
- **Upgrade tree** (**Tree** in the Series window): the series drawn like the ship tree of the game. Pull a line from the dot below a ship to a ship of the next tier to connect them, click a line to cut it, drag a ship to another place to change its number (the model within a tier, tier and model in another one; also in the code of the ships), press **+** to insert ships there, **Undo** takes changes back. **Insert ships…** copies ships of your library, of another series, of the game and its mods, or files to the place you choose. **Take it out of the series** moves a ship to the folder `Taken out` of the series; nothing is deleted.
- **Mod for a game mode…** (**File → Export**, or **Export ▾** in the Series window): one complete script for starblast.io/modding.html with all ships and the code of the mode: Survival, Team, Invasion, Deathmatch, Battle Royale or no preset mode, with all their options, which the series remembers; or your ships in the script of Rumble, Capture the Flag, SDC, SRC or Destroy the Mothership, with the rules of the mod unchanged.
- **Match…**: a Team or Survival game against ships that the computer flies, with your open series or an existing one, and with your own numbers (teams, bots, gems, speed, stations …). See the README of the website.
- **Graphics card**: the 3D view is drawn by the graphics card (hardware acceleration is on by default). On laptops with two graphics chips the program asks for the stronger one. **View → Graphics** shows whether the card is really used (and what to try if not), and can turn hardware acceleration or the stronger-card preference off, for computers with a broken driver. On Windows you can also set the program to "High performance" under Settings → System → Display → Graphics.
- **AI button**: **AI** in the top bar opens the window that connects Claude to the program; its dot turns green when an AI has shown a ship in the window.
- **Building with an AI**: while the program runs, the Studio's [MCP server](https://github.com/4330cfHelioChrome/starblast-ship-studio#mcp-server-build-ships-with-an-ai) shows every ship it builds here, part by part, instead of in a browser. A window with unsaved work is never used for it; a ship of the AI whose window you close stays closed until you ask for it. The program also carries the server and updates it: `mcp.js` puts it into `.starblast-ship-studio` in the home folder at every start, and servers that run already hand over to it. **Help → Build ships with an AI (MCP)…** connects Claude Desktop or Claude Code, once. Folders and series that the AI makes go into the ship library (its place is written into `library.json` in `.starblast-ship-studio`), and the library, the Series window and open windows follow every change (`link.js`).
- **Works offline**: all files are inside the program. Only *Find ship* and the aliens and pods of the test flight need the internet (they are read live from the Ship Index, the original mod sources and the game's server; what was read once is kept for offline use).
- **Updates**: the installed program checks the GitHub releases of this project and offers new versions (Help → Check for updates).
- It remembers the window size and position. The Guide opens in its own window (F1); links to other sites open in your browser.

Your work is autosaved in the program, separately from the website's autosave (they do not share data). Use Save to keep a file.

Unsaved work is also kept in a recovery file every few seconds. It is removed when you save or close the window on purpose; after a crash or power cut the program offers to recover it at the next start. `.ship` files open in the program (double-click after installing); the version is shown in Settings → About.

## Install

Download from the **Releases** page:

- **Windows**: `Starblast-Ship-Studio-Setup-<version>.exe` (installer) or `Starblast-Ship-Studio-<version>-portable.exe` (no installation, no automatic updates). The program is not code-signed, so Windows SmartScreen may warn on the first start: choose *More info → Run anyway*.
- **Linux**: `Starblast-Ship-Studio-<version>-linux-x86_64.AppImage`. Make it executable (`chmod +x`) and start it.

## How it is made

- [Electron](https://www.electronjs.org/): a Chromium window plus a small Node program (`main.js`). Electron is used because the Studio draws with WebGL, which then behaves exactly as in the browser on every computer.
- `app/` is a copy of the built website (the website's `dist/`), shown through a private `studio://` address. The website stays the one source of truth: after changing it, run `npm run sync` here (it builds the website, copies it into `app/` and writes `app/WEB-VERSION.txt`), then commit `app/`.
- `main.js`: windows, the file of each window, menu and keys, Save dialogs, clipboard, updates, safety rules (the window can only show the Studio's own pages, other links go to the browser, no camera / location permission). `library.js`: the ship library (listing, pictures, changes, search, export). `series.js`: ship series (tier folders, order, upgrades, export of all). `cache.js`: the offline copy of what Find ship reads. `link.js`: the named pipe or socket file through which the MCP server asks to show a ship file. `settings.js` + `ui/`: the Settings window. `ctx.js`: what these share.
- `preload.js`: runs inside the page and adapts it to the program (see above): hides the logo / site links, adds *Open file*, handles drag and drop.
- `thumb/`: a hidden page that draws the ship pictures of the library. A ship file is code, so it is run in a sandboxed Worker there (3 second limit), never in the program's own process.
- `lib.js`: small tested helpers (safe file paths, library paths, folder names, sorting, unique file names, window position, file named on the command line, recent list, .zip files).

## Develop

```
npm install
npm run sync            # copy the website here (expects ../starblast-ship-studio, or: node scripts/sync.js <folder>)
npm start               # run it
npm test                # unit tests
xvfb-run -a node scripts/e2e.js         # starts the real program: window layout, Open file, drag and drop, Save, multi-file export, Guide, library, folder looks (needs a screen; xvfb on a server)
xvfb-run -a node scripts/e2e-files.js   # the file features: save to the same file, windows, clipboard, keys in Settings, library changes, folder export, offline copy
xvfb-run -a node scripts/e2e-link.js    # the MCP server of ../starblast-ship-studio builds ships in the running program
xvfb-run -a node scripts/e2e-series.js  # ship series: create, sort, order, upgrades, export, upgrading in the test flight
xvfb-run -a node scripts/e2e-match.js   # a series from an existing mod, a match with it
npm run dist:linux      # AppImage into dist/ (Windows installers are built by the release workflow)
```

## Release

1. `npm run sync`, commit `app/`.
2. Raise `version` in `package.json`, commit.
3. `git tag v<version>` and `git push --tags`. The *Release* workflow builds the Windows and Linux files and attaches them to a GitHub release; installed programs then offer the update.

The auto-update needs the releases to be readable without a login, so the repository has to be public.

## License

MIT, see `LICENSE`.
