// hud.js — instruments that look flown: amber-on-dark tapes and ribbons,
// pitch ladder, warning lamps, the minimap, target marker, the lit
// cockpit panel, and the title / help / pause / debrief screens.

import { airspeedKt, altitudeFt, headingDeg, stallSpeed } from './plane.js';
import { ISLAND_CENTRES, WORLD } from './world.js';
import { HELP_LINES } from './input.js';

const AMBER = '#ffc45e';
const INK = 'rgba(16,20,28,0.84)';
const PAPER = '#fdf6e3';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.fillStyle = INK;
  ctx.strokeStyle = 'rgba(255,196,94,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill(); ctx.stroke();
}

function text(ctx, str, x, y, size, colour = PAPER, align = 'left', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// Heading ribbon across the top, cardinal marks, current heading boxed.
function drawHeadingRibbon(ctx, W, p, sortie) {
  const w = Math.min(440, W * 0.38), x = W / 2 - w / 2, y = 16, h = 46;
  panel(ctx, x, y, w, h, 10);
  const hdg = headingDeg(p);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8); ctx.clip();
  for (let deg = -60; deg <= 60; deg += 5) {
    const value = ((Math.round(hdg / 5) * 5 + deg) % 360 + 360) % 360;
    const px = W / 2 + (value - hdg > 180 ? value - hdg - 360 : value - hdg < -180 ? value - hdg + 360 : value - hdg) * (w / 110);
    if (px < x + 6 || px > x + w - 6) continue;
    const major = value % 45 === 0, mid = value % 15 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(253,246,227,0.65)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(px, y + h - 8);
    ctx.lineTo(px, y + h - (major ? 22 : mid ? 16 : 11));
    ctx.stroke();
    if (major) text(ctx, CARDINALS[value / 45], px, y + 15, 17, AMBER, 'center', 800);
    else if (value % 30 === 0) text(ctx, String(value / 10).padStart(2, '0'), px, y + 14, 13, PAPER, 'center', 600);
  }
  // Target bearing bug on the ribbon.
  const target = sortie?.rings[sortie.nextRing];
  if (target) {
    const bearing = (Math.atan2(target.x - p.x, -(target.z - p.z)) * 180 / Math.PI + 360) % 360;
    let rel = bearing - hdg;
    if (rel > 180) rel -= 360; if (rel < -180) rel += 360;
    if (Math.abs(rel) < 54) {
      const px = W / 2 + rel * (w / 110);
      ctx.fillStyle = '#7ee8c7';
      ctx.beginPath();
      ctx.moveTo(px, y + h - 4); ctx.lineTo(px - 7, y + h - 16); ctx.lineTo(px + 7, y + h - 16);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(W / 2, y + h + 2); ctx.lineTo(W / 2 - 9, y + h + 14); ctx.lineTo(W / 2 + 9, y + h + 14);
  ctx.closePath(); ctx.fill();
  panel(ctx, W / 2 - 44, y + h + 13, 88, 34, 8);
  text(ctx, `${String(Math.round(hdg) % 360).padStart(3, '0')}°`, W / 2, y + h + 30, 24, AMBER, 'center', 800);
}

// A vertical tape (speed or altitude) with the current value boxed big.
function drawTape(ctx, x, y, w, h, value, step, label, unit, dangerBelow = null) {
  panel(ctx, x, y, w, h, 12);
  text(ctx, label, x + w / 2, y + 18, 13, AMBER, 'center', 800);
  const cy = y + h / 2 + 8;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 30, w - 6, h - 58, 8); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 6; v <= base + step * 6; v += step) {
    if (v < 0) continue;
    const py = cy - (v - value) * (h / (step * 7.5));
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? '#ff6a55' : 'rgba(253,246,227,0.7)';
    ctx.lineWidth = major ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.moveTo(x + w - 8, py);
    ctx.lineTo(x + w - (major ? 26 : 17), py);
    ctx.stroke();
    if (major) text(ctx, String(v), x + w - 32, py, 15, PAPER, 'right', 600);
  }
  if (dangerBelow !== null) {
    const py = cy - (dangerBelow - value) * (h / (step * 7.5));
    ctx.fillStyle = 'rgba(255,80,60,0.25)';
    ctx.fillRect(x + 4, py, w - 8, y + h - 28 - py);
  }
  ctx.restore();
  panel(ctx, x + 6, cy - 24, w - 12, 48, 9);
  text(ctx, String(Math.round(value)), x + w / 2, cy - 4, 30, AMBER, 'center', 800);
  text(ctx, unit, x + w / 2, cy + 17, 12, PAPER, 'center', 700);
}

