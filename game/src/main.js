// main.js — Granite & Gale match orchestration: turn flow between you
// (Ember) and Skip Marlow (Tide), HUD scoreboard, commentary wire,
// end summaries, and seeded demo scenes (?scene=cover|aim|sweep|scoreboard)
// that stage real mid-end states through the same game code.
import {
  SHEET, createStone, releaseStone, stepPhysics, simulateShot,
  stoneSpeed, inHouse, distanceToTee,
} from './stone-physics.js';
import {
  TEAMS, createMatch, nextThrower, stonesLeft, snapshotGuards,
  ruleOnShot, countScore, finishEnd, startNextEnd, otherTeam,
} from './match-state.js';
import { chooseAiShot } from './ai-skip.js';
import { DeliveryInput } from './delivery-input.js';
import { createSheetRenderer } from './render-sheet.js';
import { RinkAudio } from './rink-audio.js';

const canvas = document.getElementById('sheet');
const renderer = createSheetRenderer(canvas);
const audio = new RinkAudio();

const els = {
  endLabel: document.getElementById('endLabel'),
  hammerTeam: document.getElementById('hammerTeam'),
  stonePips: document.getElementById('stonePips'),
  scoreboard: document.getElementById('scoreboard'),
  commentary: document.getElementById('commentary'),
  intentLabel: document.getElementById('intentLabel'),
  weightFill: document.getElementById('weightFill'),
  weightNeedle: document.getElementById('weightNeedle'),
  weightHint: document.getElementById('weightHint'),
  turnLeftBtn: document.getElementById('turnLeftBtn'),
  turnRightBtn: document.getElementById('turnRightBtn'),
  sweepBtn: document.getElementById('sweepBtn'),
  helpBtn: document.getElementById('helpBtn'),
  soundBtn: document.getElementById('soundBtn'),
  endsBtn: document.getElementById('endsBtn'),
  newBtn: document.getElementById('newBtn'),
  overlay: document.getElementById('overlay'),
  overlayTitle: document.getElementById('overlayTitle'),
  overlayBody: document.getElementById('overlayBody'),
  overlayClose: document.getElementById('overlayClose'),
};

let match = createMatch(4);
let phase = 'aim';           // aim | sliding | aiWait | pause | summary | scene
let phaseTimer = 0;
let thrownStone = null;
let guardsBefore = [];
let aiPlan = null;           // {sweep, label} for the AI stone in flight
let particles = [];
let banner = null;
let bannerTimer = 0;
let sceneName = null;
let overlayAction = null;    // what the overlay button does next
let lastTime = performance.now();
let clock = 0;

const input = new DeliveryInput(canvas, renderer.toSheet, {
  canAim: () => phase === 'aim',
  canSweep: () => phase === 'sliding' && thrownStone?.team === 'ember',
  onDeliver: (angle, weight, turn) => deliver('ember', angle, weight, turn),
  onHelp: () => showHelp(),
  onSound: () => toggleSound(),
});

function setCommentary(text) {
  els.commentary.textContent = text;
}

function showBanner(text, seconds = 1.6) {
  banner = text;
  bannerTimer = seconds;
}

// ---------- match flow ----------
function startMatch(totalEnds) {
  match = createMatch(totalEnds);
  thrownStone = null;
  particles = [];
  hideOverlay();
  setCommentary('First end at the harbour rink. Tide leads off — you hold the hammer and throw last.');
  beginTurn();
  refreshHud();
}

function beginTurn() {
  const thrower = nextThrower(match);
  if (!thrower) return;
  if (thrower === 'tide') {
    phase = 'aiWait';
    phaseTimer = 1.05;
    setCommentary('Skip Marlow is reading the ice…');
  } else {
    phase = 'aim';
    const left = stonesLeft(match, 'ember');
    setCommentary(left === 1 && match.hammer === 'ember'
      ? 'Last stone of the end — the hammer is yours. Make it count.'
      : `Your stone. ${left} Ember ${left === 1 ? 'stone' : 'stones'} left this end.`);
  }
  refreshHud();
}

let stonesBeforeShot = new Set();

