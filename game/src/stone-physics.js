// stone-physics.js — the ice itself: sheet geometry, sliding friction, curl,
// sweeping, stone-on-stone collisions and whole-shot simulation.
// All distances are metres on a harbour sheet shortened for the screen:
// hack at x=0, stones travel toward +x, the house (tee) sits at x=12.5.

export const SHEET = {
  hackX: 0,          // delivery point
  hogX: 6.5,         // near hog line: a delivered stone must fully cross it
  teeX: 12.5,        // centre of the house
  backX: 14.35,      // back line: past it a stone is out
  halfWidth: 2.8,    // side lines at y = +/- halfWidth
  houseR: 1.83,      // outer ring of the house
  stoneR: 0.17,      // stone radius (a touch generous: take-outs bite)
  viewMinX: -1.35,   // what the camera shows
  viewMaxX: 15.75,
  viewHalfY: 3.42,
};

export const ICE = {
  friction: 0.8,          // m/s^2 of sliding deceleration on unswept ice
  sweepFriction: 0.60,    // sweeping multiplies friction by this (runs far)
  sweepCurl: 0.36,        // sweeping multiplies curl by this (line straightens)
  curlStrength: 0.165,    // lateral curl acceleration scale (~0.65 m on a draw)
  restitution: 0.94,      // stone-on-stone bounciness
  stopSpeed: 0.035,       // below this a stone is at rest
};

// Speed that, unswept and straight, stops exactly on the tee: "draw weight".
export function drawSpeed() {
  return Math.sqrt(2 * ICE.friction * (SHEET.teeX - SHEET.hackX));
}

// Weight is quoted as a multiple of draw weight: ~0.82 guard, 1.0 draw,
// 1.35+ take-out. Returns the release speed for a weight.
export function speedForWeight(weight) {
  return weight * drawSpeed();
}

let nextStoneId = 1;

export function createStone(team, x, y) {
  return {
    id: nextStoneId++,
    team,                 // 'ember' | 'tide'
    x, y,
    vx: 0, vy: 0,
    turn: 0,              // +1 curls right (clockwise), -1 curls left
    angle: Math.random() * Math.PI * 2, // handle orientation, for drawing
    spin: 0,
    moving: false,
    inPlay: true,
    delivered: false,     // true for the stone currently being thrown
    touchedStone: false,  // has it made contact this shot (hog-line rule)
    trail: [],            // recent positions, for the brush trail
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s, trail: [] }));
}

export function stoneSpeed(s) {
  return Math.hypot(s.vx, s.vy);
}

export function distanceToTee(s) {
  return Math.hypot(s.x - SHEET.teeX, s.y);
}

// A stone counts in the house if any part of it touches the outer ring.
export function inHouse(s) {
  return s.inPlay && distanceToTee(s) - SHEET.stoneR <= SHEET.houseR;
}

// Is this stone a free-guard-zone guard? Between hog and tee, outside house.
export function isGuard(s) {
  return s.inPlay && s.x > SHEET.hogX && s.x < SHEET.teeX && !inHouse(s);
}

function applyIceForces(s, dt, swept) {
  const speed = stoneSpeed(s);
  if (speed <= 0) return;
  const ux = s.vx / speed, uy = s.vy / speed;
  // Curl: lateral acceleration grows as the stone slows, the way real
  // stones bend most in the last metres of travel.
  let curl = ICE.curlStrength * (1.7 / (0.85 + speed));
  if (swept) curl *= ICE.sweepCurl;
  const px = -uy, py = ux; // right-hand side of travel (screen y is down)
  s.vx += px * s.turn * curl * dt;
  s.vy += py * s.turn * curl * dt;
  // Friction opposes travel; sweeping warms the ice and lets it run.
  let decel = ICE.friction * (swept ? ICE.sweepFriction : 1);
  const newSpeed = Math.max(0, stoneSpeed(s) - decel * dt);
  if (newSpeed <= ICE.stopSpeed) {
    s.vx = 0; s.vy = 0; s.moving = false;
  } else {
    const k = newSpeed / stoneSpeed(s);
    s.vx *= k; s.vy *= k;
  }
  s.angle += s.spin * dt;
  s.spin *= Math.max(0, 1 - 0.25 * dt);
}

function resolveCollisions(stones, events) {
  const R = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.inPlay) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.inPlay) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      // Separate the overlap so stones never interpenetrate.
      const push = (R - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      // Equal-mass impulse along the line of centres, with restitution.
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -(1 + ICE.restitution) / 2 * rel;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        // A whisper of spin passes to the struck stone.
        b.turn = b.turn || a.turn * 0.6;
        b.spin += a.spin * 0.35;
        a.touchedStone = true; b.touchedStone = true;
        if (events) events.push({ type: 'hit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, force: -rel });
      }
      if (stoneSpeed(a) > ICE.stopSpeed) a.moving = true;
      if (stoneSpeed(b) > ICE.stopSpeed) b.moving = true;
    }
  }
}

function removeOutOfPlay(stones, events) {
  for (const s of stones) {
    if (!s.inPlay) continue;
    const outSide = Math.abs(s.y) > SHEET.halfWidth;
    const outBack = s.x - SHEET.stoneR > SHEET.backX;
    const outFront = s.x < -0.9;
    if (outSide || outBack || outFront) {
      s.inPlay = false; s.moving = false; s.vx = 0; s.vy = 0;
      if (events) events.push({ type: 'out', stone: s });
    }
  }
}

// Advance every stone by dt seconds. `sweptId` is the stone being swept
// (or null). Returns true while anything is still moving.
export function stepPhysics(stones, dt, sweptId = null, events = null) {
  let anyMoving = false;
  for (const s of stones) {
    if (!s.inPlay || !s.moving) continue;
    anyMoving = true;
    applyIceForces(s, dt, s.id === sweptId);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }
  resolveCollisions(stones, events);
  removeOutOfPlay(stones, events);
  return stones.some((s) => s.inPlay && s.moving);
}

// Release a fresh stone from the hack. angle is radians from the centre
// line (positive aims toward +y), weight is a multiple of draw weight.
export function releaseStone(team, angle, weight, turn) {
  const s = createStone(team, SHEET.hackX, 0);
  const speed = speedForWeight(weight);
  s.vx = Math.cos(angle) * speed;
  s.vy = Math.sin(angle) * speed;
  s.turn = turn;
  s.spin = turn * 1.15;
  s.moving = true;
  s.delivered = true;
  return s;
}

// Simulate a whole shot on a clone; the real stones are untouched.
// Used by the AI skip and by the dotted predicted line.
export function simulateShot(stones, team, angle, weight, turn, swept = false) {
  const sim = cloneStones(stones.filter((s) => s.inPlay));
  const thrown = releaseStone(team, angle, weight, turn);
  sim.push(thrown);
  const path = [{ x: thrown.x, y: thrown.y }];
  const dt = 1 / 120;
  let hitAt = null;
  for (let t = 0; t < 14; t += dt) {
    const before = thrown.touchedStone;
    const moving = stepPhysics(sim, dt, swept ? thrown.id : null);
    if (!before && thrown.touchedStone && !hitAt) hitAt = { x: thrown.x, y: thrown.y };
    if (path.length === 0 || Math.hypot(thrown.x - path[path.length - 1].x, thrown.y - path[path.length - 1].y) > 0.22) {
      path.push({ x: thrown.x, y: thrown.y });
    }
    if (!moving) break;
  }
  return { stones: sim, thrown, path, hitAt };
}