// Pitch ladder and flight-path marker around the centre of the view.
function drawPitchLadder(ctx, W, H, p) {
  const cx = W / 2, cy = H * 0.425;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 0.55);
  const pitchDeg = p.pitch * 180 / Math.PI;
  for (const mark of [-20, -10, 10, 20]) {
    const py = (pitchDeg - mark) * 4.4;
    if (Math.abs(py) > 150) continue;
    ctx.strokeStyle = 'rgba(126,232,199,0.62)';
    ctx.lineWidth = 2.4;
    const len = mark > 0 ? 46 : 36;
    ctx.beginPath();
    ctx.moveTo(-len - 34, py); ctx.lineTo(-34, py); ctx.lineTo(-34, py + (mark > 0 ? 9 : -9));
    ctx.moveTo(len + 34, py); ctx.lineTo(34, py); ctx.lineTo(34, py + (mark > 0 ? 9 : -9));
    ctx.stroke();
    text(ctx, String(Math.abs(mark)), -len - 48, py, 14, '#7ee8c7', 'center', 700);
    text(ctx, String(Math.abs(mark)), len + 48, py, 14, '#7ee8c7', 'center', 700);
  }
  // Horizon bar.
  const hy = pitchDeg * 4.4;
  ctx.strokeStyle = 'rgba(255,196,94,0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-150, hy); ctx.lineTo(-52, hy);
  ctx.moveTo(52, hy); ctx.lineTo(150, hy);
  ctx.stroke();
  ctx.restore();
  // Fixed aircraft symbol + bank arc.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - 56, cy); ctx.lineTo(cx - 18, cy); ctx.lineTo(cx - 18, cy + 11);
  ctx.moveTo(cx + 56, cy); ctx.lineTo(cx + 18, cy); ctx.lineTo(cx + 18, cy + 11);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(253,246,227,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy + 26, 92, Math.PI * 1.22, Math.PI * 1.78); ctx.stroke();
  for (const bank of [-60, -30, 0, 30, 60]) {
    const a = -Math.PI / 2 + bank * Math.PI / 180;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 86, cy + 26 + Math.sin(a) * 86);
    ctx.lineTo(cx + Math.cos(a) * (bank === 0 ? 104 : 97), cy + 26 + Math.sin(a) * (bank === 0 ? 104 : 97));
    ctx.stroke();
  }
  const ba = -Math.PI / 2 - p.roll;
  ctx.fillStyle = '#7ee8c7';
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(ba) * 108, cy + 26 + Math.sin(ba) * 108);
  ctx.lineTo(cx + Math.cos(ba - 0.09) * 92, cy + 26 + Math.sin(ba - 0.09) * 92);
  ctx.lineTo(cx + Math.cos(ba + 0.09) * 92, cy + 26 + Math.sin(ba + 0.09) * 92);
  ctx.closePath(); ctx.fill();
}

function drawBar(ctx, x, y, w, label, frac, colour) {
  text(ctx, label, x, y, 12.5, PAPER, 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x + 74, y - 7, w, 14, 7); ctx.fill();
  ctx.fillStyle = colour;
  if (frac > 0.01) {
    ctx.beginPath(); ctx.roundRect(x + 74, y - 7, Math.max(12, w * Math.min(1, frac)), 14, 7); ctx.fill();
  }
}

function drawLamp(ctx, x, y, label, lit, colour = '#ff5040') {
  ctx.fillStyle = lit ? colour : 'rgba(60,64,72,0.85)';
  ctx.strokeStyle = lit ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y - 13, 64, 26, 6); ctx.fill(); ctx.stroke();
  text(ctx, label, x + 32, y + 1, 13, lit ? '#1c1410' : 'rgba(253,246,227,0.55)', 'center', 800);
}