function deliver(team, angle, weight, turn, plan = null) {
  guardsBefore = snapshotGuards(match);
  stonesBeforeShot = new Set(match.stones.filter((s) => s.inPlay).map((s) => s.id));
  thrownStone = releaseStone(team, angle, weight, turn);
  match.stones.push(thrownStone);
  match.thrown[team] += 1;
  aiPlan = plan;
  phase = 'sliding';
  audio.release();
  if (team === 'ember') {
    setCommentary('Away she goes — hold mouse or SPACE to sweep it home!');
  }
  refreshHud();
}

function finishShot() {
  const notes = ruleOnShot(match, thrownStone, guardsBefore);
  const count = countScore(match.stones);
  const teamName = TEAMS[thrownStone.team].name;
  let line = null;
  for (const note of notes) {
    if (note.type === 'hog') {
      line = `${teamName} stone stops short of the hog line — taken off. Weight, weight, weight.`;
    } else if (note.type === 'freeGuard') {
      line = 'Free-guard zone! That guard was protected — it goes back, and the offending stone comes off.';
    }
  }
  if (!line) {
    // What did the shot actually do? Opponent stones that were in play
    // before the delivery and are gone now were taken out.
    const removed = match.stones.filter((s) => s.team !== thrownStone.team
      && stonesBeforeShot.has(s.id) && !s.inPlay).length;
    const restDist = thrownStone.inPlay ? distanceToTee(thrownStone) : Infinity;
    if (removed >= 2) {
      line = `A double take-out! ${teamName} clears ${removed} stones in one shot — the dock erupts.`;
      showBanner('DOUBLE TAKE-OUT!');
    } else if (removed === 1 && thrownStone.inPlay && inHouse(thrownStone)) {
      line = `Clean take-out, and ${teamName} rolls in to count. Textbook.`;
    } else if (removed === 1) {
      line = `${teamName} removes the stone. The house is open again.`;
    } else if (restDist < 0.32) {
      line = `Right on the button! ${teamName} could not have placed it better.`;
      showBanner('ON THE BUTTON!');
    } else if (!thrownStone.inPlay) {
      line = `${teamName} stone sails through and out the back. Too much weight.`;
    } else if (count.team === thrownStone.team && count.points > 0) {
      line = `${teamName} is counting ${count.points}. ${count.points >= 3 ? 'A house full of trouble for the other skip!' : 'Pressure on.'}`;
    } else if (count.team) {
      line = `${TEAMS[count.team].name} still counting ${count.points}. The end is taking shape.`;
    } else {
      line = 'Nothing in the house yet. The guards will decide this end.';
    }
  }
  setCommentary(line);
  thrownStone.delivered = false;
  const done = match.thrown.ember + match.thrown.tide >= 16;
  thrownStone = null;
  aiPlan = null;
  if (done) {
    phase = 'pause';
    phaseTimer = 1.1;
    pendingEndSummary = true;
  } else {
    phase = 'pause';
    phaseTimer = 0.75;
    pendingEndSummary = false;
  }
  refreshHud();
}

let pendingEndSummary = false;

function showEndSummary() {
  const result = finishEnd(match);
  phase = 'summary';
  const emberWon = result.scoredTeam === 'ember';
  if (result.blank) {
    els.overlayTitle.textContent = `End ${match.end} — blanked`;
    setCommentary('A blank end. The hammer stays where it is.');
  } else {
    els.overlayTitle.textContent =
      `${TEAMS[result.scoredTeam].name} scores ${result.points}`;
    setCommentary(emberWon
      ? `Ember takes ${result.points}! The harbour crowd approves.`
      : `Tide takes ${result.points}. Marlow nods, barely.`);
    showBanner(`${TEAMS[result.scoredTeam].name} +${result.points}`);
  }
  audio.chime(emberWon);
  els.overlayBody.innerHTML = endSummaryHtml(result);
  if (result.matchOver) {
    const youWon = match.winner === 'ember';
    els.overlayTitle.textContent = youWon ? '🏆 Ember wins the match!' : 'Tide wins the match';
    els.overlayBody.innerHTML =
      `<p>${youWon
        ? 'The harbour bell rings for Ember. Marlow shakes your hand — “Fine curling. Same time tomorrow?”'
        : 'Marlow takes it this time. “The ice owes you one,” she says, coiling the rope.'}</p>`
      + els.overlayBody.innerHTML;
    els.overlayClose.textContent = 'PLAY AGAIN';
    overlayAction = () => startMatch(match.totalEnds);
  } else if (result.extraEnd) {
    els.overlayBody.innerHTML += '<p><b>Scores level!</b> One extra end settles the match.</p>';
    els.overlayClose.textContent = 'EXTRA END →';
    overlayAction = () => { startNextEnd(match, true); hideOverlay(); beginTurn(); };
  } else {
    els.overlayClose.textContent = `END ${match.end + 1} →`;
    overlayAction = () => { startNextEnd(match); hideOverlay(); beginTurn(); };
  }
  els.overlay.classList.remove('hidden');
  refreshHud();
}

