// Copies the built web Studio (the website's dist/) into app/, the files this program shows.
// The website stays the one source of truth: build it there, then run `npm run sync` here and commit app/.
// Usage: node scripts/sync.js [path to the starblast-ship-studio folder]   (default: ../starblast-ship-studio, or $STUDIO_DIR)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const web = path.resolve(process.argv[2] || process.env.STUDIO_DIR || path.join(__dirname, '..', '..', 'starblast-ship-studio'));
const out = path.join(__dirname, '..', 'app');
if (!fs.existsSync(path.join(web, 'build.js'))) { console.error('The web Studio was not found at ' + web + '\nPass its folder: node scripts/sync.js <folder>'); process.exit(1); }
execFileSync(process.execPath, ['build.js'], { cwd: web, stdio: 'inherit' });
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(web, 'dist'), out, { recursive: true });
fs.rmSync(path.join(out, 'download.html'), { force: true });                 // the page for downloading the program is for the website only
let rev = '';
try { rev = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: web }).toString().trim(); } catch (e) {}
fs.writeFileSync(path.join(out, 'WEB-VERSION.txt'), `Built from starblast-ship-studio ${rev || '(unknown revision)'}\n`);
console.log('Copied the web Studio to app/ (' + (rev || 'unknown revision') + ')');