// Bottom-left engine cluster: throttle, fuel, damage, VSI and lamps.
function drawEngineCluster(ctx, H, p, time) {
  const x = 22, y = H - 176, w = 252, h = 154;
  panel(ctx, x, y, w, h, 14);
  drawBar(ctx, x + 16, y + 28, 140, 'THROTTLE', p.throttle, AMBER);
  text(ctx, `${Math.round(p.throttle * 100)}%`, x + w - 14, y + 28, 15, AMBER, 'right', 800);
  drawBar(ctx, x + 16, y + 56, 140, 'FUEL', p.fuel / 100, p.fuel < 18 ? '#ff6a55' : '#7ee8c7');
  text(ctx, `${Math.round(p.fuel)}`, x + w - 14, y + 56, 15, PAPER, 'right', 800);
  drawBar(ctx, x + 16, y + 84, 140, 'DAMAGE', p.damage / 100, p.damage > 55 ? '#ff5040' : '#e8a04c');
  text(ctx, `${Math.round(p.damage)}`, x + w - 14, y + 84, 15, PAPER, 'right', 800);
  const vsi = Math.round(p.vy * 196.85 / 10) * 10;
  text(ctx, `V/S ${vsi > 0 ? '+' : ''}${vsi} ft/min`, x + 16, y + 112, 14.5, PAPER, 'left', 700);
  text(ctx, `FLAP ${['UP', '1', 'FULL'][p.flaps]}`, x + w - 14, y + 112, 14.5, AMBER, 'right', 800);
  drawLamp(ctx, x + 14, y + 138, 'STALL', p.stalled && Math.floor(time * 3) % 2 === 0);
  drawLamp(ctx, x + 86, y + 138, 'FUEL', p.fuel < 18 && Math.floor(time * 2) % 2 === 0, AMBER);
  drawLamp(ctx, x + 158, y + 138, 'GEAR', p.gearDown, '#7ee8c7');
}

// Circular minimap: islands, strip, rings, the plane and its heading.
function drawMinimap(ctx, W, H, p, sortie) {
  const r = 92, cx = W - r - 24, cy = H - r - 24;
  ctx.fillStyle = 'rgba(14,34,52,0.78)';
  ctx.strokeStyle = 'rgba(255,196,94,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.clip();
  const scale = r / 5400;
  const mx = (x) => cx + (x - p.x) * scale;
  const my = (z) => cy + (z - p.z) * scale;
  for (const isl of ISLAND_CENTRES) {
    ctx.fillStyle = 'rgba(96,164,92,0.92)';
    ctx.strokeStyle = 'rgba(238,205,150,0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let k = 0; k <= 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const wobble = 0.72 + 0.3 * Math.abs(Math.sin(a * 2.3 + isl.x * 0.01));
      const px = mx(isl.x) + Math.cos(a) * isl.r * scale * 0.74 * wobble;
      const py = my(isl.z) + Math.sin(a) * isl.r * scale * 0.66 * wobble;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // Home strip.
  ctx.strokeStyle = '#fdf6e3';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(mx(WORLD.runway.x), my(WORLD.runway.z - WORLD.runway.length / 2));
  ctx.lineTo(mx(WORLD.runway.x), my(WORLD.runway.z + WORLD.runway.length / 2));
  ctx.stroke();
  if (sortie) {
    sortie.rings.forEach((ring, i) => {
      const active = i === sortie.nextRing;
      ctx.strokeStyle = ring.taken ? 'rgba(126,232,199,0.5)' : active ? AMBER : 'rgba(126,220,225,0.75)';
      ctx.lineWidth = active ? 3.4 : 2.2;
      ctx.beginPath(); ctx.arc(mx(ring.x), my(ring.z), active ? 8 : 6, 0, Math.PI * 2); ctx.stroke();
      if (active) {
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = 'rgba(255,196,94,0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(mx(ring.x), my(ring.z)); ctx.stroke();
        ctx.setLineDash([]);
      }
    });
  }
  // The plane, pointing along its heading.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.heading);
  ctx.fillStyle = '#fff3d6';
  ctx.strokeStyle = '#c8452c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -13); ctx.lineTo(9, 9); ctx.lineTo(0, 4); ctx.lineTo(-9, 9);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', cx, cy - r + 13, 15, AMBER, 'center', 800);
}