function endSummaryHtml(result) {
  const rows = ['ember', 'tide'].map((team) => {
    const cells = match.endScores.map((s) => `<td>${s[team]}</td>`).join('');
    return `<tr><td><b class="${team}">${TEAMS[team].name}</b></td>${cells}<td><b>${match.totals[team]}</b></td></tr>`;
  }).join('');
  const heads = match.endScores.map((_, i) => `<th>${i + 1}</th>`).join('');
  const hammerNote = result.blank
    ? 'Blank end — hammer retained.'
    : `Hammer passes to ${TEAMS[match.hammer].name}.`;
  return `<table><tr><th></th>${heads}<th>TOTAL</th></tr>${rows}</table>
    <p>${hammerNote}</p>`;
}

// ---------- help ----------
function showHelp() {
  if (phase === 'scene') return;
  els.overlayTitle.textContent = 'How to play';
  els.overlayBody.innerHTML = `
    <p>You skip <b class="ember">EMBER</b> against Skip Marlow's <b class="tide">TIDE</b>.
    Eight stones each per end; whoever holds the <b>hammer</b> throws last.</p>
    <p><b>Aim</b> with the mouse — the dotted line shows where the stone will curl.
    <b>Q / E</b> choose the turn (curl left or right).
    <b>Hold</b> mouse or SPACE to charge weight, <b>release</b> to deliver:
    soft for a guard, draw weight for the house, heavy for a take-out.</p>
    <p>While your stone slides, <b>hold again to sweep</b>: brooms warm the ice,
    so the stone runs farther and curls less. Sweep a draw home, or lay off
    and let it bend behind a guard.</p>
    <p>Only stones in the house score — closest stone wins the end, one point
    per stone nearer than the opponent's best. Blank an end to keep the hammer.
    Early guards are protected (free-guard zone); a stone short of the hog
    line or through the back comes off.</p>`;
  els.overlayClose.textContent = 'BACK TO THE ICE';
  overlayAction = () => hideOverlay();
  els.overlay.classList.remove('hidden');
}

function hideOverlay() {
  els.overlay.classList.add('hidden');
}

function toggleSound() {
  const on = audio.toggle();
  els.soundBtn.textContent = on ? 'SOUND ON' : 'SOUND OFF';
  els.soundBtn.classList.toggle('active', on);
}

// ---------- HUD ----------
function refreshHud() {
  els.endLabel.textContent = match.extraEnd
    ? `EXTRA END`
    : `END ${Math.min(match.end, match.totalEnds)} / ${match.totalEnds}`;
  els.hammerTeam.textContent = TEAMS[match.hammer].name;
  els.hammerTeam.style.color = TEAMS[match.hammer].light;
  els.stonePips.innerHTML = ['ember', 'tide'].map((team) => {
    const left = stonesLeft(match, team);
    const pips = Array.from({ length: 8 }, (_, i) =>
      `<span class="pip ${team}${i < left ? '' : ' spent'}"></span>`).join('');
    return `<span class="pipRow"><span class="pipName">${TEAMS[team].name}</span>${pips}</span>`;
  }).join('');
  const heads = Array.from({ length: match.totalEnds }, (_, i) => `<th>${i + 1}</th>`).join('');
  const rows = ['ember', 'tide'].map((team) => {
    const cells = Array.from({ length: match.totalEnds }, (_, i) => {
      const s = match.endScores[i];
      return `<td>${s ? s[team] : '·'}</td>`;
    }).join('');
    const hammer = match.hammer === team ? ' <span class="hammerDot">●</span>' : '';
    return `<tr><td class="teamName" style="color:${TEAMS[team].light}">${TEAMS[team].name}${hammer}</td>${cells}<td class="total">${match.totals[team]}</td></tr>`;
  }).join('');
  els.scoreboard.innerHTML = `<tr><th></th>${heads}<th>TOT</th></tr>${rows}`;
}

