// Rubik's Cube solver for rubiks-cube-solver-01-run-20261129.
//
// Strategy: Herbert Kociemba's two-phase algorithm (solver.mjs, derived from cubejs 1.3.2, the house baseline's
// own code) run as a portfolio, keeping the shortest verified solution:
//   - three whole-cube relabelings (rotations.mjs): the cube as drawn, with the R/L faces as the U/D axis, and
//     with the F/B faces as the U/D axis. Two-phase search is axis-sensitive, so each relabeling finds different
//     solutions; the shortest wins.
//   - the inverse cube: solving the inverse cube and inverting the solution gives another, different solution
//     for the original cube; the shortest wins.
//   - a depth-6 hash table of the subgroup G1 (buildG1Hash in solver.mjs) finishes phase 2 by lookup.
// Each search runs on a fixed node budget, never the clock, so two executions write the same bytes. The whole
// run budgets about 14 seconds on this machine, inside the 60-second wall for the set.
//
// Determinism: no clock reads, no randomness, no environment reads except the input/output directories.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, buildG1Hash, solve } from './solver.mjs';
import { AXIS3, relabel, mapBack } from './rotations.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Node budget per two-phase search. Six searches per cube (3 axes, forward and inverse).
const NODES = 5000000;

const invMove = (m) => ((m / 3) | 0) * 3 + (m % 3 === 0 ? 2 : m % 3 === 2 ? 0 : 1);

/** The inverse of a cube state: applying it after the cube (or before it) solves the cube. */
function inverseCube(c) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) {
    inv.cp[c.cp[i]] = i;
    inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[c.ep[i]] = i;
    inv.eo[c.ep[i]] = c.eo[i];
  }
  return inv;
}

initTables();
buildG1Hash(6);

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const inv = inverseCube(cube);
  const invFacelets = inv.toFacelets();

  let best = null;
  const consider = (moves) => {
    if (moves && (!best || moves.length < best.length) && cube.clone().apply(moves).isSolved()) best = moves;
  };

  for (const rot of AXIS3) {
    const fwd = solve(Cube.fromFacelets(relabel(facelets, rot)), { maxLength: 22, nodes: NODES });
    if (fwd.moves) consider(mapBack(fwd.moves, rot));
    const rev = solve(Cube.fromFacelets(relabel(invFacelets, rot)), { maxLength: 22, nodes: NODES });
    if (rev.moves) consider(mapBack(rev.moves, rot).reverse().map(invMove));
  }

  // Fallback: the baseline's own first-solution search, so an instance is never left unanswered.
  if (best === null) {
    const fb = solve(cube, { maxLength: 22, first: true, nodes: 50000000 });
    if (fb.moves) best = fb.moves;
  }
  if (best === null) throw new Error(`${id}: no solution found`);

  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), best.map(moveName).join(' ') + '\n');
}