// Diamond marker on the active ring, or an edge arrow when it is off-view.
function drawTargetMarker(ctx, W, H, p, sortie, camera, time) {
  const target = sortie?.rings[sortie.nextRing];
  if (!target || !camera) return;
  const s = camera.project(target.x, target.y, target.z);
  const dist = Math.round(Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z));
  const pulse = 1 + Math.sin(time * 3.4) * 0.12;
  if (!s.behind && s.x > 30 && s.x < W - 30 && s.y > 30 && s.y < H - 30) {
    const r = 17 * pulse;
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x + r, s.y);
    ctx.lineTo(s.x, s.y + r); ctx.lineTo(s.x - r, s.y);
    ctx.closePath(); ctx.stroke();
    panel(ctx, s.x - 52, s.y + r + 8, 104, 30, 8);
    text(ctx, `${dist} m`, s.x, s.y + r + 23, 17, AMBER, 'center', 800);
  } else {
    const bearing = Math.atan2(target.x - p.x, -(target.z - p.z));
    let rel = bearing - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const ax = W / 2 + Math.sin(rel) * W * 0.36;
    const ay = H * 0.42 - Math.cos(rel) * H * 0.3;
    ctx.save();
    ctx.translate(Math.max(54, Math.min(W - 54, ax)), Math.max(90, Math.min(H - 90, ay)));
    ctx.rotate(rel);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(0, -24); ctx.lineTo(15, 12); ctx.lineTo(0, 4); ctx.lineTo(-15, 12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, `${dist} m`, Math.max(54, Math.min(W - 54, ax)), Math.max(90, Math.min(H - 90, ay)) + 34, 16, AMBER, 'center', 800);
  }
}

function drawObjective(ctx, sortie, objective) {
  if (!sortie) return;
  const w = 352;
  panel(ctx, 22, 16, w, 86, 14);
  text(ctx, sortie.mission.name.toUpperCase(), 40, 40, 19, AMBER, 'left', 800);
  text(ctx, objective, 40, 66, 14.5, PAPER, 'left', 600);
  text(ctx, `SCORE ${sortie.score}`, 40, 88, 15, '#7ee8c7', 'left', 800);
  text(ctx, formatTime(sortie.time), 22 + w - 18, 40, 20, PAPER, 'right', 800);
  // Ring progress pips.
  sortie.rings.forEach((ring, i) => {
    const px = 22 + w - 18 - (sortie.rings.length - 1 - i) * 24;
    ctx.strokeStyle = ring.taken ? '#7ee8c7' : i === sortie.nextRing ? AMBER : 'rgba(253,246,227,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(px, 78, 8, 0, Math.PI * 2); ctx.stroke();
    if (ring.taken) {
      ctx.fillStyle = '#7ee8c7';
      ctx.beginPath(); ctx.arc(px, 78, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  });
}

// The full flight HUD for chase view; cockpit view keeps ribbon, objective
// and marker, since the panel carries the gauges.
export function drawHud(ctx, W, H, state, camera) {
  const { plane: p, sortie, objective, time, view, message, messageAlpha } = state;
  drawObjective(ctx, sortie, objective);
  drawHeadingRibbon(ctx, W, p, sortie);
  drawTargetMarker(ctx, W, H, p, sortie, camera, time);
  if (view === 'chase') {
    drawTape(ctx, 22, H * 0.3, 104, H * 0.4, airspeedKt(p), 10, 'AIRSPEED', 'knots', stallSpeed(p) * 1.94384);
    drawTape(ctx, W - 126, H * 0.3, 104, H * 0.4, altitudeFt(p), 100, 'ALTITUDE', 'feet');
    drawPitchLadder(ctx, W, H, p);
    drawEngineCluster(ctx, H, p, time);
    drawMinimap(ctx, W, H, p, sortie);
  }
  if (message && messageAlpha > 0) {
    ctx.globalAlpha = Math.min(1, messageAlpha);
    panel(ctx, W / 2 - 280, H * 0.2, 560, 54, 14);
    text(ctx, message, W / 2, H * 0.2 + 27, 23, AMBER, 'center', 800);
    ctx.globalAlpha = 1;
  }
  if (p.stalled && !p.onGround) {
    if (Math.floor(time * 3) % 2 === 0) {
      text(ctx, 'STALL — nose down, add power', W / 2, H * 0.62, 30, '#ff6a55', 'center', 800);
    }
  }
}

// --- Cockpit panel -------------------------------------------------------

function gauge(ctx, cx, cy, r, label, drawFace) {
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.2, cx, cy, r);
  grad.addColorStop(0, '#2c3038'); grad.addColorStop(1, '#14171d');
  ctx.fillStyle = grad;
  ctx.strokeStyle = 'rgba(255,196,94,0.65)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  drawFace();
  text(ctx, label, cx, cy + r * 0.8, Math.max(9, r * 0.2), AMBER, 'center', 800);
}

function needle(ctx, cx, cy, r, angle, colour = AMBER) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(2.4, r * 0.07);
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.78, cy + Math.sin(angle) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2); ctx.fill();
}

