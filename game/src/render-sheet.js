// render-sheet.js — drawing the harbour rink from above, at two scales:
// a full-sheet view for aiming and a house camera that zooms to the
// rings while a stone slides (with a full-sheet minimap so the whole
// sheet stays proven). Painted house, big granite stones with coloured
// handles, chevron brush trails, sweepers, and a bending predicted arc
// with a ghost stone where the shot will rest.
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
  // Camera: centre of the view in sheet metres + zoom (1 = whole sheet).
  // The backdrop is painted once in full-view coordinates at 2x, then
  // cropped/scaled per frame, so zooming stays crisp.
  const FULL_CAM = { cx: (SHEET.viewMinX + SHEET.viewMaxX) / 2, zoom: 1 };
  let camera = { ...FULL_CAM };
  let camTarget = { ...FULL_CAM };
  const toPx = (x, y) => [
    W / 2 + (x - camera.cx) * scale * camera.zoom,
    H / 2 + y * scale * camera.zoom,
  ];
  const toSheet = (px, py) => ({
    x: camera.cx + (px - W / 2) / (scale * camera.zoom),
    y: (py - H / 2) / (scale * camera.zoom),
  });
  // Stone radius in px, slightly exaggerated so stones read when shrunk.
  let R = SHEET.stoneR * scale * 1.14;

  const backdrop = paintBackdrop();

  function paintBackdrop() {
    const c = document.createElement('canvas');
    c.width = W * 2; c.height = H * 2; // 2x so the house camera stays crisp
    const g = c.getContext('2d');
    g.scale(2, 2);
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
    ice.addColorStop(0, '#e8f4fa');
    ice.addColorStop(0.5, '#ffffff');
    ice.addColorStop(1, '#dfeef8');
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
    // Free-guard zone shading: hog line to the front of the house.
    const [fgX0] = toPx(SHEET.hogX, 0);
    const [fgX1] = toPx(SHEET.teeX - SHEET.houseR, 0);
    g.fillStyle = 'rgba(46,111,142,0.13)';
    g.fillRect(fgX0, r.y0 + 4, fgX1 - fgX0, r.y1 - r.y0 - 8);
    g.fillStyle = 'rgba(23,69,126,0.75)';
    g.font = 'bold 14px Trebuchet MS, sans-serif';
    g.textAlign = 'center';
    g.fillText('FREE-GUARD ZONE', (fgX0 + fgX1) / 2, r.y1 - 14);
    lineX(g, SHEET.hogX, '#c0392b', 7);                    // hog line
    lineX(g, SHEET.teeX, 'rgba(40,80,120,0.65)', 2.5);    // tee line
    lineX(g, SHEET.backX, 'rgba(40,80,120,0.65)', 3);     // back line
    // The hack: two footholds the deliverer pushes from.
    const [hx, hy] = toPx(SHEET.hackX, 0);
    g.fillStyle = '#5a3d22';
    roundRect(g, hx - 26, hy - 30, 30, 13, 4); g.fill();
    roundRect(g, hx - 26, hy + 17, 30, 13, 4); g.fill();
    g.fillStyle = 'rgba(18,49,78,0.9)';
    g.font = 'bold 15px Trebuchet MS, sans-serif';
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
      [SHEET.houseR, '#17457e'],        // 12-foot ring, harbour blue
      [1.22, '#ffffff'],                // 8-foot, ice white
      [0.61, '#d43a2a'],                // 4-foot, buoy red
      [0.15, '#ffffff'],                // the button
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
      for (let x = 46; x < W - 30; x += 128) {
        g.strokeStyle = 'rgba(20,30,40,0.8)'; g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, yEdge);
        g.quadraticCurveTo(x + 64, yEdge + sag, x + 128, yEdge);
        g.stroke();
        for (let i = 1; i <= 3; i++) {
          const t = i / 4;
          const bx = x + 128 * t;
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
    // Ease the house camera toward its target; demo scenes snap.
    if (view.camera) camTarget = view.camera;
    if (view.cameraSnap) camera = { ...camTarget };
    else {
      camera.cx += (camTarget.cx - camera.cx) * 0.07;
      camera.zoom += (camTarget.zoom - camera.zoom) * 0.07;
    }
    R = SHEET.stoneR * scale * camera.zoom * 1.14;
    // Crop the 2x backdrop to the camera viewport (full-view coords).
    const viewW = W / camera.zoom, viewH = H / camera.zoom;
    const centrePx = originX + camera.cx * scale;
    ctx.drawImage(backdrop,
      (centrePx - viewW / 2) * 2, (H / 2 - viewH / 2) * 2, viewW * 2, viewH * 2,
      0, 0, W, H);
    if (view.sweepGhost) drawSweepGhost(view.sweepGhost);
    if (view.predicted) drawPredicted(view.predicted, view);
    for (const s of view.stones) if (s.inPlay) drawBrushTrail(s, view);
    for (const s of view.stones) if (s.inPlay) drawStone(s, view);
    if (view.sweepingStone) drawSweepers(view.sweepingStone, view.time);
    if (view.deliverer) drawDeliverer(view.deliverer, view.time);
    if (view.skipAtHouse) drawSkip(view.skipAtHouse, view.time);
    drawParticles(view.particles || []);
    if (camera.zoom > 1.08) drawSheetMinimap(view);
    if (view.sweepingStone) drawSweepPill();
    if (view.banner) drawBanner(view.banner);
  }

  // Full-sheet minimap shown while the house camera is zoomed: hack,
  // hog line, house and every stone, with the camera viewport boxed —
  // the whole sheet stays visible even in the close-up.
  function drawSheetMinimap(view) {
    const mx = 14, my = 14, mw = 316, mh = 92;
    ctx.save();
    ctx.fillStyle = 'rgba(6,24,40,0.88)';
    roundRect(ctx, mx, my, mw, mh, 10); ctx.fill();
    ctx.strokeStyle = '#c98a2d'; ctx.lineWidth = 1.8; ctx.stroke();
    const ix = mx + 12, iy = my + 26, iw = mw - 24, ih = mh - 38;
    const spanX = SHEET.viewMaxX - SHEET.viewMinX;
    const px = (x) => ix + ((x - SHEET.viewMinX) / spanX) * iw;
    const py = (y) => iy + ih / 2 + (y / (SHEET.halfWidth * 2)) * ih;
    ctx.fillStyle = '#eaf4fa';
    roundRect(ctx, ix, iy, iw, ih, 5); ctx.fill();
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px(SHEET.hogX), iy + 2);
    ctx.lineTo(px(SHEET.hogX), iy + ih - 2); ctx.stroke();
    for (const [r, colour] of [[SHEET.houseR, '#17457e'], [1.22, '#fff'], [0.61, '#d43a2a']]) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(px(SHEET.teeX), py(0), (r / spanX) * iw, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of view.stones) {
      if (!s.inPlay) continue;
      ctx.fillStyle = TEAMS[s.team].colour;
      ctx.strokeStyle = 'rgba(10,30,48,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(px(s.x), py(s.y), 3.6, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    // Camera viewport box.
    const halfView = (W / (scale * camera.zoom)) / 2;
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2; ctx.setLineDash([5, 3]);
    const boxX0 = Math.max(ix, px(camera.cx - halfView));
    const boxX1 = Math.min(ix + iw, px(camera.cx + halfView));
    ctx.strokeRect(boxX0, iy + 1, boxX1 - boxX0, ih - 2);
    ctx.setLineDash([]);
    ctx.fillStyle = '#f6e7c8';
    ctx.font = 'bold 11px Trebuchet MS, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('FULL SHEET — HOUSE CAMERA', mx + 12, my + 17);
    ctx.fillStyle = '#9fc3dd';
    ctx.font = 'bold 9px Trebuchet MS, sans-serif';
    ctx.fillText('HACK', ix + 2, my + mh - 4);
    ctx.fillText('HOG', px(SHEET.hogX) - 10, my + mh - 4);
    ctx.fillText('HOUSE', px(SHEET.teeX) - 16, my + mh - 4);
    ctx.restore();
  }

  function drawSweepPill() {
    ctx.save();
    ctx.font = 'bold 19px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    const text = 'SWEEPING — farther + straighter!';
    const w = ctx.measureText(text).width + 44;
    ctx.fillStyle = 'rgba(20,90,50,0.92)';
    roundRect(ctx, W / 2 - w / 2, 14, w, 38, 19); ctx.fill();
    ctx.strokeStyle = '#bff0cd'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, W / 2, 40);
    ctx.restore();
  }

  // The unswept line, dashed grey, so sweeping's effect is a visible
  // difference between two lines rather than a claim.
  function drawSweepGhost(path) {
    if (!path || path.length < 2) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 7; ctx.setLineDash([9, 7]); ctx.lineCap = 'round';
    ctx.beginPath();
    path.forEach((p, i) => {
      const [x, y] = toPx(p.x, p.y);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.strokeStyle = 'rgba(52,72,88,0.95)';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    path.forEach((p, i) => {
      const [x, y] = toPx(p.x, p.y);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const labelAt = path.reduce((best, p) =>
      Math.abs(p.x - (camera.cx - 1.1)) < Math.abs(best.x - (camera.cx - 1.1)) ? p : best);
    const [ex, ey] = toPx(labelAt.x, labelAt.y);
    ctx.font = 'bold 14px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText('unswept line').width + 20;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(ctx, ex - w / 2, ey + 16, w, 24, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(52,72,88,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#344858';
    ctx.fillText('unswept line', ex, ey + 33);
    ctx.restore();
  }

  function drawPredicted(pred, view) {
    ctx.save();
    // Thick amber arc: the bend IS the curl, readable at a glance.
    ctx.strokeStyle = 'rgba(232,131,58,0.4)';
    ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    pred.path.forEach((p, i) => {
      const [x, y] = toPx(p.x, p.y);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    pred.path.forEach((p, i) => {
      const [x, y] = toPx(p.x, p.y);
      const fade = 1 - i / Math.max(1, pred.path.length);
      ctx.fillStyle = `rgba(217,95,30,${0.55 + fade * 0.45})`;
      ctx.beginPath(); ctx.arc(x, y, 6.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.65 + fade * 0.35})`;
      ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
    });
    // Curl label riding the middle of the arc.
    const mid = pred.path[Math.floor(pred.path.length * 0.62)];
    if (mid && view.predictedTurn) {
      const [mx, my] = toPx(mid.x, mid.y);
      const label = view.predictedTurn > 0 ? 'CURL ⟳ bends right' : 'CURL ⟲ bends left';
      ctx.font = 'bold 16px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(label).width + 26;
      ctx.fillStyle = 'rgba(8,26,44,0.88)';
      roundRect(ctx, mx - w / 2, my - 46, w, 28, 14); ctx.fill();
      ctx.strokeStyle = '#e8833a'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = '#ffd98a';
      ctx.fillText(label, mx, my - 27);
    }
    if (pred.hitAt) {
      const [x, y] = toPx(pred.hitAt.x, pred.hitAt.y);
      ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, R + 6, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 8, y - 8); ctx.lineTo(x + 8, y + 8);
      ctx.moveTo(x + 8, y - 8); ctx.lineTo(x - 8, y + 8);
      ctx.stroke();
      labelPill(x, y - R - 22, 'TAKE-OUT!', '#c0392b');
    } else if (pred.thrown && pred.thrown.inPlay) {
      // Ghost stone where this weight will rest.
      const [x, y] = toPx(pred.thrown.x, pred.thrown.y);
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#8fa5b3';
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#e8833a'; ctx.lineWidth = 3; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.arc(x, y, R + 3, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = TEAMS[pred.thrown.team].colour;
      roundRect(ctx, x - R * 0.72, y - R * 0.26, R * 1.44, R * 0.52, R * 0.26);
      ctx.fill();
      labelPill(x, y - R - 20, 'rests here', '#8a4a12');
    }
    ctx.restore();
  }

  function labelPill(x, y, text, colour) {
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 24;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    roundRect(ctx, x - w / 2, y - 14, w, 26, 13); ctx.fill();
    ctx.strokeStyle = colour; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = colour;
    ctx.fillText(text, x, y + 4);
  }

  function drawBrushTrail(s, view) {
    if (!s.trail || s.trail.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const pts = s.trail.map((p) => toPx(p.x, p.y));
    const lane = (width, style) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    // The swept lane: one polished blue streak where brooms have
    // passed, with a bright core — a lane, not a chain of blobs.
    lane(R * 1.5, 'rgba(64,140,198,0.34)');
    lane(R * 0.85, 'rgba(150,205,240,0.5)');
    lane(R * 0.34, 'rgba(255,255,255,0.55)');
    // Chevron scrub marks pointing the way the brooms travelled.
    for (let i = 4; i < pts.length; i += 5) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const nx = -uy, ny = ux;
      ctx.strokeStyle = 'rgba(18,80,130,0.65)';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(bx - ux * R * 0.5 - nx * R * 0.72, by - uy * R * 0.5 - ny * R * 0.72);
      ctx.lineTo(bx + ux * R * 0.32, by + uy * R * 0.32);
      ctx.lineTo(bx - ux * R * 0.5 + nx * R * 0.72, by - uy * R * 0.5 + ny * R * 0.72);
      ctx.stroke();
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
    ctx.strokeStyle = 'rgba(18,32,44,0.85)'; ctx.lineWidth = 2.2; ctx.stroke();
    // White ring so the stone pops off both ice and house rings.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(x, y, R - 2.4, 0, Math.PI * 2); ctx.stroke();
    // Running band sheen.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(x, y, R * 0.82, Math.PI * 0.9, Math.PI * 1.65); ctx.stroke();
    // Counting stones wear a gold halo and their count number, so the
    // live score reads off the house itself.
    const countRank = view.countingOrder ? view.countingOrder.indexOf(s.id) : -1;
    if (countRank >= 0) {
      ctx.strokeStyle = 'rgba(255,190,60,0.98)'; ctx.lineWidth = 3.6;
      ctx.setLineDash([7, 4]);
      ctx.beginPath(); ctx.arc(x, y, R + 5, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    // Coloured handle: a team disc with a bar across the top, turned
    // with the stone — team colour is the first thing that reads.
    ctx.translate(x, y);
    ctx.rotate(s.angle);
    ctx.fillStyle = team.colour;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = team.dark; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = team.dark;
    roundRect(ctx, -R * 0.58, -R * 0.17, R * 1.16, R * 0.34, R * 0.17);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    roundRect(ctx, -R * 0.5, -R * 0.13, R * 1.0, R * 0.11, R * 0.05);
    ctx.fill();
    ctx.restore();
    if (countRank >= 0) {
      const bx = x + R * 0.78, by = y - R * 0.82;
      ctx.fillStyle = '#ffbe3c';
      ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#3a2a00';
      ctx.font = 'bold 13px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(countRank + 1), bx, by + 4.5);
    }
  }

  function drawFigure(x, y, colour, dark, bob) {
    ctx.save();
    ctx.translate(x, y + bob);
    const k = Math.pow(camera.zoom, 0.72) * 0.8; // figures grow with camera
    ctx.scale(k, k);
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
    // Head: skin face ringed by a cream scarf, woollen hat on top.
    ctx.fillStyle = '#f6e7c8';
    ctx.beginPath(); ctx.arc(0, -2, 9.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8b98d';
    ctx.beginPath(); ctx.arc(0, -1.4, 7.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(0, -3.4, 7.4, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    ctx.fillStyle = '#f6e7c8';
    ctx.beginPath(); ctx.arc(0, -10.6, 3, 0, Math.PI * 2); ctx.fill();
    // Boots trailing behind the coat.
    ctx.fillStyle = '#26313a';
    ctx.beginPath(); ctx.ellipse(-7, 13.5, 4.6, 3, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(7, 13.5, 4.6, 3, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSweepers(stone, time) {
    const [sx, sy] = toPx(stone.x, stone.y);
    const speed = Math.hypot(stone.vx, stone.vy) || 1;
    const ux = stone.vx / speed, uy = stone.vy / speed;
    const team = TEAMS[stone.team];
    const k = Math.pow(camera.zoom, 0.72);
    for (const side of [-1, 1]) {
      const scrub = Math.sin(time * 17 + side * 2.1) * 8 * k;
      // Sweeper runs alongside, broom working the ice just ahead.
      const fx = sx + ux * 32 * k - uy * side * 36 * k;
      const fy = sy + uy * 32 * k + ux * side * 36 * k;
      const brushX = sx + ux * (R + 16 * k) - uy * side * 10 * k + ux * scrub * 0.45;
      const brushY = sy + uy * (R + 16 * k) + ux * side * 10 * k + uy * scrub * 0.45;
      // Arms reaching to the broom handle.
      ctx.strokeStyle = team.dark; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + (brushX - fx) * 0.45, fy + (brushY - fy) * 0.45);
      ctx.stroke();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(brushX, brushY); ctx.stroke();
      // Brush head, scrubbing across the lane, ice spray at its edge.
      ctx.strokeStyle = team.dark; ctx.lineWidth = 8.5 * k;
      ctx.beginPath();
      ctx.moveTo(brushX - uy * 15 * k, brushY + ux * 15 * k);
      ctx.lineTo(brushX + uy * 15 * k, brushY - ux * 15 * k);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.4 * k;
      ctx.beginPath();
      ctx.moveTo(brushX - uy * 15 * k + ux * 6 * k, brushY + ux * 15 * k + uy * 6 * k);
      ctx.lineTo(brushX + uy * 15 * k + ux * 6 * k, brushY - ux * 15 * k + uy * 6 * k);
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

  return {
    draw, toPx, toSheet, scale,
    get camera() { return camera; },
    fullCamera: FULL_CAM,
    houseCamera: { cx: 11.05, zoom: 1.45 },
  };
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
