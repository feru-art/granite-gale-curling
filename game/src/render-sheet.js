// render-sheet.js — drawing the harbour rink from above: dusk water and
// dock timber around a pale sheet, painted house rings, granite stones
// with coloured handles, brush trails, sweepers and the predicted line.
import { SHEET } from './stone-physics.js';
import { TEAMS } from './match-state.js';

// Deterministic speckle so the ice looks the same on every load.
function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createSheetRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const scale = W / (SHEET.viewMaxX - SHEET.viewMinX);
  const originX = -SHEET.viewMinX * scale;
  const originY = H / 2;
  const toPx = (x, y) => [originX + x * scale, originY + y * scale];
  const toSheet = (px, py) => ({ x: (px - originX) / scale, y: (py - originY) / scale });
  const R = SHEET.stoneR * scale; // stone radius in px

  const backdrop = paintBackdrop();

  function paintBackdrop() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const rng = seededRng(20261229);

    // Dusk harbour water all around.
    const water = g.createLinearGradient(0, 0, 0, H);
    water.addColorStop(0, '#0d2c47');
    water.addColorStop(0.5, '#0a2438');
    water.addColorStop(1, '#071a2a');
    g.fillStyle = water;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(140,190,225,0.13)';
    g.lineWidth = 1.6;
    for (let i = 0; i < 130; i++) {
      const x = rng() * W, y = rng() * H, len = 14 + rng() * 42;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + len / 2, y - 3 - rng() * 3, x + len, y);
      g.stroke();
    }
    // Lamp reflections shimmering on the water, top and bottom.
    for (let i = 0; i < 46; i++) {
      const x = 30 + rng() * (W - 60);
      const top = rng() < 0.5;
      const y = top ? 6 + rng() * 40 : H - 46 + rng() * 40;
      g.fillStyle = `rgba(255,190,90,${0.10 + rng() * 0.16})`;
      g.fillRect(x, y, 3 + rng() * 16, 2);
    }

    drawDock(g, rng);
    drawIce(g, rng);
    drawSheetLines(g);
    drawHouse(g);
    drawStringLights(g);
    drawHarbourProps(g, rng);
    return c;
  }

  function sheetRect() {
    const [x0, y0] = toPx(SHEET.viewMinX + 0.55, -SHEET.halfWidth);
    const [x1, y1] = toPx(SHEET.viewMaxX - 0.35, SHEET.halfWidth);
    return { x0, y0, x1, y1 };
  }

  function drawDock(g, rng) {
    const r = sheetRect();
    const pad = 26;
    // Timber dock the sheet is flooded onto.
    g.fillStyle = '#4a3421';
    roundRect(g, r.x0 - pad, r.y0 - pad, (r.x1 - r.x0) + pad * 2, (r.y1 - r.y0) + pad * 2, 18);
    g.fill();
    g.save();
    roundRect(g, r.x0 - pad, r.y0 - pad, (r.x1 - r.x0) + pad * 2, (r.y1 - r.y0) + pad * 2, 18);
    g.clip();
    for (let y = r.y0 - pad; y < r.y1 + pad; y += 22) {
      g.fillStyle = `rgba(${86 + rng() * 30},${58 + rng() * 20},${34 + rng() * 14},1)`;
      g.fillRect(r.x0 - pad, y, (r.x1 - r.x0) + pad * 2, 20);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(r.x0 - pad, y + 20, (r.x1 - r.x0) + pad * 2, 2);
    }
    g.restore();
    g.strokeStyle = '#2c1e11';
    g.lineWidth = 3;
    roundRect(g, r.x0 - pad, r.y0 - pad, (r.x1 - r.x0) + pad * 2, (r.y1 - r.y0) + pad * 2, 18);
    g.stroke();
  }

  function drawIce(g, rng) {
    const r = sheetRect();
    const ice = g.createLinearGradient(0, r.y0, 0, r.y1);
    ice.addColorStop(0, '#dceef7');
    ice.addColorStop(0.5, '#f2f9fc');
    ice.addColorStop(1, '#d3e6f2');
    g.fillStyle = ice;
    roundRect(g, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, 12);
    g.fill();
    g.save();
    roundRect(g, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, 12);
    g.clip();
    // Pebbled ice texture.
    for (let i = 0; i < 2600; i++) {
      const x = r.x0 + rng() * (r.x1 - r.x0);
      const y = r.y0 + rng() * (r.y1 - r.y0);
      g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(150,190,215,0.35)';
      g.beginPath(); g.arc(x, y, 0.8 + rng() * 1.5, 0, Math.PI * 2); g.fill();
    }
    // Faint delivery-lane sheen down the middle.
    const sheen = g.createLinearGradient(0, originY - 90, 0, originY + 90);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.20)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sheen;
    g.fillRect(r.x0, originY - 90, r.x1 - r.x0, 180);
    g.restore();
    g.strokeStyle = 'rgba(70,120,160,0.55)';
    g.lineWidth = 2;
    roundRect(g, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, 12);
    g.stroke();
  }

  function lineX(g, x, colour, width, dash = []) {
    const [px] = toPx(x, 0);
    const r = sheetRect();
    g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash);
    g.beginPath(); g.moveTo(px, r.y0 + 4); g.lineTo(px, r.y1 - 4); g.stroke();
    g.setLineDash([]);
  }

  function drawSheetLines(g) {
    const r = sheetRect();
    // Centre line the length of the sheet.
    g.strokeStyle = 'rgba(90,140,180,0.5)';
    g.lineWidth = 2; g.setLineDash([10, 8]);
    g.beginPath(); g.moveTo(r.x0 + 8, originY); g.lineTo(r.x1 - 8, originY); g.stroke();
    g.setLineDash([]);
    lineX(g, SHEET.hogX, '#c0392b', 7);                    // hog line
    lineX(g, SHEET.teeX, 'rgba(40,80,120,0.65)', 2.5);    // tee line
    lineX(g, SHEET.backX, 'rgba(40,80,120,0.65)', 3);     // back line
    // The hack: two footholds the deliverer pushes from.
    const [hx, hy] = toPx(SHEET.hackX, 0);
    g.fillStyle = '#5a3d22';
    roundRect(g, hx - 26, hy - 30, 30, 13, 4); g.fill();
    roundRect(g, hx - 26, hy + 17, 30, 13, 4); g.fill();
    g.fillStyle = 'rgba(40,80,120,0.8)';
    g.font = 'bold 13px Trebuchet MS, sans-serif';
    g.textAlign = 'center';
    const [hogPx] = toPx(SHEET.hogX, 0);
    g.fillText('HOG LINE', hogPx, r.y0 + 20);
    const [backPx] = toPx(SHEET.backX, 0);
    g.fillText('BACK', backPx, r.y0 + 20);
    g.fillText('HACK', hx - 10, r.y1 - 12);
  }

  function drawHouse(g) {
    const [cx, cy] = toPx(SHEET.teeX, 0);
    const rings = [
      [SHEET.houseR, '#1d4e89'],        // 12-foot ring, harbour blue
      [1.22, '#f4f9fc'],                // 8-foot, ice white
      [0.61, '#c0392b'],                // 4-foot, buoy red
      [0.15, '#f4f9fc'],                // the button
    ];
    for (const [radius, colour] of rings) {
      g.fillStyle = colour;
      g.beginPath(); g.arc(cx, cy, radius * scale, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(30,60,90,0.35)'; g.lineWidth = 1.5; g.stroke();
    }
    g.fillStyle = '#12314e';
    g.beginPath(); g.arc(cx, cy, 3.2, 0, Math.PI * 2); g.fill();
  }

  function drawStringLights(g) {
    const r = sheetRect();
    // Festoon lamps along both long edges of the dock.
    for (const yEdge of [r.y0 - 34, r.y1 + 34]) {
      const sag = yEdge < originY ? 13 : -13;
      for (let x = 46; x < W - 30; x += 86) {
        g.strokeStyle = 'rgba(20,30,40,0.8)'; g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, yEdge);
        g.quadraticCurveTo(x + 43, yEdge + sag, x + 86, yEdge);
        g.stroke();
        for (let i = 1; i <= 3; i++) {
          const t = i / 4;
          const bx = x + 86 * t;
          const by = yEdge + 2 * sag * t * (1 - t) * 1.0 + 5;
          const glow = g.createRadialGradient(bx, by, 1, bx, by, 15);
          glow.addColorStop(0, 'rgba(255,205,110,0.95)');
          glow.addColorStop(0.35, 'rgba(255,180,80,0.45)');
          glow.addColorStop(1, 'rgba(255,180,80,0)');
          g.fillStyle = glow;
          g.beginPath(); g.arc(bx, by, 15, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#ffe2a8';
          g.beginPath(); g.arc(bx, by, 3.4, 0, Math.PI * 2); g.fill();
        }
      }
    }
  }

  function drawHarbourProps(g, rng) {
    // Crates, barrels and coiled rope in the dock corners; a moored
    // rowing boat top-right and bottom-left for harbour character.
    const crate = (x, y, s) => {
      g.fillStyle = '#6e4f2c'; g.fillRect(x, y, s, s);
      g.strokeStyle = '#46301a'; g.lineWidth = 2; g.strokeRect(x, y, s, s);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + s);
      g.moveTo(x + s, y); g.lineTo(x, y + s); g.stroke();
    };
    const barrel = (x, y) => {
      g.fillStyle = '#7a5a34';
      g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#46301a'; g.lineWidth = 2.4;
      g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.stroke();
    };
    crate(18, 14, 34); crate(56, 20, 26); barrel(112, 30);
    crate(W - 92, H - 48, 34); barrel(W - 116, H - 30);
    g.strokeStyle = 'rgba(210,180,130,0.85)'; g.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.arc(52, H - 34, 15 - i * 4.5, 0, Math.PI * 2); g.stroke();
    }
    const boat = (x, y, flip) => {
      g.save(); g.translate(x, y); g.scale(flip, 1);
      g.fillStyle = '#173d5c';
      g.beginPath();
      g.moveTo(-52, 0); g.quadraticCurveTo(0, 20, 58, -2);
      g.quadraticCurveTo(0, -12, -52, 0); g.fill();
      g.strokeStyle = '#c98a2d'; g.lineWidth = 2.4; g.stroke();
      g.fillStyle = '#8a6a3e'; g.fillRect(-26, -4, 9, 9); g.fillRect(8, -5, 9, 9);
      // Mast with a furled sail and a harbour pennant.
      g.strokeStyle = '#5a3d22'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(2, -2); g.lineTo(2, -30); g.stroke();
      g.fillStyle = 'rgba(246,231,200,0.92)';
      g.beginPath(); g.moveTo(4, -29); g.lineTo(4, -6); g.lineTo(22, -8); g.closePath(); g.fill();
      g.fillStyle = '#e4572e';
      g.beginPath(); g.moveTo(2, -30); g.lineTo(16, -27); g.lineTo(2, -24); g.closePath(); g.fill();
      g.restore();
    };
    // Spare stones racked on the dock, Ember left and Tide right.
    const rack = (x, y, colour, dark) => {
      for (let i = 0; i < 4; i++) {
        const sx = x + i * 30;
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.beginPath(); g.ellipse(sx + 2, y + 4, 12, 9, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#7d8f9b';
        g.beginPath(); g.arc(sx, y, 11.5, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(25,40,52,0.7)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = colour;
        g.fillRect(sx - 8.5, y - 3.4, 17, 6.8);
        g.strokeStyle = dark; g.strokeRect(sx - 8.5, y - 3.4, 17, 6.8);
      }
    };
    const r = sheetRect();
    rack(r.x0 + 150, r.y1 + 15, '#e4572e', '#a83a18');
    rack(r.x1 - 250, r.y0 - 15, '#17a2b8', '#0d6e80');
    boat(W - 120, 30, 1);
    boat(150, H - 26, -1);
    // Gulls wheeling over the water.
    g.strokeStyle = 'rgba(230,240,248,0.75)'; g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const x = 120 + rng() * (W - 240);
      const y = rng() < 0.5 ? 12 + rng() * 26 : H - 38 + rng() * 26;
      const w = 7 + rng() * 6;
      g.beginPath();
      g.moveTo(x - w, y); g.quadraticCurveTo(x - w / 2, y - 5, x, y);
      g.quadraticCurveTo(x + w / 2, y - 5, x + w, y);
      g.stroke();
    }
  }

  // ---------- dynamic drawing ----------
  function draw(view) {
    ctx.drawImage(backdrop, 0, 0);
    if (view.predicted) drawPredicted(view.predicted);
    for (const s of view.stones) if (s.inPlay) drawBrushTrail(s, view);
    for (const s of view.stones) if (s.inPlay) drawStone(s, view);
    if (view.sweepingStone) drawSweepers(view.sweepingStone, view.time);
    if (view.deliverer) drawDeliverer(view.deliverer, view.time);
    if (view.skipAtHouse) drawSkip(view.skipAtHouse, view.time);
    drawParticles(view.particles || []);
    if (view.banner) drawBanner(view.banner);
  }

  function drawPredicted(pred) {
    ctx.save();
    pred.path.forEach((p, i) => {
      if (i % 2 === 1) return;
      const [x, y] = toPx(p.x, p.y);
      const fade = 1 - i / Math.max(1, pred.path.length);
      ctx.fillStyle = `rgba(18,70,110,${0.3 + fade * 0.65})`;
      ctx.beginPath(); ctx.arc(x, y, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.4 + fade * 0.6})`;
      ctx.beginPath(); ctx.arc(x, y, 2.7, 0, Math.PI * 2); ctx.fill();
    });
    const end = pred.hitAt || pred.path[pred.path.length - 1];
    if (end) {
      const [x, y] = toPx(end.x, end.y);
      ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, R + 4, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6);
      ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBrushTrail(s, view) {
    if (!s.trail || s.trail.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < s.trail.length; i++) {
      const a = s.trail[i - 1], b = s.trail[i];
      const [ax, ay] = toPx(a.x, a.y);
      const [bx, by] = toPx(b.x, b.y);
      const t = i / s.trail.length;
      // The swept lane: a polished blue streak where brooms have passed,
      // dark enough to read against the pale ice at a glance.
      ctx.strokeStyle = `rgba(86,156,205,${0.16 + t * 0.5})`;
      ctx.lineWidth = R * 1.7;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${0.12 + t * 0.4})`;
      ctx.lineWidth = R * 0.9;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      // Scrub marks across the lane.
      if (i % 2 === 0) {
        const dx = bx - ax, dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        ctx.strokeStyle = `rgba(40,100,150,${0.3 + t * 0.45})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(bx - nx * R * 0.85, by - ny * R * 0.85);
        ctx.lineTo(bx + nx * R * 0.85, by + ny * R * 0.85);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawStone(s, view) {
    const [x, y] = toPx(s.x, s.y);
    const team = TEAMS[s.team];
    ctx.save();
    // Shadow, then granite body.
    ctx.fillStyle = 'rgba(30,60,90,0.30)';
    ctx.beginPath(); ctx.ellipse(x + 3, y + 5, R * 1.02, R * 0.9, 0, 0, Math.PI * 2); ctx.fill();
    const granite = ctx.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.15, x, y, R);
    granite.addColorStop(0, '#9fb2bf');
    granite.addColorStop(0.65, '#6d7f8c');
    granite.addColorStop(1, '#49565f');
    ctx.fillStyle = granite;
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(25,40,52,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
    // Running band sheen.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(x, y, R * 0.82, Math.PI * 0.9, Math.PI * 1.65); ctx.stroke();
    // Counting stones wear a gold halo so the score reads at a glance.
    if (view.countingIds && view.countingIds.has(s.id)) {
      ctx.strokeStyle = 'rgba(255,190,60,0.95)'; ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.arc(x, y, R + 4.5, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    // Coloured handle: a bar across the top, turned with the stone.
    ctx.translate(x, y);
    ctx.rotate(s.angle);
    ctx.fillStyle = team.colour;
    roundRect(ctx, -R * 0.78, -R * 0.30, R * 1.56, R * 0.60, R * 0.30);
    ctx.fill();
    ctx.strokeStyle = team.dark; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    roundRect(ctx, -R * 0.7, -R * 0.24, R * 1.4, R * 0.18, R * 0.09);
    ctx.fill();
    ctx.fillStyle = team.dark;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawFigure(x, y, colour, dark, bob) {
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.fillStyle = 'rgba(30,60,90,0.30)';
    ctx.beginPath(); ctx.ellipse(3, 6, 16, 12, 0, 0, Math.PI * 2); ctx.fill();
    // Coat from above, shoulders squared to the work.
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.ellipse(0, 0, 15.5, 12.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.stroke();
    // Coat opening and team scarf.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(0, 11); ctx.stroke();
    ctx.fillStyle = '#f6e7c8';
    ctx.beginPath(); ctx.ellipse(0, 2.5, 7.5, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    // Head with a woollen hat and pompom.
    ctx.fillStyle = '#e8b98d';
    ctx.beginPath(); ctx.arc(0, -2, 7.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(0, -3.6, 7.6, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-7.6, -4.8, 15.2, 3.2);
    ctx.fillStyle = '#f6e7c8';
    ctx.beginPath(); ctx.arc(0, -11, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSweepers(stone, time) {
    const [sx, sy] = toPx(stone.x, stone.y);
    const speed = Math.hypot(stone.vx, stone.vy) || 1;
    const ux = stone.vx / speed, uy = stone.vy / speed;
    const team = TEAMS[stone.team];
    for (const side of [-1, 1]) {
      const scrub = Math.sin(time * 17 + side * 2.1) * 8;
      // Sweeper runs alongside, broom working the ice just ahead.
      const fx = sx + ux * 30 - uy * side * 34;
      const fy = sy + uy * 30 + ux * side * 34;
      const brushX = sx + ux * (R + 15) - uy * side * 10 + ux * scrub * 0.45;
      const brushY = sy + uy * (R + 15) + ux * side * 10 + uy * scrub * 0.45;
      // Arms reaching to the broom handle.
      ctx.strokeStyle = team.dark; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + (brushX - fx) * 0.45, fy + (brushY - fy) * 0.45);
      ctx.stroke();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(brushX, brushY); ctx.stroke();
      // Brush head, scrubbing across the lane, ice spray at its edge.
      ctx.strokeStyle = team.dark; ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(brushX - uy * 13, brushY + ux * 13);
      ctx.lineTo(brushX + uy * 13, brushY - ux * 13);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(brushX - uy * 13 + ux * 5, brushY + ux * 13 + uy * 5);
      ctx.lineTo(brushX + uy * 13 + ux * 5, brushY - ux * 13 + uy * 5);
      ctx.stroke();
      drawFigure(fx, fy, team.colour, team.dark, Math.abs(Math.sin(time * 9 + side)) * -2.5);
    }
  }

  function drawDeliverer(teamKey, time) {
    const [hx, hy] = toPx(SHEET.hackX - 0.32, 0.34);
    const team = TEAMS[teamKey];
    drawFigure(hx, hy, team.colour, team.dark, Math.sin(time * 2.2) * 1.2);
  }

  function drawSkip(teamKey, time) {
    const [x, y] = toPx(SHEET.teeX + 0.4, -SHEET.halfWidth + 0.42);
    const team = TEAMS[teamKey];
    drawFigure(x, y, team.colour, team.dark, Math.sin(time * 1.8) * 1.1);
    // Broom planted beside the skip, pointing at the house.
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 8, y + 4); ctx.lineTo(x - 16, y + 30); ctx.stroke();
    ctx.strokeStyle = team.dark; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x - 24, y + 27); ctx.lineTo(x - 9, y + 35); ctx.stroke();
  }

  function drawParticles(particles) {
    for (const p of particles) {
      const [x, y] = toPx(p.x, p.y);
      ctx.fillStyle = `rgba(255,255,255,${Math.max(0, p.life)})`;
      ctx.beginPath(); ctx.arc(x, y, 1.6 + p.life * 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawBanner(text) {
    ctx.save();
    ctx.font = 'bold 30px Georgia, serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 56;
    ctx.fillStyle = 'rgba(8,26,44,0.86)';
    roundRect(ctx, W / 2 - w / 2, 16, w, 48, 12);
    ctx.fill();
    ctx.strokeStyle = '#c98a2d'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#f6e7c8';
    ctx.fillText(text, W / 2, 49);
    ctx.restore();
  }

  return { draw, toPx, toSheet, scale };
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