function dialTicks(ctx, cx, cy, r, count, labels) {
  for (let i = 0; i <= count; i++) {
    const a = Math.PI * 0.75 + (i / count) * Math.PI * 1.5;
    const major = i % 2 === 0;
    ctx.strokeStyle = 'rgba(253,246,227,0.8)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
    ctx.lineTo(cx + Math.cos(a) * r * (major ? 0.68 : 0.74), cy + Math.sin(a) * r * (major ? 0.68 : 0.74));
    ctx.stroke();
    if (labels && labels[i] !== undefined) {
      text(ctx, labels[i], cx + Math.cos(a) * r * 0.52, cy + Math.sin(a) * r * 0.52,
        Math.max(10, r * 0.26), PAPER, 'center', 700);
    }
  }
}

// The lit panel: artificial horizon, airspeed, altimeter, heading, VSI,
// fuel, throttle lever, lamps and the yoke in the pilot's hands.
export function drawCockpitPanel(ctx, W, H, p, time) {
  const top = H * 0.775;
  const grad = ctx.createLinearGradient(0, top, 0, H);
  grad.addColorStop(0, '#3a3f47'); grad.addColorStop(0.14, '#262a31'); grad.addColorStop(1, '#171a20');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, top + 26);
  ctx.quadraticCurveTo(W / 2, top - 34, W, top + 26);
  ctx.lineTo(W, H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,94,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, top + 26);
  ctx.quadraticCurveTo(W / 2, top - 34, W, top + 26);
  ctx.stroke();
  // Panel screws and placard.
  ctx.fillStyle = 'rgba(220,214,196,0.7)';
  for (const fx of [0.03, 0.24, 0.76, 0.97]) {
    ctx.beginPath(); ctx.arc(W * fx, top + 30, 4, 0, Math.PI * 2); ctx.fill();
  }
  panel(ctx, W / 2 - 118, top + 2, 236, 30, 8);
  text(ctx, 'SKYWARD POST · No. 7', W / 2, top + 17, 15, AMBER, 'center', 800);

  const cy = top + (H - top) * 0.56;
  const r = Math.min(64, (H - top) * 0.36);
  const spread = Math.min(W * 0.115, 150);

  // Airspeed.
  gauge(ctx, W / 2 - spread * 2, cy, r, 'KNOTS', () => {
    dialTicks(ctx, W / 2 - spread * 2, cy, r, 12, { 0: '0', 2: '40', 4: '80', 6: '120', 8: '160', 10: '200' });
    const frac = Math.min(1, airspeedKt(p) / 220);
    needle(ctx, W / 2 - spread * 2, cy, r, Math.PI * 0.75 + frac * Math.PI * 1.5);
    text(ctx, String(Math.round(airspeedKt(p))), W / 2 - spread * 2, cy + r * 0.34, r * 0.4, AMBER, 'center', 800);
  });
  // Artificial horizon.
  gauge(ctx, W / 2 - spread, cy, r, 'HORIZON', () => {
    const cx = W / 2 - spread;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(p.roll);
    const off = p.pitch * r * 1.7;
    ctx.fillStyle = '#4d84a8';
    ctx.fillRect(-r, -r + off, r * 2, r);
    ctx.fillStyle = '#8a6a48';
    ctx.fillRect(-r, off, r * 2, r);
    ctx.strokeStyle = '#fdf6e3';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-r, off); ctx.lineTo(r, off); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.16, cy); ctx.lineTo(cx - r * 0.16, cy + r * 0.14);
    ctx.moveTo(cx + r * 0.55, cy); ctx.lineTo(cx + r * 0.16, cy); ctx.lineTo(cx + r * 0.16, cy + r * 0.14);
    ctx.stroke();
  });
  // Altimeter with a digital window.
  gauge(ctx, W / 2, cy, r, 'FEET', () => {
    dialTicks(ctx, W / 2, cy, r, 10, { 0: '0', 2: '2', 4: '4', 6: '6', 8: '8', 10: '10' });
    const frac = (altitudeFt(p) % 1000) / 1000;
    needle(ctx, W / 2, cy, r, -Math.PI / 2 + frac * Math.PI * 2);
    panel(ctx, W / 2 - r * 0.62, cy + r * 0.22, r * 1.24, r * 0.42, 6);
    text(ctx, String(Math.round(altitudeFt(p))), W / 2, cy + r * 0.43, r * 0.36, AMBER, 'center', 800);
  });
  // Heading compass card.
  gauge(ctx, W / 2 + spread, cy, r, 'HEADING', () => {
    const cx = W / 2 + spread;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-p.heading);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      text(ctx, CARDINALS[i], Math.sin(a) * r * 0.62, -Math.cos(a) * r * 0.62,
        r * 0.3, i === 0 ? AMBER : PAPER, 'center', 800);
    }
    ctx.restore();
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.92); ctx.lineTo(cx - 8, cy - r * 0.72); ctx.lineTo(cx + 8, cy - r * 0.72);
    ctx.closePath(); ctx.fill();
    text(ctx, `${String(Math.round(headingDeg(p)) % 360).padStart(3, '0')}°`, cx, cy + r * 0.3, r * 0.36, AMBER, 'center', 800);
  });
  // Vertical speed.
  gauge(ctx, W / 2 + spread * 2, cy, r, 'V/S', () => {
    dialTicks(ctx, W / 2 + spread * 2, cy, r, 8, { 0: '-2', 4: '0', 8: '+2' });
    const frac = Math.max(0, Math.min(1, (p.vy * 196.85 + 2000) / 4000));
    needle(ctx, W / 2 + spread * 2, cy, r, Math.PI * 0.75 + frac * Math.PI * 1.5, '#7ee8c7');
  });

  // Fuel gauge and throttle lever on the left cheek of the panel.
  gauge(ctx, W * 0.085, cy, r * 0.78, 'FUEL', () => {
    dialTicks(ctx, W * 0.085, cy, r * 0.78, 4, { 0: 'E', 2: '½', 4: 'F' });
    needle(ctx, W * 0.085, cy, r * 0.78, Math.PI * 0.75 + (p.fuel / 100) * Math.PI * 1.5,
      p.fuel < 18 ? '#ff6a55' : '#7ee8c7');
  });
  const leverX = W * 0.175, leverTop = cy - r * 0.85, leverH = r * 1.7;
  ctx.strokeStyle = 'rgba(253,246,227,0.4)';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(leverX, leverTop); ctx.lineTo(leverX, leverTop + leverH); ctx.stroke();
  const knobY = leverTop + leverH * (1 - p.throttle);
  ctx.fillStyle = '#c8452c';
  ctx.beginPath(); ctx.arc(leverX, knobY, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f7ecd2';
  ctx.beginPath(); ctx.arc(leverX - 4, knobY - 4, 4.5, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'THROTTLE', leverX, leverTop + leverH + 20, 12, AMBER, 'center', 800);

  // Warning lamps on the right cheek.
  drawLamp(ctx, W * 0.845, cy - r * 0.55, 'STALL', p.stalled && Math.floor(time * 3) % 2 === 0);
  drawLamp(ctx, W * 0.845, cy, 'GEAR', p.gearDown, '#7ee8c7');
  drawLamp(ctx, W * 0.845, cy + r * 0.55, 'FLAP', p.flaps > 0, AMBER);
  text(ctx, `DMG ${Math.round(p.damage)}%`, W * 0.845 + 32, cy + r * 1.02, 14,
    p.damage > 55 ? '#ff6a55' : PAPER, 'center', 800);

  // Yoke, turning with the bank.
  ctx.save();
  ctx.translate(W / 2, H + 52);
  ctx.rotate(-p.roll * 0.7);
  ctx.strokeStyle = '#2c2622';
  ctx.lineWidth = 17;
  ctx.beginPath(); ctx.arc(0, 0, W * 0.062, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.moveTo(0, -W * 0.02); ctx.lineTo(0, 30); ctx.stroke();
  ctx.restore();
}

// --- Screens -------------------------------------------------------------

export function titleCardRects(W, H) {
  const cardW = Math.min(330, W * 0.27), cardH = 172, gap = 22;
  const totalW = cardW * 3 + gap * 2;
  const x0 = W / 2 - totalW / 2, y = H * 0.545;
  return [0, 1, 2].map((i) => ({ x: x0 + i * (cardW + gap), y, w: cardW, h: cardH }));
}

export function drawTitle(ctx, W, H, missions, campaign, selected, time) {
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(18,24,44,0.42)');
  shade.addColorStop(0.5, 'rgba(18,24,44,0.1)');
  shade.addColorStop(1, 'rgba(18,24,44,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  text(ctx, '✉  THE ISLAND MAIL SERVICE  ✉', W / 2, H * 0.13, 19, AMBER, 'center', 800);
  ctx.save();
  ctx.shadowColor = 'rgba(20,16,40,0.65)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  text(ctx, 'SKYWARD POST', W / 2, H * 0.225, Math.min(104, W * 0.085), '#fff3d6', 'center', 900);
  ctx.restore();
  text(ctx, 'Fly the dawn mail over a golden archipelago — thread the rings, mind the fuel, land her gentle.',
    W / 2, H * 0.315, 20, PAPER, 'center', 600);
  if (campaign.total > 0) {
    text(ctx, `Campaign score ${campaign.total} · medals ${campaign.medals.filter(Boolean).join(' · ') || 'none yet'}`,
      W / 2, H * 0.365, 17, '#7ee8c7', 'center', 700);
  }

  const rects = titleCardRects(W, H);
  missions.forEach((mission, i) => {
    const rect = rects[i];
    const isSel = i === selected;
    ctx.fillStyle = isSel ? 'rgba(46,34,22,0.88)' : 'rgba(16,20,28,0.78)';
    ctx.strokeStyle = isSel ? AMBER : 'rgba(255,196,94,0.4)';
    ctx.lineWidth = isSel ? 3.4 : 1.6;
    ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 16); ctx.fill(); ctx.stroke();
    text(ctx, `SORTIE ${i + 1}`, rect.x + 22, rect.y + 30, 14, AMBER, 'left', 800);
    if (campaign.medals[i]) {
      text(ctx, `★ ${campaign.medals[i].toUpperCase()}`, rect.x + rect.w - 22, rect.y + 30, 15,
        campaign.medals[i] === 'gold' ? '#ffd24c' : '#d8dde2', 'right', 800);
    }
    text(ctx, mission.name, rect.x + 22, rect.y + 62, 27, '#fff3d6', 'left', 800);
    wrapText(ctx, mission.brief, rect.x + 22, rect.y + 92, rect.w - 44, 19, 14.5, 'rgba(253,246,227,0.88)');
    text(ctx, `${mission.rings.length} rings · fuel ${mission.fuel}% · wind ${mission.wind < 1.5 ? 'calm' : mission.wind < 3 ? 'fresh' : 'gusty'}`,
      rect.x + 22, rect.y + rect.h - 20, 14, '#7ee8c7', 'left', 700);
  });

  const blink = Math.floor(time * 1.6) % 2 === 0;
  text(ctx, blink ? 'Press 1–3 or click a sortie · Enter to fly · H for help' : 'Press 1–3 or click a sortie · Enter to fly · H for help',
    W / 2, H * 0.545 + 202, 19, PAPER, 'center', 700);
  text(ctx, 'W/S throttle · arrows pitch & bank · F flaps · G gear · C cockpit · M mute',
    W / 2, H - 34, 16, 'rgba(253,246,227,0.85)', 'center', 600);
}

function wrapText(ctx, str, x, y, maxWidth, lineHeight, size, colour) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.fillStyle = colour;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const words = str.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, ly);
      line = word; ly += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, ly);
}