function countingIds() {
  const count = countScore(match.stones);
  const ids = new Set();
  if (!count.team) return ids;
  const oppBest = match.stones
    .filter((s) => inHouse(s) && s.team !== count.team)
    .reduce((m, s) => Math.min(m, distanceToTee(s)), Infinity);
  for (const s of match.stones) {
    if (s.team === count.team && inHouse(s) && distanceToTee(s) < oppBest) ids.add(s.id);
  }
  return ids;
}

function updateGaugeAndIntent() {
  const frac = phase === 'aim' || input.charging ? input.gaugeFraction() : sceneGauge;
  els.weightFill.style.width = `${frac * 100}%`;
  els.weightNeedle.style.left = `calc(${frac * 100}% - 2px)`;
  els.turnLeftBtn.classList.toggle('active', input.turn === -1);
  els.turnRightBtn.classList.toggle('active', input.turn === 1);
  const sweepingNow = phase === 'sliding' && thrownStone?.team === 'ember' && input.sweepHeld;
  els.sweepBtn.classList.toggle('sweeping', !!sweepingNow);
  if (phase === 'aim') {
    els.intentLabel.textContent = input.charging
      ? `SHOT · ${input.intentLabel(match.stones).toUpperCase()} — RELEASE TO DELIVER`
      : `SHOT · ${input.intentLabel(match.stones).toUpperCase()} — HOLD TO CHARGE`;
    els.weightHint.textContent = 'Mouse aims · Q/E turn · hold mouse / SPACE to charge, release to deliver';
  } else if (phase === 'sliding' && thrownStone?.team === 'ember') {
    els.intentLabel.textContent = sweepingNow ? 'SWEEPING! — stone runs farther, curls less' : 'HOLD TO SWEEP YOUR STONE';
    els.weightHint.textContent = 'Sweeping extends the slide and straightens the curl';
  } else if (phase === 'sliding') {
    els.intentLabel.textContent = `TIDE · ${(aiPlan?.label || 'DELIVERY').toUpperCase()}`;
    els.weightHint.textContent = 'Watch the line — your reply comes next';
  } else if (phase === 'aiWait') {
    els.intentLabel.textContent = 'TIDE TO PLAY';
    els.weightHint.textContent = 'Skip Marlow is weighing guard, draw and take-out';
  } else if (sceneIntent) {
    els.intentLabel.textContent = sceneIntent;
  }
}

let sceneGauge = 0;
let sceneIntent = null;

// ---------- particles ----------
function spawnSpray(x, y, n, spread = 0.5) {
  for (let i = 0; i < n; i++) {
    particles.push({
      x: x + (Math.random() - 0.5) * 0.3,
      y: y + (Math.random() - 0.5) * 0.3,
      vx: (Math.random() - 0.5) * spread,
      vy: (Math.random() - 0.5) * spread,
      life: 0.5 + Math.random() * 0.5,
    });
  }
}

function updateParticles(dt) {
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.life -= dt * 1.4;
  }
  particles = particles.filter((p) => p.life > 0);
}

