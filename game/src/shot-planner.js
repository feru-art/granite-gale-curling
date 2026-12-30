// shot-planner.js — the skip's call made visible: Guard, Draw and
// Take-out plans for the player, each solved on the real physics
// (aim line, weight and turn that actually produce that shot), plus a
// recommendation that reads who is lying, the hammer and stones left.
import { SHEET, simulateShot, inHouse, isGuard, distanceToTee } from './stone-physics.js';
import { countScore, stonesLeft } from './match-state.js';

export const SHOT_PLANS = [
  { key: 'guard', label: 'GUARD', blurb: 'cover the front' },
  { key: 'draw', label: 'DRAW', blurb: 'curl to the button' },
  { key: 'takeout', label: 'TAKE-OUT', blurb: 'remove their shot' },
];

// Solve a delivery that lands the thrown stone nearest (targetX, targetY),
// searching aim lines, weights and both turns on cloned physics. Stones
// already on the sheet are part of the simulation, so a draw that would
// clip the guard is scored as the collision it really is.
export function solveDeliveryTo(stones, team, targetX, targetY, weightRange) {
  let best = null;
  for (const turn of [1, -1]) {
    for (let aimY = -2.1; aimY <= 2.11; aimY += 0.21) {
      const angle = Math.atan2(aimY, SHEET.teeX);
      for (let w = weightRange[0]; w <= weightRange[1] + 0.001; w += 0.045) {
        const sim = simulateShot(stones, team, angle, w, turn);
        if (!sim.thrown.inPlay) continue;
        const err = Math.hypot(sim.thrown.x - targetX, sim.thrown.y - targetY);
        if (!best || err < best.err) best = { angle, weight: w, turn, err, sim };
      }
    }
  }
  return best;
}

// The opponent stone a take-out should remove: their shot stone, or the
// guard standing in front of it when the shot stone is buried.
export function takeoutTarget(stones, team) {
  const foes = stones.filter((s) => s.inPlay && s.team !== team);
  const inHouseFoes = foes.filter(inHouse)
    .sort((a, b) => distanceToTee(a) - distanceToTee(b));
  if (inHouseFoes.length) return inHouseFoes[0];
  const guards = foes.filter(isGuard)
    .sort((a, b) => Math.abs(a.y) - Math.abs(b.y));
  return guards[0] || null;
}

// Build one named plan for the player: { key, label, angle, weight,
// turn, why }. The weight is the charge to release at; the aim line and
// turn are set for you, sweeping is still yours to judge.
export function planShot(match, key, team = 'ember') {
  const stones = match.stones;
  if (key === 'takeout') {
    const target = takeoutTarget(stones, team);
    if (target) {
      // Hit it full enough to remove it and stay: search heavier weights
      // for the line that clears the target and keeps the thrown stone.
      let best = null;
      for (const turn of [1, -1]) {
        for (let aimY = target.y - 1.1; aimY <= target.y + 1.11; aimY += 0.11) {
          const angle = Math.atan2(aimY, SHEET.teeX);
          for (let w = 1.28; w <= 1.78; w += 0.05) {
            const sim = simulateShot(stones, team, angle, w, turn);
            const struck = sim.stones.find((s) => s.id === target.id);
            const cleared = !struck.inPlay || distanceToTee(struck) > SHEET.houseR;
            if (!cleared) continue;
            const stay = sim.thrown.inPlay ? distanceToTee(sim.thrown) : 2.6;
            const value = stay + (sim.thrown.inPlay ? 0 : 1.2);
            if (!best || value < best.value) best = { angle, weight: w, turn, value };
          }
        }
      }
      if (best) {
        return { key, label: 'TAKE-OUT', ...best,
          why: 'Remove their shot stone and roll in to count.' };
      }
    }
    const peel = solveDeliveryTo(stones, team, SHEET.teeX, 0, [1.45, 1.7]);
    return { key, label: 'TAKE-OUT', angle: peel.angle, weight: peel.weight,
      turn: peel.turn, why: 'Heavy weight through the house to clear it.' };
  }
  if (key === 'guard') {
    const count = countScore(stones);
    const shieldY = count.team === team && count.closest !== null
      ? (stones.filter((s) => s.inPlay && s.team === team && inHouse(s))
          .sort((a, b) => distanceToTee(a) - distanceToTee(b))[0]?.y ?? 0)
      : 0;
    const solved = solveDeliveryTo(stones, team, 10.55, shieldY, [0.72, 0.95]);
    return { key, label: 'GUARD', angle: solved.angle, weight: solved.weight,
      turn: solved.turn,
      why: count.team === team
        ? 'Guard your counting stone — make them draw around it.'
        : 'Put a guard up and build the end behind it.' };
  }
  const solved = solveDeliveryTo(stones, team, SHEET.teeX, 0, [0.9, 1.12]);
  return { key, label: 'DRAW', angle: solved.angle, weight: solved.weight,
    turn: solved.turn, why: 'Draw weight, curling onto the button. Sweep it home.' };
}

// Which plan would a skip call? Reads the lying count, stones left and
// the hammer, so the recommendation itself teaches end strategy.
export function recommendPlan(match, team = 'ember') {
  const count = countScore(match.stones);
  const foe = team === 'ember' ? 'tide' : 'ember';
  const mineLeft = stonesLeft(match, team);
  const foeLeft = stonesLeft(match, foe);
  const hasGuard = match.stones.some((s) => s.team === team && isGuard(s));
  let key = 'draw';
  let reason = 'Nothing decided yet — draw to the button and take the house.';
  if (count.team === foe && count.points >= 2 && mineLeft > 1) {
    key = 'takeout';
    reason = `They lie ${count.points}. Take out the shot stone before it grows.`;
  } else if (count.team === foe && mineLeft === 1) {
    key = 'draw';
    reason = 'Last stone: out-draw them onto the button to steal the end.';
  } else if (count.team === team && !hasGuard && foeLeft > 0) {
    key = 'guard';
    reason = `You lie ${count.points} with the front open — guard it.`;
  } else if (count.team === team && hasGuard) {
    key = 'draw';
    reason = 'Guard is up. Draw in behind it and pile up the count.';
  } else if (count.team === foe && count.points === 1 && mineLeft > 2) {
    key = 'takeout';
    reason = 'They lie one. Remove it while you still have stones to spare.';
  }
  return { ...planShot(match, key, team), reason };
}
