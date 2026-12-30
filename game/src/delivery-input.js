// delivery-input.js — how a delivery is played: mouse aim, Q/E turn,
// 1/2/3 shot plans from the skip's planner, hold-to-charge weight
// (ping-ponging through guard / draw / take-out) against a target
// marker, release to deliver, then hold again to sweep your stone.
import { SHEET } from './stone-physics.js';
import { classifyShot } from './ai-skip.js';

export const MIN_WEIGHT = 0.55;
export const MAX_WEIGHT = 2.0;
const CHARGE_SECONDS = 1.55; // one sweep of the needle, soft to heavy

export class DeliveryInput {
  constructor(canvas, toSheetCoords, hooks) {
    this.canvas = canvas;
    this.toSheetCoords = toSheetCoords;
    this.hooks = hooks; // { onDeliver(angle, weight, turn), canAim(), canSweep() }
    this.aimAngle = 0;          // radians from the centre line
    this.turn = 1;              // +1 curls right, -1 curls left
    this.charging = false;
    this.chargeT = 0;           // seconds held, ping-pongs
    this.weight = 1.0;          // current charge, multiple of draw weight
    this.sweepHeld = false;
    this.mouseDown = false;
    this.targetWeight = null;   // planner's called weight, marked on gauge
    this.planLabel = null;      // 'GUARD' | 'DRAW' | 'TAKE-OUT' | null
    this.bindEvents();
  }

  bindEvents() {
    const c = this.canvas;
    c.addEventListener('mousemove', (e) => this.aimAt(e));
    c.addEventListener('mousedown', (e) => { e.preventDefault(); this.press(); });
    window.addEventListener('mouseup', () => this.release());
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keyUp(e));
  }

  aimAt(event) {
    if (!this.hooks.canAim()) return;
    const rect = this.canvas.getBoundingClientRect();
    const px = (event.clientX - rect.left) * (this.canvas.width / rect.width);
    const py = (event.clientY - rect.top) * (this.canvas.height / rect.height);
    const p = this.toSheetCoords(px, py);
    // Aim from the hack through the pointer; keep it on the sheet.
    const angle = Math.atan2(p.y, Math.max(1.5, p.x));
    this.aimAngle = clamp(angle, -0.17, 0.17);
  }

  press() {
    if (this.hooks.canAim() && !this.charging) {
      this.charging = true;
      this.chargeT = 0;
      this.weight = MIN_WEIGHT;
    } else if (this.hooks.canSweep()) {
      this.sweepHeld = true;
    }
    this.mouseDown = true;
  }

  release() {
    if (this.charging) {
      this.charging = false;
      this.hooks.onDeliver(this.aimAngle, this.weight, this.turn);
    }
    this.sweepHeld = false;
    this.mouseDown = false;
  }

  keyDown(e) {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'q') this.turn = -1;
    else if (k === 'e') this.turn = 1;
    else if (k === '1') this.hooks.onPlan?.('guard');
    else if (k === '2') this.hooks.onPlan?.('draw');
    else if (k === '3') this.hooks.onPlan?.('takeout');
    else if (k === 'c') this.hooks.onCamera?.();
    else if (k === 'l') this.hooks.onLevel?.();
    else if (k === ' ' || k === 'enter') { e.preventDefault(); this.press(); }
    else if (k === 'arrowleft' || k === 'a') this.aimAngle = clamp(this.aimAngle - 0.004, -0.17, 0.17);
    else if (k === 'arrowright' || k === 'd') this.aimAngle = clamp(this.aimAngle + 0.004, -0.17, 0.17);
    else if (k === 'h') this.hooks.onHelp?.();
    else if (k === 'm') this.hooks.onSound?.();
  }

  keyUp(e) {
    const k = e.key.toLowerCase();
    if (k === ' ' || k === 'enter') this.release();
  }

  // Advance the charge needle; weight ping-pongs soft<->heavy so a held
  // charge can still be timed onto draw weight on the way back down.
  update(dt) {
    if (!this.charging) return;
    this.chargeT += dt;
    const phase = (this.chargeT / CHARGE_SECONDS) % 2;
    const frac = phase < 1 ? phase : 2 - phase;
    // Ease the ends a touch so draw weight is easier to catch.
    const eased = frac * frac * (3 - 2 * frac);
    this.weight = MIN_WEIGHT + eased * (MAX_WEIGHT - MIN_WEIGHT);
  }

  // Take the skip's called shot: aim line and turn are set, and the
  // called weight becomes the target marker on the charge gauge. The
  // player can still move the mouse and override everything.
  applyPlan(plan) {
    this.aimAngle = clamp(plan.angle, -0.17, 0.17);
    this.turn = plan.turn;
    this.weight = plan.weight;
    this.targetWeight = plan.weight;
    this.planLabel = plan.label;
  }

  clearPlan() {
    this.targetWeight = null;
    this.planLabel = null;
  }

  // Fraction of the gauge to fill, for the HUD needle.
  gaugeFraction() {
    return (this.weight - MIN_WEIGHT) / (MAX_WEIGHT - MIN_WEIGHT);
  }

  // Where the planner's target marker sits on the gauge, or null.
  targetFraction() {
    if (this.targetWeight === null) return null;
    return clamp((this.targetWeight - MIN_WEIGHT) / (MAX_WEIGHT - MIN_WEIGHT), 0, 1);
  }

  // What shot does the current aim + weight look like? For the readout.
  intentLabel(stones) {
    const target = stones.find((s) => s.inPlay && s.team === 'tide' && s.x > SHEET.hogX
      && Math.abs(Math.sin(this.aimAngle) * s.x - Math.cos(this.aimAngle) * s.y) < 0.4);
    return classifyShot(this.charging ? this.weight : 1.0, target || null);
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