// ---------- main loop ----------
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  clock += dt;
  input.update(dt);
  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) banner = null;
  }

  if (phase === 'aiWait') {
    phaseTimer -= dt;
    if (phaseTimer <= 0) {
      const shot = chooseAiShot(match, 'tide');
      setCommentary(shot.commentary);
      deliver('tide', shot.angle, shot.weight, shot.turn, shot);
    }
  } else if (phase === 'pause') {
    phaseTimer -= dt;
    if (phaseTimer <= 0) {
      if (pendingEndSummary) showEndSummary();
      else beginTurn();
    }
  } else if (phase === 'sliding' && thrownStone) {
    const sweeping = thrownStone.team === 'ember'
      ? input.sweepHeld
      : !!(aiPlan?.sweep && stoneSpeed(thrownStone) > 0.7);
    const events = [];
    let moving = true;
    const steps = Math.max(1, Math.round(dt / (1 / 240)));
    for (let i = 0; i < steps && moving; i++) {
      moving = stepPhysics(match.stones, dt / steps, sweeping ? thrownStone.id : null, events);
    }
    if (sweeping && thrownStone.moving) {
      const last = thrownStone.trail[thrownStone.trail.length - 1];
      if (!last || Math.hypot(thrownStone.x - last.x, thrownStone.y - last.y) > 0.07) {
        thrownStone.trail.push({ x: thrownStone.x, y: thrownStone.y });
        if (thrownStone.trail.length > 110) thrownStone.trail.shift();
      }
      spawnSpray(thrownStone.x + 0.25, thrownStone.y, 2, 0.7);
    }
    for (const e of events) {
      if (e.type === 'hit') {
        audio.click(e.force);
        spawnSpray(e.x, e.y, 10, 1.1);
      }
    }
    audio.update(stoneSpeed(thrownStone), sweeping);
    if (!moving) {
      audio.stopLoops();
      finishShot();
    }
  }

  updateParticles(dt);
  updateGaugeAndIntent();

  const predicted = phase === 'aim'
    ? simulateShot(match.stones, 'ember', input.aimAngle,
        input.charging ? input.weight : 1.0, input.turn)
    : (scenePredicted || null);
  const sweepingStone = phase === 'sliding' && thrownStone
    && (thrownStone.team === 'ember' ? input.sweepHeld : aiPlan?.sweep)
    ? thrownStone
    : sceneSweepingStone;
  renderer.draw({
    stones: match.stones,
    countingIds: countingIds(),
    predicted,
    sweepingStone: sweepingStone && sweepingStone.inPlay ? sweepingStone : null,
    deliverer: phase === 'aim' ? 'ember' : (sceneDeliverer || null),
    skipAtHouse: phase === 'aim' || phase === 'sliding' ? otherTeam(match.hammer) : (sceneSkip || null),
    particles,
    banner,
    time: clock,
  });
  requestAnimationFrame(frame);
}

let scenePredicted = null;
let sceneSweepingStone = null;
let sceneDeliverer = null;
let sceneSkip = null;

// ---------- controls ----------
els.turnLeftBtn.addEventListener('click', () => { input.turn = -1; });
els.turnRightBtn.addEventListener('click', () => { input.turn = 1; });
els.sweepBtn.addEventListener('mousedown', () => { input.sweepHeld = true; });
window.addEventListener('mouseup', () => { input.sweepHeld = false; });
els.helpBtn.addEventListener('click', showHelp);
els.soundBtn.addEventListener('click', toggleSound);
els.endsBtn.addEventListener('click', () => {
  const ends = match.totalEnds === 4 ? 8 : 4;
  els.endsBtn.textContent = `${ends} ENDS`;
  startMatch(ends);
});
els.newBtn.addEventListener('click', () => startMatch(match.totalEnds));
els.overlayClose.addEventListener('click', () => {
  if (overlayAction) overlayAction();
  else hideOverlay();
});

function fitStage() {
  const stage = document.getElementById('stage');
  const k = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  stage.style.transform = `scale(${k})`;
}
window.addEventListener('resize', fitStage);
fitStage();

// ---------- demo scenes (seeded, staged through game code) ----------
function place(team, x, y, angle = 0.6) {
  const s = createStone(team, x, y);
  s.angle = angle;
  match.stones.push(s);
  return s;
}

function prefillTrail(stone, fromX, fromY) {
  stone.trail = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    stone.trail.push({
      x: fromX + (stone.x - fromX) * t,
      y: fromY + (stone.y - fromY) * t + Math.sin(t * Math.PI) * 0.16,
    });
  }
}