export function drawHelp(ctx, W, H) {
  ctx.fillStyle = 'rgba(10,14,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  const w = Math.min(640, W * 0.86), h = 92 + HELP_LINES.length * 34;
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 18);
  text(ctx, 'HOW TO FLY THE POST', W / 2, y + 42, 27, AMBER, 'center', 800);
  HELP_LINES.forEach(([key, what], i) => {
    const ly = y + 88 + i * 34;
    text(ctx, key, x + w * 0.44, ly, 16.5, '#fff3d6', 'right', 800);
    text(ctx, what, x + w * 0.48, ly, 16, PAPER, 'left', 600);
  });
  text(ctx, 'Thread every ring, then land on the home strip and brake to a stop. H or Esc to close.',
    W / 2, y + h - 26, 15, '#7ee8c7', 'center', 600);
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(10,14,24,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 230, H / 2 - 92, 460, 184, 18);
  text(ctx, 'PAUSED', W / 2, H / 2 - 44, 40, AMBER, 'center', 900);
  text(ctx, 'P or Esc to fly on · R restart · H help', W / 2, H / 2 + 8, 18, PAPER, 'center', 600);
  text(ctx, 'The mail waits for no one — well, briefly.', W / 2, H / 2 + 44, 16, 'rgba(253,246,227,0.8)', 'center', 600);
}

