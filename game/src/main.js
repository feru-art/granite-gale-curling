// main.js — Granite & Gale match orchestration: turn flow between you
// (Ember) and Skip Marlow (Tide) at three AI levels, the skip's shot
// planner, house-camera direction, score-bug HUD with live lying count,
// commentary wire, end summaries, and seeded demo scenes
// (?scene=cover|aim|sweep|scoreboard) staged through the same game code.
import {
  SHEET, createStone, releaseStone, stepPhysics, simulateShot,
  stoneSpeed, inHouse, distanceToTee,
} from './stone-physics.js';
import {
  TEAMS, createMatch, nextThrower, stonesLeft, snapshotGuards,
  ruleOnShot, countScore, liveCount, finishEnd, startNextEnd, otherTeam,
} from './match-state.js';
import { chooseAiShot, AI_LEVELS, AI_LEVEL_ORDER } from './ai-skip.js';
import { planShot, recommendPlan } from './shot-planner.js';
import { DeliveryInput } from './delivery-input.js';
import { createSheetRenderer } from './render-sheet.js';
import { RinkAudio } from './rink-audio.js';

const canvas = document.getElementById('sheet');
const renderer = createSheetRenderer(canvas);
const audio = new RinkAudio();

const els = {
  endLabel: document.getElementById('endLabel'),
  hammerTeam: document.getElementById('hammerTeam'),
  bugScore: document.getElementById('bugScore'),
  lyingPill: document.getElementById('lyingPill'),
  stonePips: document.getElementById('stonePips'),
  scoreboard: document.getElementById('scoreboard'),
  commentary: document.getElementById('commentary'),
  intentLabel: document.getElementById('intentLabel'),
  weightFill: document.getElementById('weightFill'),
  weightNeedle: document.getElementById('weightNeedle'),
  weightTarget: document.getElementById('weightTarget'),
  weightHint: document.getElementById('weightHint'),
  shotPlanner: document.getElementById('shotPlanner'),
  plannerWhy: document.getElementById('plannerWhy'),
  plannerBtns: [...document.querySelectorAll('#plannerBtns button')],
  turnLeftBtn: document.getElementById('turnLeftBtn'),
  turnRightBtn: document.getElementById('turnRightBtn'),
  sweepBtn: document.getElementById('sweepBtn'),
  cameraBtn: document.getElementById('cameraBtn'),
  levelBtn: document.getElementById('levelBtn'),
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
let aiLevel = 'pro';         // club | pro | marlow (see ai-skip.js)
let cameraMode = 'follow';   // follow | house | full
let recommended = null;      // planner's recommended shot for this turn
let chosenPlanKey = null;
let lastShotRecap = null;    // one-line recap of the stone just played
let sceneCamera = null;      // staged camera for demo scenes
let sceneSnap = false;
let sceneGhost = null;       // unswept-line ghost for the sweep scene
let overlayAction = null;    // what the overlay button does next
let lastTime = performance.now();
let clock = 0;

const input = new DeliveryInput(canvas, renderer.toSheet, {
  canAim: () => phase === 'aim',
  canSweep: () => phase === 'sliding' && thrownStone?.team === 'ember',
  onDeliver: (angle, weight, turn) => deliver('ember', angle, weight, turn),
  onHelp: () => showHelp(),
  onSound: () => toggleSound(),
  onPlan: (key) => { if (phase === 'aim') applyChosenPlan(key); },
  onCamera: () => cycleCamera(),
  onLevel: () => cycleLevel(),
});

function setCommentary(text) {
  els.commentary.textContent = text;
}

function showBanner(text, seconds = 1.6) {
  banner = text;
  bannerTimer = seconds;
}

// ---------- shot planner, camera, AI level ----------
function refreshPlanner() {
  if (phase !== 'aim' && !(phase === 'scene' && sceneName === 'aim')) {
    els.shotPlanner.classList.add('hidden');
    return;
  }
  recommended = recommendPlan(match, 'ember');
  els.shotPlanner.classList.remove('hidden');
  for (const btn of els.plannerBtns) {
    btn.classList.toggle('recommended', btn.dataset.plan === recommended.key);
    btn.classList.toggle('chosen', btn.dataset.plan === chosenPlanKey);
  }
  els.plannerWhy.textContent = chosenPlanKey && chosenPlanKey !== recommended.key
    ? planShot(match, chosenPlanKey, 'ember').why
    : recommended.reason;
}

function applyChosenPlan(key) {
  const plan = key === recommended?.key ? recommended : planShot(match, key, 'ember');
  chosenPlanKey = key;
  input.applyPlan(plan);
  setCommentary(`Skip's call: ${plan.label.toLowerCase()} — ${plan.why} `
    + 'Hold to charge to the gold marker, release to deliver.');
  refreshPlanner();
}

function cycleCamera() {
  cameraMode = cameraMode === 'follow' ? 'house'
    : cameraMode === 'house' ? 'full' : 'follow';
  els.cameraBtn.textContent = `CAM · ${cameraMode.toUpperCase()}`;
}

function cycleLevel() {
  const i = AI_LEVEL_ORDER.indexOf(aiLevel);
  aiLevel = AI_LEVEL_ORDER[(i + 1) % AI_LEVEL_ORDER.length];
  els.levelBtn.textContent = `AI · ${AI_LEVELS[aiLevel].label}`;
  setCommentary(aiLevel === 'marlow'
    ? 'Full Marlow now — she searches every line and barely misses.'
    : aiLevel === 'club'
      ? 'Club Marlow — still learning the harbour ice.'
      : 'Pro Marlow — the harbour regular. A fair fight.');
}

// Where the camera looks this frame. Follow mode aims from the full
// sheet, then zooms to the house as the stone crosses the hog line.
function currentCamera() {
  if (sceneCamera) return sceneCamera;
  if (cameraMode === 'full') return renderer.fullCamera;
  if (cameraMode === 'house') return renderer.houseCamera;
  if (phase === 'sliding' && thrownStone) {
    const t = Math.min(1, Math.max(0, (thrownStone.x - 4.5) / 5));
    return {
      cx: renderer.fullCamera.cx + (renderer.houseCamera.cx - renderer.fullCamera.cx) * t,
      zoom: 1 + (renderer.houseCamera.zoom - 1) * t,
    };
  }
  if (phase === 'pause' || phase === 'summary') return renderer.houseCamera;
  return renderer.fullCamera;
}

// ---------- match flow ----------
function startMatch(totalEnds) {
  match = createMatch(totalEnds);
  thrownStone = null;
  particles = [];
  sceneCamera = null;
  sceneGhost = null;
  lastShotRecap = null;
  input.clearPlan();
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
    chosenPlanKey = null;
    input.clearPlan();
    const left = stonesLeft(match, 'ember');
    setCommentary(left === 1 && match.hammer === 'ember'
      ? 'Last stone of the end — the hammer is yours. Make it count.'
      : `Your stone. ${left} Ember ${left === 1 ? 'stone' : 'stones'} left this end.`);
  }
  refreshHud();
  refreshPlanner();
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
  els.shotPlanner.classList.add('hidden');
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
  const live = liveCount(match.stones);
  lastShotRecap = `LAST STONE · ${teamName} — `
    + (live.team
      ? `${TEAMS[live.team].name} LYING ${live.points}`
      : 'HOUSE EMPTY');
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
  const live = liveCount(match.stones);
  const countingNote = live.team
    ? `Counting stones are numbered in gold in the house — `
      + `${TEAMS[live.team].name} closest, ${live.points} counting.`
    : 'No stone finished in the house.';
  return `<table><tr><th></th>${heads}<th>TOTAL</th></tr>${rows}</table>
    <p>${countingNote}</p>
    <p><b>⚒ ${hammerNote}</b> `
    + `Match score: EMBER ${match.totals.ember} — ${match.totals.tide} TIDE.</p>`;
}

