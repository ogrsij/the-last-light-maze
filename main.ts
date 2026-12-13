// THE LAST LIGHT — entry point for make.fun's "Make the best maze game".
//
// The game itself is the static folder beside this file: game/index.html and
// its ES modules (config / random / maze / audio / render / main), no library,
// no network, playable offline in a desktop browser. This program hands the
// entry in: it copies game/ and screenshots/ to the output directory
// (MAKEFUN_OUTPUT_DIR outside the grader, /output inside it) and writes
// dossier.json with the vendored make.fun library, under the scorer's caps.
//
// A lantern maze in five floors: light is sight and steps burn it, the
// exploration map fills as you go, and FLARE / PHASE / MARK change the route.
// Every step costs light. Every choice matters.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: four screenshots at 256 KiB, the game tree inside its
// file/byte budget, and the dossier text budget that shapes the output.
function dossierCaps(): DossierCaps {
  return {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  };
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, dossierCaps()));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
