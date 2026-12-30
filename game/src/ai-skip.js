// ai-skip.js — Skip Marlow of the Tide: reads the house, weighs guard,
// draw, freeze and take-out options by simulating candidate deliveries
// on the real physics, then calls the shot with a line of commentary.
import { SHEET, simulateShot, inHouse, isGuard, distanceToTee } from './stone-physics.js';
import { countScore, otherTeam, deliveryNumber, FREE_GUARD_SHOTS } from './match-state.js';

// Three skips in one coat: Club Marlow is learning the ice, Pro Marlow
// is the harbour regular, and full Marlow searches a finer grid and
// executes almost exactly the shot she called. The level is shown in
// the HUD and changes both the search and the execution error.
export const AI_LEVELS = {
  club: {
    label: 'CLUB', aimStep: 0.45, weightStep: 0.09,
    angleError: 0.016, weightError: 0.075, taste: 0.16,
  },
  pro: {
    label: 'PRO', aimStep: 0.3, weightStep: 0.06,
    angleError: 0.007, weightError: 0.028, taste: 0.05,
  },
  marlow: {
    label: 'MARLOW', aimStep: 0.18, weightStep: 0.035,
    angleError: 0.0025, weightError: 0.01, taste: 0.015,
  },
};
export const AI_LEVEL_ORDER = ['club', 'pro', 'marlow'];

// How good is this position for `team`? Counting stones dominate, then
// stones in the house, then guards shielding something worth shielding.
export function evaluatePosition(stones, team) {
  const opp = otherTeam(team);
  const count = countScore(stones);
  let score = 0;
  if (count.team === team) score += 3.2 * count.points;
  if (count.team === opp) score -= 3.2 * count.points;
  for (const s of stones) {
    if (!s.inPlay) continue;
    const sign = s.team === team ? 1 : -1;
    if (inHouse(s)) {
      score += sign * (1.5 - distanceToTee(s) / SHEET.houseR);
    } else if (isGuard(s)) {
      // A centre guard in front of a counting stone is gold; a stray
      // guard in front of nothing is decoration.
      const shields = stones.some((o) => o.inPlay && o.team === s.team && inHouse(o)
        && Math.abs(o.y - s.y) < 0.55);
      score += sign * (shields ? 0.85 : 0.3);
    }
  }
  return score;
}

// Name a shot from its weight and what it is aimed at.
export function classifyShot(weight, targetStone) {
  if (weight < 0.92) return 'Guard';
  if (weight < 1.13) return targetStone ? 'Freeze' : 'Draw';
  if (weight < 1.38) return targetStone ? 'Hit & roll' : 'Raise / tap-back';
  return targetStone ? 'Take-out' : 'Peel';
}

const CALLS = {
  Guard: ['Marlow calls a guard — “cover the front door.”',
    'Tide puts a guard up. “Make them come to us.”'],
  Draw: ['Marlow wants the draw, curling in behind cover.',
    '“Draw weight, sweepers ready,” calls the Tide skip.'],
  Freeze: ['A freeze — Marlow wants to snuggle right onto that stone.',
    '“Freeze it. Touching, not moving it.”'],
  'Hit & roll': ['Hit and roll — remove it and hide behind the guard.',
    'Marlow calls the hit-and-roll to the side.'],
  'Raise / tap-back': ['A tap-back to promote their own stone.'],
  'Take-out': ['Take-out weight! Marlow wants that stone gone.',
    '“Peel it clean,” says Marlow. Heavy weight coming.'],
  Peel: ['A peel — clearing the front of the house.'],
};

// Choose the AI delivery at a difficulty level (see AI_LEVELS). `rng`
// is injectable so demo scenes stay seeded.
// Returns { angle, weight, turn, label, commentary, sweep, level }.
export function chooseAiShot(match, team, rng = Math.random, levelKey = 'pro') {
  const level = AI_LEVELS[levelKey] || AI_LEVELS.pro;
  const base = evaluatePosition(match.stones, team);
  const inFreeGuard = deliveryNumber(match) <= FREE_GUARD_SHOTS;
  let best = null;

  // Candidate grid: aim lines across the house, weights from guard to
  // peel, both turns. Each candidate is played out on cloned physics.
  // Stronger skips search a finer grid (Marlow: ~13x24x2 deliveries).
  const aimOffsets = [];
  for (let o = -1.35; o <= 1.351; o += level.aimStep) aimOffsets.push(o);
  const weights = [];
  for (let w = 0.78; w <= 1.66; w += level.weightStep) weights.push(w);
  for (const turn of [1, -1]) {
    for (const offset of aimOffsets) {
      const angle = Math.atan2(offset, SHEET.teeX);
      for (const weight of weights) {
        const sim = simulateShot(match.stones, team, angle, weight, turn, weight < 1.15);
        // A shot that removes a protected guard would be ruled back:
        // never call it.
        if (inFreeGuard && sim.stones.some((s) => s.team !== team && !s.inPlay
          && match.stones.some((o) => o.id === s.id && isGuard(o)))) continue;
        let value = evaluatePosition(sim.stones, team) - base;
        // Small tastes: prefer keeping the thrown stone in play, and
        // prefer a plan over a prayer when values tie.
        if (sim.thrown.inPlay) value += 0.12;
        value += rng() * level.taste;
        if (!best || value > best.value) {
          best = { angle, weight, turn, value, sim };
        }
      }
    }
  }

  // What was it aimed at? Nearest opponent stone to the aim line.
  const target = nearestStoneToLine(match.stones, otherTeam(team), best.angle);
  const label = classifyShot(best.weight, target && target.d < 0.45 ? target.stone : null);
  const calls = CALLS[label] || CALLS.Draw;

  // Execution is human: error on line and weight, sized by the level —
  // Club Marlow sprays, full Marlow threads the needle she called.
  return {
    angle: best.angle + (rng() - 0.5) * level.angleError,
    weight: best.weight * (1 + (rng() - 0.5) * level.weightError),
    turn: best.turn,
    label,
    commentary: calls[Math.floor(rng() * calls.length)],
    sweep: best.weight < 1.15, // sweepers work the draws and guards
    level: levelKey,
  };
}

function nearestStoneToLine(stones, team, angle) {
  let best = null;
  for (const s of stones) {
    if (!s.inPlay || s.team !== team) continue;
    // Perpendicular distance from the delivery line through the hack.
    const d = Math.abs(Math.sin(angle) * s.x - Math.cos(angle) * s.y);
    if (!best || d < best.d) best = { stone: s, d };
  }
  return best;
}
