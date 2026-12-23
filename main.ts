// BotArena entry program (Node 22, standard library only).
//
// The app itself is the static site under game/ — plain HTML and classic
// scripts that open directly in a desktop browser with no build step and no
// network request. This program hands it in: it copies game/ and
// screenshots/ from beside this file to /output and writes
// /output/dossier.json with buildDossier from the vendored make.fun game
// library (vendor/makefun-game.ts, used unchanged).
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps for this competition: dossier source text, screenshot
// count/size, and the game tree's file count, total bytes and path length.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyIntoOutput(name: string): void {
  const source = join(here, name);
  if (!existsSync(source)) {
    throw new Error(`main.ts: ${name}/ is missing beside main.ts`);
  }
  cpSync(source, join(out, name), { recursive: true });
}

mkdirSync(out, { recursive: true });
copyIntoOutput('game');
copyIntoOutput('screenshots');

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`BotArena: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: buildDossier refuses this entry: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