export function drawDebrief(ctx, W, H, sortie, p, breakdown, title, line, campaignTotal) {
  const w = Math.min(560, W * 0.9), h = 512;
  const x = W - w - 44, y = H / 2 - h / 2;
  ctx.fillStyle = 'rgba(18,20,30,0.88)';
  ctx.strokeStyle = 'rgba(255,196,94,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 20); ctx.fill(); ctx.stroke();

  text(ctx, sortie.mission.name.toUpperCase(), x + w / 2, y + 40, 16, AMBER, 'center', 800);
  text(ctx, title, x + 44, y + 82, 40, '#fff3d6', 'left', 900);
  wrapText(ctx, line, x + 44, y + 124, w - 176, 23, 16, 'rgba(253,246,227,0.92)');

  if (breakdown.medal) {
    const medalColour = { gold: '#ffd24c', silver: '#d8dde2', bronze: '#e09a5c' }[breakdown.medal];
    ctx.fillStyle = medalColour;
    ctx.strokeStyle = 'rgba(90,60,10,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x + w - 84, y + 86, 42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(90,60,10,0.9)';
    text(ctx, '★', x + w - 84, y + 78, 40, 'rgba(90,60,10,0.9)', 'center', 900);
    text(ctx, breakdown.medal.toUpperCase(), x + w - 84, y + 108, 13, 'rgba(90,60,10,0.95)', 'center', 900);
    ctx.strokeStyle = '#c8452c';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x + w - 104, y + 48); ctx.lineTo(x + w - 88, y + 20);
    ctx.moveTo(x + w - 64, y + 48); ctx.lineTo(x + w - 80, y + 20);
    ctx.stroke();
  }

  const rows = [
    [`Rings threaded ${breakdown.rings} / ${sortie.rings.length}`, breakdown.ringPoints],
    ['Time against par', breakdown.timeBonus],
    [`Landing ${breakdown.grade ?? '—'}${breakdown.stripBonus ? ' on the strip' : ''}`,
      breakdown.gradePoints + breakdown.stripBonus],
    [`Fuel remaining ${Math.round(p.fuel)}%`, breakdown.fuelPoints],
    [`Damage ${Math.round(p.damage)}%`, -breakdown.damagePenalty],
  ];
  let ry = y + 208;
  for (const [label, value] of rows) {
    text(ctx, label, x + 44, ry, 18, PAPER, 'left', 600);
    text(ctx, `${value > 0 ? '+' : ''}${value}`, x + w - 44, ry, 18,
      value < 0 ? '#ff8a75' : '#7ee8c7', 'right', 800);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 44, ry + 17); ctx.lineTo(x + w - 44, ry + 17); ctx.stroke();
    ry += 40;
  }
  text(ctx, 'SORTIE SCORE', x + 44, ry + 12, 20, AMBER, 'left', 800);
  text(ctx, String(breakdown.total), x + w - 44, ry + 12, 34, AMBER, 'right', 900);
  text(ctx, `Campaign total ${campaignTotal} · time ${formatTime(sortie.time)}`,
    x + w / 2, ry + 52, 16, 'rgba(253,246,227,0.85)', 'center', 600);
  text(ctx, 'Enter — next sortie · R — fly it again · Esc — title',
    x + w / 2, y + h - 28, 16.5, '#fff3d6', 'center', 700);
}