// ---------- help ----------
function showHelp() {
  if (phase === 'scene') return;
  els.overlayTitle.textContent = 'How to play';
  els.overlayBody.innerHTML = `
    <p>You skip <b class="ember">EMBER</b> against Skip Marlow's <b class="tide">TIDE</b>.
    Eight stones each per end; whoever holds the <b>hammer</b> throws last.</p>
    <p><b>1 · Aim</b> with the mouse — the amber arc bends with the curl and
    the ghost stone shows where that weight rests. <b>Q / E</b> choose the turn.
    <b>2 · Pick a plan</b> if you like: <b>1</b> Guard, <b>2</b> Draw,
    <b>3</b> Take-out — the skip's recommended call is lit, and its weight
    becomes the gold marker on the gauge. <b>3 · Hold</b> mouse or SPACE to
    charge weight, <b>release</b> to deliver. <b>4 · Hold again to sweep</b>
    while it slides: brooms warm the ice, so the stone runs farther and
    curls less. Sweep a draw home, or lay off and let it bend behind a guard.</p>
    <p>The camera follows your stone into the house (<b>C</b> cycles
    follow / house / full sheet, with a full-sheet minimap while zoomed).
    <b>L</b> sets Skip Marlow's level: Club, Pro, or full Marlow.</p>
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
  els.bugScore.textContent = `${match.totals.ember} — ${match.totals.tide}`;
  const live = liveCount(match.stones);
  els.lyingPill.textContent = live.team
    ? `${TEAMS[live.team].name} LYING ${live.points}`
    : 'HOUSE EMPTY';
  els.lyingPill.className = live.team || '';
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

// Counting stones in order (closest first) for the gold number badges.
function countingOrder() {
  return liveCount(match.stones).countingIds;
}

function updateGaugeAndIntent() {
  const frac = phase === 'aim' || input.charging ? input.gaugeFraction() : sceneGauge;
  els.weightFill.style.width = `${frac * 100}%`;
  els.weightNeedle.style.left = `calc(${frac * 100}% - 2px)`;
  els.turnLeftBtn.classList.toggle('active', input.turn === -1);
  els.turnRightBtn.classList.toggle('active', input.turn === 1);
  const sweepingNow = phase === 'sliding' && thrownStone?.team === 'ember' && input.sweepHeld;
  els.sweepBtn.classList.toggle('sweeping', !!sweepingNow);
  const targetFrac = input.targetFraction();
  els.weightTarget.classList.toggle('hidden',
    targetFrac === null || (phase !== 'aim' && phase !== 'scene'));
  if (targetFrac !== null) els.weightTarget.style.left = `${targetFrac * 100}%`;
  if (phase === 'aim') {
    const shotName = (input.planLabel || input.intentLabel(match.stones)).toUpperCase();
    els.intentLabel.textContent = input.charging
      ? `SHOT · ${shotName} — RELEASE AT THE GOLD MARKER`
      : `SHOT · ${shotName} — HOLD TO CHARGE`;
    els.weightHint.textContent = '1 AIM · 2 Q/E curl · 3 HOLD weight, release · 4 HOLD to sweep';
  } else if (phase === 'sliding' && thrownStone?.team === 'ember') {
    els.intentLabel.textContent = sweepingNow ? 'SWEEPING! — farther + straighter' : 'HOLD TO SWEEP YOUR STONE';
    els.weightHint.textContent = 'Sweeping extends the slide and straightens the curl';
  } else if (phase === 'sliding') {
    els.intentLabel.textContent = `TIDE (${AI_LEVELS[aiLevel].label}) · ${(aiPlan?.label || 'DELIVERY').toUpperCase()}`;
    els.weightHint.textContent = 'Watch the line — your reply comes next';
  } else if (phase === 'aiWait') {
    els.intentLabel.textContent = `TIDE TO PLAY · AI ${AI_LEVELS[aiLevel].label}`;
    els.weightHint.textContent = 'Skip Marlow is weighing guard, draw and take-out';
  } else if (phase === 'pause' && lastShotRecap) {
    els.intentLabel.textContent = lastShotRecap;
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
      const shot = chooseAiShot(match, 'tide', Math.random, aiLevel);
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
    countingOrder: countingOrder(),
    predicted,
    predictedTurn: phase === 'aim' ? input.turn : (scenePredictedTurn || null),
    sweepingStone: sweepingStone && sweepingStone.inPlay ? sweepingStone : null,
    sweepGhost: sceneGhost,
    camera: currentCamera(),
    cameraSnap: sceneSnap,
    deliverer: phase === 'aim' ? 'ember' : (sceneDeliverer || null),
    skipAtHouse: phase === 'aim' || phase === 'sliding' ? otherTeam(match.hammer) : (sceneSkip || null),
    particles,
    banner,
    time: clock,
  });
  sceneSnap = false;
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
els.cameraBtn.addEventListener('click', cycleCamera);
els.levelBtn.addEventListener('click', cycleLevel);
for (const btn of els.plannerBtns) {
  btn.addEventListener('click', () => {
    if (phase === 'aim' || phase === 'scene') applyChosenPlan(btn.dataset.plan);
  });
}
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

// Stage a stone mid-slide from a real simulated delivery: its trail is
// the swept path the physics actually took, and the ghost is the same
// release unswept — so the screenshots show sweeping's true effect.
function stageSliding(team, angle, weight, turn, atX) {
  const swept = simulateShot(match.stones, team, angle, weight, turn, true);
  const unswept = simulateShot(match.stones, team, angle, weight, turn, false);
  const idx = Math.max(1, swept.path.findIndex((p) => p.x >= atX));
  const point = swept.path[idx];
  const prev = swept.path[idx - 1];
  const stone = place(team, point.x, point.y, 0.5);
  const dir = Math.atan2(point.y - prev.y, point.x - prev.x);
  stone.vx = Math.cos(dir) * 2.3;
  stone.vy = Math.sin(dir) * 2.3;
  stone.turn = turn;
  stone.moving = true;
  stone.trail = swept.path.slice(0, idx + 1);
  return { stone, ghostPath: unswept.path };
}

let scenePredictedTurn = null;

function setupScene(name) {
  sceneName = name;
  phase = 'scene';
  sceneSnap = true;
  if (name === 'cover') {
    match = createMatch(4);
    match.end = 3;
    match.endScores = [{ ember: 1, tide: 0 }, { ember: 2, tide: 2 }];
    match.totals = { ember: 3, tide: 2 };
    match.hammer = 'ember';
    match.thrown = { ember: 5, tide: 6 };
    place('tide', 10.55, 0.15, 0.4);          // centre guard
    place('ember', 9.8, -0.82, 1.2);         // corner guard
    place('ember', 12.15, -0.28, 0.9);       // shot stone, counting 1
    place('ember', 12.78, 0.44, 0.2);        // counting 2
    place('tide', 13.18, -0.5, 1.5);
    place('tide', 11.78, 0.98, 0.7);
    place('ember', 11.95, -1.08, 2.8);
    const { stone } = stageSliding('ember', -0.052, 0.97, 1, 10.45);
    sceneSweepingStone = stone;
    sceneSkip = 'tide';
    sceneCamera = renderer.houseCamera;
    sceneGauge = 0.42;
    sceneIntent = 'EMBER DRAW — SWEEPING HARD!';
    setCommentary('Ember sweeping hard — the draw is curling in behind the guard toward the button!');
  } else if (name === 'aim') {
    match = createMatch(4);
    match.end = 4;
    match.endScores = [{ ember: 1, tide: 0 }, { ember: 0, tide: 2 }, { ember: 2, tide: 0 }];
    match.totals = { ember: 3, tide: 2 };
    match.hammer = 'ember';
    match.thrown = { ember: 7, tide: 8 };   // your hammer stone, last of the end
    place('tide', 10.65, -0.12, 0.4);        // guard on the centre line
    place('tide', 12.42, 0.3, 1.8);          // Tide lying one
    place('ember', 12.92, -0.58, 0.9);
    place('ember', 9.9, 0.95, 2.4);
    place('tide', 11.85, -1.0, 2.2);
    recommended = recommendPlan(match, 'ember');
    chosenPlanKey = recommended.key;
    input.applyPlan(recommended);
    scenePredicted = simulateShot(match.stones, 'ember',
      recommended.angle, recommended.weight, recommended.turn);
    scenePredictedTurn = recommended.turn;
    sceneDeliverer = 'ember';
    sceneSkip = 'tide';
    sceneCamera = renderer.fullCamera;
    sceneGauge = input.gaugeFraction();
    sceneIntent = 'LAST STONE · DRAW TO WIN THE END';
    setCommentary('Hammer stone: draw around the guard, curling onto the button to take the end.');
  } else if (name === 'sweep') {
    match = createMatch(4);
    match.end = 2;
    match.endScores = [{ ember: 1, tide: 0 }];
    match.totals = { ember: 1, tide: 0 };
    match.hammer = 'tide';
    match.thrown = { ember: 6, tide: 6 };
    place('ember', 10.45, -0.35, 0.3);
    place('tide', 12.35, 0.28, 2.0);
    place('ember', 12.82, -0.5, 1.1);
    place('tide', 13.28, 0.78, 0.6);
    place('tide', 11.85, -1.05, 2.6);
    const staged = stageSliding('ember', -0.068, 0.96, 1, 10.7);
    sceneSweepingStone = staged.stone;
    sceneGhost = staged.ghostPath;
    sceneSkip = 'ember';
    sceneCamera = { cx: 11.2, zoom: 1.5 };
    sceneGauge = 0.38;
    sceneIntent = 'SWEEP! — HOLD MOUSE / SPACE';
    setCommentary('“Sweep! Sweep!” — the brooms drag this draw past the unswept line, into the house.');
  } else if (name === 'scoreboard') {
    match = createMatch(4);
    match.end = 3;
    match.endScores = [{ ember: 1, tide: 0 }, { ember: 0, tide: 2 }, { ember: 2, tide: 0 }];
    match.totals = { ember: 3, tide: 2 };
    match.hammer = 'tide';
    match.thrown = { ember: 8, tide: 8 };
    place('ember', 12.22, -0.24, 0.9);
    place('ember', 12.74, 0.4, 0.2);
    place('tide', 13.3, -0.55, 1.6);
    place('tide', 11.8, 0.95, 2.2);
    place('ember', 10.6, 0.1, 0.5);
    sceneCamera = renderer.houseCamera;
    sceneGauge = 0;
    sceneIntent = 'END 3 COMPLETE';
    els.overlayTitle.textContent = 'EMBER scores 2';
    els.overlayBody.innerHTML = endSummaryHtml({ blank: false });
    els.overlayClose.textContent = 'END 4 →';
    els.overlay.classList.remove('hidden');
    setCommentary('Ember takes two in the third! Hammer passes to Tide for the final end.');
  }
  refreshHud();
  refreshPlanner();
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
