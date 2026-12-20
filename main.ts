// RIVERPOST 12 — 12 parcels, 90 seconds, 3 airstrips (Node 22, stdlib only).
//
// Three candidate approaches were drafted for this final round:
//   A. RIVERPOST 12: bright daytime courier flight, huge red post-plane in
//      chase view, 12 glowing delivery rings along a winding river between
//      patchwork fields and a coast, land on the third airstrip to win.
//   B. Rescue helicopter winching survivors off rooftops — rejected: hover
//      flight reads poorly in a thumbnail and a winch cable is fiddly to
//      judge from screenshots.
//   C. Crop-duster spraying field rows against the clock — rejected:
//      green-on-green terrain, and spray rows make a weaker target than a
//      glowing ring with a parcel number on it.
// A won: the clearest screenshot (plane, ring, river, HUD all legible at a
// glance), concrete numbers in the title, and a complete loop — throttle,
// pitch, roll, deliveries, fuel, clock, landing win and crash loss.
//
// This program hands the game in: it copies game/ and screenshots/ beside
// this file to /output (MAKEFUN_OUTPUT_DIR outside the grader) and writes
// /output/dossier.json with the vendored make.fun library, byte for byte
// the way the scorer rebuilds it.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fail loudly here, where the maker can read it, rather than in the grader:
// the entry is game/index.html plus 3-4 screenshots, nothing else counts.
if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('main.ts: game/index.html is missing beside this file');
  process.exit(1);
}
if (!existsSync(join(here, 'screenshots'))) {
  console.error('main.ts: screenshots/ is missing beside this file');
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
console.log('RIVERPOST 12: game, screenshots and dossier.json written to ' + out);
