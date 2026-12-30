// match-state.js — the rules of the match: ends, hammer, turn order,
// free-guard zone, hog-line and out-of-play rulings, and end scoring.
import { SHEET, inHouse, isGuard, distanceToTee } from './stone-physics.js';

export const TEAMS = {
  ember: { key: 'ember', name: 'EMBER', skip: 'You', colour: '#e4572e', dark: '#a83a18', light: '#ff9a66' },
  tide: { key: 'tide', name: 'TIDE', skip: 'Skip Marlow', colour: '#17a2b8', dark: '#0d6e80', light: '#5fd4e6' },
};

export const STONES_PER_END = 8;      // per team, as in the real game
export const FREE_GUARD_SHOTS = 4;    // opening deliveries under guard protection

export function otherTeam(team) {
  return team === 'ember' ? 'tide' : 'ember';
}

export function createMatch(totalEnds = 4) {
  return {
    totalEnds,
    end: 1,                    // current end, 1-based
    extraEnd: false,
    hammer: 'ember',           // who throws last this end (you start with it)
    stones: [],                // stones on the sheet this end
    thrown: { ember: 0, tide: 0 },
    endScores: [],             // [{ember, tide}] per finished end
    totals: { ember: 0, tide: 0 },
    finished: false,
    winner: null,
  };
}

// Whose delivery is next? The non-hammer team leads off, then alternate.
export function nextThrower(match) {
  const total = match.thrown.ember + match.thrown.tide;
  if (total >= STONES_PER_END * 2) return null;
  const lead = otherTeam(match.hammer);
  return total % 2 === 0 ? lead : match.hammer;
}

export function stonesLeft(match, team) {
  return STONES_PER_END - match.thrown[team];
}

export function deliveryNumber(match) {
  return match.thrown.ember + match.thrown.tide + 1;
}

// Snapshot guard positions before a shot so a free-guard violation can be
// undone exactly (guard restored, offending stone removed).
export function snapshotGuards(match) {
  return match.stones.filter(isGuard).map((s) => ({ id: s.id, team: s.team, x: s.x, y: s.y }));
}

// Rule on a finished shot. Returns a list of ruling notes for commentary:
// hog-line removal, free-guard violation. Mutates match.stones.
export function ruleOnShot(match, thrown, guardsBefore) {
  const notes = [];
  // Hog line: a delivered stone that stops short of fully crossing the hog
  // line without touching another stone is taken off.
  if (thrown.inPlay && !thrown.touchedStone && thrown.x - SHEET.stoneR < SHEET.hogX) {
    thrown.inPlay = false;
    notes.push({ type: 'hog', stone: thrown });
  }
  // Free-guard zone: during the opening deliveries an opponent guard may
  // not be knocked out of play. If it was, restore it and remove the
  // offending delivered stone.
  if (deliveryNumber(match) <= FREE_GUARD_SHOTS) {
    for (const g of guardsBefore) {
      if (g.team === thrown.team) continue;
      const stone = match.stones.find((s) => s.id === g.id);
      if (stone && !stone.inPlay) {
        stone.inPlay = true;
        stone.x = g.x; stone.y = g.y; stone.vx = 0; stone.vy = 0; stone.moving = false;
        thrown.inPlay = false; thrown.moving = false;
        notes.push({ type: 'freeGuard', stone, thrown });
      }
    }
  }
  return notes;
}

// Who is counting right now, and how many? Only stones in the house count;
// the team with the closest stone scores one per stone closer than the
// opponent's best.
export function countScore(stones) {
  const inPlay = stones.filter((s) => inHouse(s))
    .map((s) => ({ team: s.team, d: distanceToTee(s) }))
    .sort((a, b) => a.d - b.d);
  if (inPlay.length === 0) return { team: null, points: 0, closest: null };
  const best = inPlay[0];
  const oppBest = inPlay.find((s) => s.team !== best.team);
  const limit = oppBest ? oppBest.d : Infinity;
  const points = inPlay.filter((s) => s.team === best.team && s.d < limit).length;
  return { team: best.team, points, closest: best.d };
}

// The live count, stone by stone: who is lying, how many, and exactly
// which stones are counting (closest first) so the HUD can say
// "EMBER LYING 2" and the renderer can number the counting stones.
export function liveCount(stones) {
  const ranked = stones.filter((s) => inHouse(s))
    .map((s) => ({ stone: s, d: distanceToTee(s) }))
    .sort((a, b) => a.d - b.d);
  if (ranked.length === 0) {
    return { team: null, points: 0, countingIds: [], closest: null };
  }
  const best = ranked[0];
  const oppBest = ranked.find((r) => r.stone.team !== best.stone.team);
  const limit = oppBest ? oppBest.d : Infinity;
  const counting = ranked.filter(
    (r) => r.stone.team === best.stone.team && r.d < limit);
  return {
    team: best.stone.team,
    points: counting.length,
    countingIds: counting.map((r) => r.stone.id),
    closest: best.d,
  };
}

// Close the end: record the score, pass or retain the hammer, and decide
// whether the match is done, needs an extra end, or rolls on.
// Returns { scoredTeam, points, blank, matchOver, extraEnd }.
export function finishEnd(match) {
  const { team, points } = countScore(match.stones);
  const score = { ember: 0, tide: 0 };
  if (team) score[team] = points;
  match.endScores.push(score);
  match.totals.ember += score.ember;
  match.totals.tide += score.tide;

  const blank = !team;
  // Hammer passes to the team that did not score; a blank end keeps it.
  if (!blank) match.hammer = otherTeam(team);

  const regulationDone = match.end >= match.totalEnds;
  let matchOver = false;
  let extraEnd = false;
  if (regulationDone) {
    if (match.totals.ember === match.totals.tide) {
      extraEnd = true; // tied: one more end settles it
    } else {
      matchOver = true;
      match.finished = true;
      match.winner = match.totals.ember > match.totals.tide ? 'ember' : 'tide';
    }
  }
  return { scoredTeam: team, points, blank, matchOver, extraEnd };
}

// Set up the next end on a clean sheet.
export function startNextEnd(match, extraEnd = false) {
  match.end += 1;
  match.extraEnd = extraEnd;
  match.stones = [];
  match.thrown = { ember: 0, tide: 0 };
}