function setupScene(name) {
  sceneName = name;
  phase = 'scene';
  if (name === 'cover') {
    match = createMatch(4);
    match.end = 3;
    match.endScores = [{ ember: 1, tide: 0 }, { ember: 2, tide: 2 }];
    match.totals = { ember: 3, tide: 2 };
    match.hammer = 'ember';
    match.thrown = { ember: 5, tide: 6 };
    place('tide', 10.55, 0.18, 0.4);          // centre guard
    place('ember', 9.75, -0.85, 1.2);        // corner guard
    place('ember', 12.18, -0.30, 0.9);       // shot stone, near button
    place('tide', 12.58, -0.66, 2.1);
    place('ember', 12.88, 0.44, 0.2);
    place('tide', 13.18, -0.08, 1.5);
    place('ember', 11.92, 0.78, 2.8);
    place('tide', 11.72, -1.02, 0.7);
    place('tide', 13.55, 0.95, 1.9);
    const sliding = place('ember', 8.55, 0.62, 0.5);
    sliding.vx = 3.3; sliding.vy = -0.22; sliding.turn = 1; sliding.moving = true;
    prefillTrail(sliding, 5.4, 1.15);
    sceneSweepingStone = sliding;
    sceneSkip = 'tide';
    sceneDeliverer = 'ember';
    sceneGauge = 0.42;
    sceneIntent = 'EMBER DRAW — SWEEPING HARD!';
    setCommentary('Ember sweeping hard — the draw is curling in behind the guard toward the button!');
  } else if (name === 'aim') {
    match = createMatch(4);
    match.end = 1;
    match.hammer = 'ember';
    match.thrown = { ember: 2, tide: 3 };
    place('tide', 10.7, -0.12, 0.4);
    place('tide', 12.42, 0.34, 1.8);
    place('ember', 12.95, -0.55, 0.9);
    place('ember', 9.9, 0.95, 2.4);
    input.aimAngle = -0.07;
    input.turn = 1;
    input.weight = 1.0;
    scenePredicted = simulateShot(match.stones, 'ember', input.aimAngle, 1.0, 1);
    sceneDeliverer = 'ember';
    sceneSkip = 'tide';
    sceneGauge = (1.0 - 0.55) / 1.45;
    sceneIntent = 'SHOT · DRAW — RELEASE TO DELIVER';
    setCommentary('Your stone: draw around the guard, curling onto the button. Hold to charge weight.');
  } else if (name === 'sweep') {
    match = createMatch(4);
    match.end = 2;
    match.endScores = [{ ember: 1, tide: 0 }];
    match.totals = { ember: 1, tide: 0 };
    match.hammer = 'tide';
    match.thrown = { ember: 6, tide: 6 };
    place('ember', 10.45, -0.35, 0.3);
    place('tide', 12.35, 0.28, 2.0);
    place('ember', 12.8, -0.5, 1.1);
    place('tide', 13.25, 0.75, 0.6);
    place('tide', 11.85, -1.05, 2.6);
    const sliding = place('ember', 10.95, 0.85, 0.8);
    sliding.vx = 2.1; sliding.vy = -0.3; sliding.turn = -1; sliding.moving = true;
    prefillTrail(sliding, 7.6, 1.5);
    sceneSweepingStone = sliding;
    sceneSkip = 'ember';
    sceneGauge = 0.38;
    sceneIntent = 'SWEEP! — HOLD MOUSE / SPACE';
    banner = 'SWEEP!';
    setCommentary('“Sweep! Sweep!” — the brooms are dragging this draw into the house.');
  } else if (name === 'scoreboard') {
    match = createMatch(4);
    match.end = 3;
    match.endScores = [{ ember: 1, tide: 0 }, { ember: 0, tide: 2 }, { ember: 2, tide: 0 }];
    match.totals = { ember: 3, tide: 2 };
    match.hammer = 'tide';
    match.thrown = { ember: 8, tide: 8 };
    place('ember', 12.22, -0.24, 0.9);
    place('ember', 12.72, 0.38, 0.2);
    place('tide', 13.3, -0.55, 1.6);
    place('tide', 11.8, 0.95, 2.2);
    place('ember', 10.6, 0.1, 0.5);
    sceneGauge = 0;
    sceneIntent = 'END 3 COMPLETE';
    els.overlayTitle.textContent = 'EMBER scores 2';
    els.overlayBody.innerHTML = endSummaryHtml({ blank: false });
    els.overlayClose.textContent = 'END 4 →';
    els.overlay.classList.remove('hidden');
    setCommentary('Ember takes two in the third! Hammer passes to Tide for the final end.');
  }
  refreshHud();
  updateGaugeAndIntent();
}

// ---------- boot ----------
const sceneParam = new URLSearchParams(location.search).get('scene');
if (sceneParam && ['cover', 'aim', 'sweep', 'scoreboard'].includes(sceneParam)) {
  setupScene(sceneParam);
} else {
  startMatch(4);
}
requestAnimationFrame(frame);

// Small handle for headless play-testing; harmless in the browser.
window.GraniteGale = {
  get match() { return match; },
  get phase() { return phase; },
  deliver,
  startMatch,
  SHEET,
};
