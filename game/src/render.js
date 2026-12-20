// render.js — pseudo-3D canvas renderer: gradient sky and sun, the
// heightfield archipelago as shaded terrain quads far-to-near, sea glitter,
// village, lighthouse, pines, the home strip, glowing delivery rings,
// clouds, and the code-drawn mail plane in chase or cockpit view.

import { heightAt, terrainColour, mix, css, PALETTES, SCATTER, WORLD, hash2, ISLAND_CENTRES } from './world.js';
import { RING_RADIUS } from './missions.js';

const SUN = {
  dawn: { az: 1.25, el: 0.16 },
  noon: { az: 2.35, el: 0.85 },
  dusk: { az: 4.95, el: 0.11 },
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1280, H = 800, focal = 840;
  const cam = { yaw: 0, pitch: 0, roll: 0, snapped: false };
  const particles = [];

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    focal = H * 1.05;
  }

  function spawnBurst(x, y, z, colour, count = 26, spread = 9) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x, y, z,
        vx: (Math.random() - 0.5) * spread, vy: Math.random() * spread * 0.8,
        vz: (Math.random() - 0.5) * spread,
        life: 0.9 + Math.random() * 0.7, colour,
      });
    }
  }

  // Build the camera basis for this frame and a world->screen projector.
  function makeCamera(p, view, dt, snap) {
    const chase = view === 'chase';
    const targetYaw = p.heading;
    const targetPitch = chase ? p.pitch * 0.45 - 0.265 : p.pitch;
    const targetRoll = chase ? p.roll * 0.45 : p.roll;
    if (snap || !cam.snapped) {
      cam.yaw = targetYaw; cam.pitch = targetPitch; cam.roll = targetRoll;
      cam.snapped = true;
    } else {
      let dy = targetYaw - cam.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      const k = Math.min(1, dt * 4.2);
      cam.yaw += dy * k;
      cam.pitch += (targetPitch - cam.pitch) * Math.min(1, dt * 5);
      cam.roll += (targetRoll - cam.roll) * Math.min(1, dt * 5);
    }
    const fx0 = Math.sin(cam.yaw), fz0 = -Math.cos(cam.yaw);
    const rx0 = Math.cos(cam.yaw), rz0 = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const f = [fx0 * cp, sp, fz0 * cp];
    const rBase = [rx0, 0, rz0];
    const uBase = [-fx0 * sp, cp, -fz0 * sp];
    const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
    const r = [rBase[0] * cr - uBase[0] * sr, rBase[1] * cr - uBase[1] * sr, rBase[2] * cr - uBase[2] * sr];
    const u = [uBase[0] * cr + rBase[0] * sr, uBase[1] * cr + rBase[1] * sr, uBase[2] * cr + rBase[2] * sr];
    const back = chase ? 47 : 0, up = chase ? 14.5 : 1.4;
    const eye = [
      p.x - fx0 * back,
      p.y + up - (chase ? p.pitch * 10 : 0),
      p.z - fz0 * back,
    ];
    if (chase && eye[1] < heightAt(eye[0], eye[2]) + 3) eye[1] = heightAt(eye[0], eye[2]) + 3;

    function project(x, y, z) {
      const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
      const cz = dx * f[0] + dy * f[1] + dz * f[2];
      const cx = dx * r[0] + dy * r[1] + dz * r[2];
      const cy = dx * u[0] + dy * u[1] + dz * u[2];
      if (cz < 1.5) return { x: 0, y: 0, cz, behind: true, scale: 0 };
      return {
        x: W / 2 + (cx / cz) * focal,
        y: H / 2 - (cy / cz) * focal,
        cz, behind: false, scale: focal / cz,
      };
    }
    // Ground projection with the depth clamped, so terrain quads that
    // straddle the camera still fill the foreground instead of holing it.
    function projectGround(x, y, z) {
      const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
      const cz = Math.max(3, dx * f[0] + dy * f[1] + dz * f[2]);
      const cx = dx * r[0] + dy * r[1] + dz * r[2];
      const cy = dx * u[0] + dy * u[1] + dz * u[2];
      return { x: W / 2 + (cx / cz) * focal, y: H / 2 - (cy / cz) * focal, cz, behind: false, scale: focal / cz };
    }
    return { eye, f, r, u, fx0, fz0, rx0, rz0, project, projectGround, yaw: cam.yaw, pitch: cam.pitch, roll: cam.roll };
  }

  function drawSky(palette, light, camera, time) {
    const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
    grad.addColorStop(0, css(palette.skyTop));
    grad.addColorStop(0.55, css(palette.skyMid));
    grad.addColorStop(1, css(palette.skyLow));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Sun disc with a halo, placed by its true azimuth and elevation.
    const sun = SUN[light];
    const dir = [Math.sin(sun.az) * Math.cos(sun.el), Math.sin(sun.el), -Math.cos(sun.az) * Math.cos(sun.el)];
    const cz = dir[0] * camera.f[0] + dir[1] * camera.f[1] + dir[2] * camera.f[2];
    if (cz > 0.05) {
      const cx = dir[0] * camera.r[0] + dir[1] * camera.r[1] + dir[2] * camera.r[2];
      const cy = dir[0] * camera.u[0] + dir[1] * camera.u[1] + dir[2] * camera.u[2];
      const sx = W / 2 + (cx / cz) * focal, sy = H / 2 - (cy / cz) * focal;
      const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.42);
      halo.addColorStop(0, css(palette.sun, 0.95));
      halo.addColorStop(0.12, css(palette.sun, 0.55));
      halo.addColorStop(1, css(palette.sun, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(sx - H * 0.42, sy - H * 0.42, H * 0.84, H * 0.84);
      ctx.fillStyle = css(mix(palette.sun, [255, 255, 255], 0.55));
      ctx.beginPath(); ctx.arc(sx, sy, H * 0.032, 0, Math.PI * 2); ctx.fill();
    }

    // Sea to the horizon beneath everything the terrain mesh covers.
    const horizon = camera.project(
      camera.eye[0] + camera.fx0 * 9000, 0, camera.eye[2] + camera.fz0 * 9000);
    const hy = Math.max(0, Math.min(H, horizon.y));
    const seaGrad = ctx.createLinearGradient(0, hy, 0, H);
    seaGrad.addColorStop(0, css(mix(palette.sea, palette.fog, 0.65)));
    seaGrad.addColorStop(1, css(palette.deepSea));
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, hy, W, H - hy);

    // Far island silhouettes on the horizon line.
    ctx.fillStyle = css(mix(palette.grassHigh, palette.fog, 0.55), 0.8);
    for (const isl of ISLAND_CENTRES) {
      const d = Math.hypot(isl.x - camera.eye[0], isl.z - camera.eye[2]);
      if (d < 3400) continue;
      const base = camera.project(isl.x, 0, isl.z);
      if (base.behind) continue;
      const w = isl.r * base.scale * 1.7, hgt = 120 * base.scale;
      ctx.beginPath();
      ctx.moveTo(base.x - w / 2, base.y);
      ctx.quadraticCurveTo(base.x - w * 0.18, base.y - hgt, base.x + w * 0.08, base.y - hgt * 0.82);
      ctx.quadraticCurveTo(base.x + w * 0.3, base.y - hgt * 0.4, base.x + w / 2, base.y);
      ctx.closePath(); ctx.fill();
    }
    void time;
  }

  // Terrain: a camera-aligned grid, coarse far away, fine under the plane.
  function drawTerrain(palette, camera, time) {
    const rows = [];
    let d = -220;
    while (d < 6800) { rows.push(d); d += d < 600 ? 72 : d < 1800 ? 145 : d < 3600 ? 290 : 540; }
    const cols = [];
    let c = 0;
    const half = [0];
    while (c < 5200) { c += c < 500 ? 72 : c < 1500 ? 145 : c < 3000 ? 290 : 540; half.push(c); }
    for (let i = half.length - 1; i >= 1; i--) cols.push(-half[i]);
    cols.push(...half);

    const verts = rows.map((row) => cols.map((col) => {
      const x = camera.eye[0] + camera.rx0 * col + camera.fx0 * row;
      const z = camera.eye[2] + camera.rz0 * col + camera.fz0 * row;
      const h = heightAt(x, z);
      return { x, z, h, s: camera.projectGround(x, Math.max(h, -1.5), z) };
    }));

    for (let ri = rows.length - 2; ri >= 0; ri--) {
      const rowDist = rows[ri];
      const fogT = Math.min(1, Math.max(0, (rowDist - 1400) / 4600));
      for (let ci = 0; ci < cols.length - 1; ci++) {
        const a = verts[ri][ci], b = verts[ri][ci + 1];
        const cc = verts[ri + 1][ci + 1], dd = verts[ri + 1][ci];
        if (a.s.behind || b.s.behind || cc.s.behind || dd.s.behind) continue;
        if (Math.max(a.s.x, b.s.x, cc.s.x, dd.s.x) < -80 || Math.min(a.s.x, b.s.x, cc.s.x, dd.s.x) > W + 80) continue;
        const hAvg = (a.h + b.h + cc.h + dd.h) / 4;
        const spacing = Math.max(30, rows[ri + 1] - rows[ri]);
        const slope = Math.max(Math.abs(b.h - a.h), Math.abs(dd.h - a.h)) / spacing;
        let colour = terrainColour(a.x, a.z, hAvg, slope, palette);
        // Sun shading from the east-facing slope.
        const eastRise = ((b.h + cc.h) - (a.h + dd.h)) / 2 / spacing;
        const shade = hAvg > 0.6 ? 0.86 + Math.max(-0.22, Math.min(0.3, -eastRise * 0.55)) : 1;
        colour = [colour[0] * shade, colour[1] * shade, colour[2] * shade];
        // Sun glitter on the water, twinkling by cell and time.
        if (hAvg < 0.6) {
          const tw = hash2(Math.round(a.x / 85), Math.round(a.z / 85) + Math.floor(time * 2.2));
          if (tw > 0.86) colour = mix(colour, palette.sun, 0.5);
        }
        if (fogT > 0) colour = mix(colour, palette.fog, fogT * 0.82);
        ctx.fillStyle = css(colour);
        ctx.strokeStyle = css(colour);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(a.s.x, a.s.y); ctx.lineTo(b.s.x, b.s.y);
        ctx.lineTo(cc.s.x, cc.s.y); ctx.lineTo(dd.s.x, dd.s.y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }

  function polygon(points, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.closePath(); ctx.fill();
  }

  function drawRunway(palette, light, camera, time) {
    const r = WORLD.runway, hw = r.width / 2, hl = r.length / 2, y = r.elevation + 0.4;
    for (let z0 = -hl; z0 < hl; z0 += 61) {
      const seg = [
        camera.project(r.x - hw, y, r.z + z0), camera.project(r.x + hw, y, r.z + z0),
        camera.project(r.x + hw, y, r.z + z0 + 62), camera.project(r.x - hw, y, r.z + z0 + 62),
      ];
      if (!seg.some((c) => c.behind)) polygon(seg, css(mix([52, 54, 60], palette.fog, 0.08)));
    }
    // Apron and hangar beside the south end.
    const apron = [
      camera.project(64, y, 320), camera.project(196, y, 320),
      camera.project(196, y, 452), camera.project(64, y, 452),
    ];
    if (!apron.some((c) => c.behind)) polygon(apron, css([86, 84, 82]));
    drawBox(camera, 150, y, 395, 56, 44, 21, 0, [150, 96, 72], [96, 64, 58]);
    // Threshold piano keys, centreline dashes, edge lines.
    ctx.fillStyle = 'rgba(245,242,230,0.92)';
    for (const endZ of [r.z - hl + 26, r.z + hl - 26]) {
      for (let i = -3; i <= 3; i++) {
        const p1 = camera.project(r.x + i * 8.4 - 2.2, y + 0.2, endZ - 17);
        const p2 = camera.project(r.x + i * 8.4 + 2.2, y + 0.2, endZ - 17);
        const p3 = camera.project(r.x + i * 8.4 + 2.2, y + 0.2, endZ + 17);
        const p4 = camera.project(r.x + i * 8.4 - 2.2, y + 0.2, endZ + 17);
        if (![p1, p2, p3, p4].some((c) => c.behind)) polygon([p1, p2, p3, p4], 'rgba(245,242,230,0.92)');
      }
    }
    for (let z = -hl + 90; z < hl - 70; z += 74) {
      const p1 = camera.project(r.x - 1.4, y + 0.2, r.z + z);
      const p2 = camera.project(r.x + 1.4, y + 0.2, r.z + z);
      const p3 = camera.project(r.x + 1.4, y + 0.2, r.z + z + 36);
      const p4 = camera.project(r.x - 1.4, y + 0.2, r.z + z + 36);
      if (![p1, p2, p3, p4].some((c) => c.behind || c.cz < 30)) polygon([p1, p2, p3, p4], 'rgba(245,242,230,0.85)');
    }
    // Runway number, readable on approach from the south.
    const num = camera.project(r.x, y + 0.3, r.z + hl - 95);
    if (!num.behind && num.cz < 2600) {
      ctx.save();
      ctx.translate(num.x, num.y);
      ctx.rotate(camera.yaw);
      ctx.fillStyle = 'rgba(245,242,230,0.95)';
      ctx.font = `700 ${Math.max(9, 30 * num.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('36', 0, 0);
      ctx.restore();
    }
    // Edge lights: amber beads, glowing harder at dusk.
    const glow = light === 'noon' ? 0.35 : 1;
    for (let z = -hl; z <= hl; z += 82) {
      for (const side of [-1, 1]) {
        const pt = camera.project(r.x + side * (hw + 5), y + 1.6, r.z + z);
        if (pt.behind || pt.cz > 4200) continue;
        const rad = Math.min(4.5, Math.max(1.3, 1.1 * pt.scale));
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, rad * 3.2);
        g.addColorStop(0, `rgba(255,196,92,${0.95 * glow})`);
        g.addColorStop(1, 'rgba(255,196,92,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, rad * 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    void time;
  }

  function drawBox(camera, x, y, z, w, d, tall, rot, wall, roof) {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const corner = (lx, lz, ly) => camera.project(
      x + lx * cs - lz * sn, y + ly, z + lx * sn + lz * cs);
    const b = [corner(-w / 2, -d / 2, 0), corner(w / 2, -d / 2, 0), corner(w / 2, d / 2, 0), corner(-w / 2, d / 2, 0)];
    const t = [corner(-w / 2, -d / 2, tall), corner(w / 2, -d / 2, tall), corner(w / 2, d / 2, tall), corner(-w / 2, d / 2, tall)];
    if ([...b, ...t].some((c) => c.behind)) return;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      polygon([b[i], b[j], t[j], t[i]], css(mix(wall, [40, 36, 40], i % 2 ? 0.16 : 0.02)));
    }
    const ridgeA = corner(0, -d / 2 - 2, tall + tall * 0.55);
    const ridgeB = corner(0, d / 2 + 2, tall + tall * 0.55);
    polygon([t[0], ridgeA, ridgeB, t[3]], css(roof));
    polygon([t[1], t[2], ridgeB, ridgeA], css(mix(roof, [30, 26, 30], 0.22)));
  }

  function drawObjects(palette, light, camera, time, p) {
    const items = [];
    for (const pine of SCATTER.pines) {
      const d = Math.hypot(pine.x - camera.eye[0], pine.z - camera.eye[2]);
      if (d > 2100) continue;
      const s = camera.project(pine.x, pine.h, pine.z);
      if (!s.behind) items.push({ cz: s.cz, draw: () => drawPine(palette, s, pine) });
    }
    for (const house of SCATTER.houses) {
      const s = camera.project(house.x, house.h, house.z);
      if (!s.behind && s.cz < 5200) {
        items.push({
          cz: s.cz,
          draw: () => {
            drawBox(camera, house.x, house.h, house.z, house.w, house.d, house.tall, house.rot, house.wall, house.roof);
            if (light !== 'noon' && s.cz < 2400) {
              ctx.fillStyle = 'rgba(255,205,110,0.95)';
              const win = camera.project(house.x, house.h + house.tall * 0.55, house.z);
              ctx.fillRect(win.x - 2, win.y - 2, 4, 4);
            }
          },
        });
      }
    }
    const lh = WORLD.lighthouse;
    const lhBase = heightAt(lh.x, lh.z);
    const lhS = camera.project(lh.x, lhBase, lh.z);
    if (!lhS.behind) items.push({ cz: lhS.cz, draw: () => drawLighthouse(camera, lh, lhBase, light, time) });
    items.sort((a, b) => b.cz - a.cz);
    for (const item of items) item.draw();
    void p;
  }

  function drawPine(palette, base, pine) {
    const hgt = 17 * pine.s * base.scale;
    if (hgt < 2.5) return;
    const w = hgt * 0.34;
    ctx.strokeStyle = 'rgba(92,64,44,0.9)';
    ctx.lineWidth = Math.max(1, hgt * 0.05);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x + pine.lean * hgt, base.y - hgt * 0.3); ctx.stroke();
    const green = mix(palette.grassHigh, [24, 74, 44], 0.55);
    for (let tier = 0; tier < 3; tier++) {
      const ty = base.y - hgt * (0.24 + tier * 0.26);
      const tw = w * (1 - tier * 0.26);
      polygon([
        { x: base.x - tw, y: ty }, { x: base.x + tw, y: ty },
        { x: base.x + pine.lean * hgt, y: ty - hgt * 0.42 },
      ], css(mix(green, palette.fog, Math.min(0.5, base.cz / 5200))));
    }
  }

  function drawLighthouse(camera, lh, baseY, light, time) {
    const topY = baseY + 74;
    const base = camera.project(lh.x, baseY, lh.z);
    const top = camera.project(lh.x, topY, lh.z);
    if (base.behind || top.behind) return;
    const wBase = Math.max(2, 11 * base.scale), wTop = Math.max(1.4, 7 * top.scale);
    for (let i = 0; i < 5; i++) {
      const t0 = i / 5, t1 = (i + 1) / 5;
      const y0 = base.y + (top.y - base.y) * t0, y1 = base.y + (top.y - base.y) * t1;
      const w0 = wBase + (wTop - wBase) * t0, w1 = wBase + (wTop - wBase) * t1;
      polygon([
        { x: base.x - w0, y: y0 }, { x: base.x + w0, y: y0 },
        { x: top.x + w1, y: y1 }, { x: top.x - w1, y: y1 },
      ], i % 2 ? '#c8452c' : '#f4ead8');
    }
    ctx.fillStyle = '#33302e';
    ctx.beginPath();
    ctx.moveTo(top.x - wTop * 1.5, top.y);
    ctx.lineTo(top.x + wTop * 1.5, top.y);
    ctx.lineTo(top.x, top.y - wTop * 2.4);
    ctx.closePath(); ctx.fill();
    const lampY = top.y - wTop * 0.7;
    const glow = ctx.createRadialGradient(top.x, lampY, 0, top.x, lampY, Math.max(10, 26 * top.scale));
    glow.addColorStop(0, 'rgba(255,224,150,0.95)');
    glow.addColorStop(1, 'rgba(255,224,150,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(top.x, lampY, Math.max(10, 26 * top.scale), 0, Math.PI * 2); ctx.fill();
    if (light !== 'noon') {
      const ang = time * 0.5;
      ctx.fillStyle = 'rgba(255,232,170,0.16)';
      ctx.beginPath();
      ctx.moveTo(top.x, lampY);
      ctx.lineTo(top.x + Math.cos(ang) * W * 0.55, lampY + Math.sin(ang) * H * 0.16 - 26);
      ctx.lineTo(top.x + Math.cos(ang) * W * 0.55, lampY + Math.sin(ang) * H * 0.16 + 26);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawClouds(palette, camera, time) {
    const sorted = SCATTER.clouds
      .map((cloud) => {
        const x = cloud.x + ((time * cloud.drift) % 400);
        return { cloud, s: camera.project(x, cloud.y, cloud.z) };
      })
      .filter((c) => !c.s.behind && c.s.cz < 6800)
      .sort((a, b) => b.s.cz - a.s.cz);
    for (const { cloud, s } of sorted) {
      const w = cloud.s * s.scale;
      if (w < 14) continue;
      ctx.fillStyle = css(palette.cloud, 0.52);
      for (const [ox, oy, ow] of [[-0.42, 0.06, 0.55], [0, -0.1, 0.78], [0.44, 0.05, 0.58], [0.1, 0.12, 0.7]]) {
        ctx.beginPath();
        ctx.ellipse(s.x + ox * w, s.y + oy * w * 0.4, ow * w * 0.58, w * 0.21, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = css(mix(palette.cloud, palette.skyMid, 0.35), 0.5);
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + w * 0.1, w * 0.62, w * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRings(sortie, camera, time) {
    if (!sortie) return;
    const rings = sortie.rings;
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      const prev = i === 0 ? { x: 0, z: 380 } : rings[i - 1];
      let nx = ring.x - prev.x, nz = ring.z - prev.z;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      const rx = -nz, rz = nx;
      const active = i === sortie.nextRing;
      const pts = [];
      for (let k = 0; k <= 44; k++) {
        const a = (k / 44) * Math.PI * 2;
        const px = ring.x + rx * Math.cos(a) * RING_RADIUS;
        const pz = ring.z + rz * Math.cos(a) * RING_RADIUS;
        const py = ring.y + Math.sin(a) * RING_RADIUS;
        pts.push(camera.project(px, py, pz));
      }
      if (pts.some((pt) => pt.behind)) continue;
      const centre = camera.project(ring.x, ring.y, ring.z);
      if (centre.cz > 7000) continue;
      const pulse = active ? 1 + Math.sin(time * 3.4) * 0.06 : 1;
      const colour = ring.taken ? 'rgba(94,220,190,0.4)'
        : active ? 'rgba(255,190,64,0.98)' : 'rgba(110,220,225,0.55)';
      // Beacon column under the active ring so it reads from miles out.
      if (active) {
        const ground = camera.project(ring.x, Math.max(0, heightAt(ring.x, ring.z)), ring.z);
        const grad = ctx.createLinearGradient(centre.x, centre.y, ground.x, ground.y);
        grad.addColorStop(0, 'rgba(255,200,90,0.34)');
        grad.addColorStop(1, 'rgba(255,200,90,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(3, 9 * centre.scale);
        ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(ground.x, ground.y); ctx.stroke();
      }
      ctx.save();
      ctx.shadowColor = active ? 'rgba(255,176,40,0.95)' : 'rgba(80,200,210,0.6)';
      ctx.shadowBlur = active ? 26 : 10;
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(2.4, (active ? 5.4 : 3.4) * centre.scale * pulse);
      ctx.beginPath();
      pts.forEach((pt, k) => (k === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
      ctx.strokeStyle = ring.taken ? 'rgba(220,255,244,0.35)' : 'rgba(255,248,225,0.9)';
      ctx.lineWidth = Math.max(1, 1.7 * centre.scale);
      ctx.beginPath();
      pts.forEach((pt, k) => (k === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
      ctx.restore();
      // Orbiting mail-light orbs on the active ring.
      if (active) {
        for (let k = 0; k < 6; k++) {
          const a = time * 1.7 + (k / 6) * Math.PI * 2;
          const pt = camera.project(
            ring.x + rx * Math.cos(a) * RING_RADIUS,
            ring.y + Math.sin(a) * RING_RADIUS,
            ring.z + rz * Math.cos(a) * RING_RADIUS);
          if (pt.behind) continue;
          ctx.fillStyle = 'rgba(255,230,170,0.98)';
          ctx.beginPath(); ctx.arc(pt.x, pt.y, Math.max(2, 3.4 * pt.scale), 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  function drawShadow(p, camera) {
    const ground = Math.max(0, heightAt(p.x, p.z));
    const s = camera.project(p.x, ground + 0.6, p.z);
    if (s.behind) return;
    const alt = Math.max(0, p.y - ground);
    const w = (7.5 + alt * 0.03) * s.scale;
    ctx.fillStyle = `rgba(18,30,34,${Math.max(0.05, 0.34 - alt * 0.0008)})`;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, w, w * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // The mail plane from behind and above: cream fuselage, crimson-tipped
  // wings, spinning prop blur, mail sacks, gear, lit wingtips.
  function drawPlane(p, camera, time) {
    const s = camera.project(p.x, p.y, p.z);
    if (s.behind) return;
    const size = 15.5 * s.scale; // wingspan in px
    const buffetX = p.buffet ? Math.sin(time * 47) * 3 * p.buffet : 0;
    const buffetY = p.buffet ? Math.cos(time * 53) * 2.4 * p.buffet : 0;
    ctx.save();
    ctx.translate(s.x + buffetX, s.y + buffetY);
    ctx.rotate(-p.roll * 0.55);
    const u = size / 15.5; // one metre in px
    const wingY = -0.4 * u;

    // Prop blur ahead of the nose.
    const propR = 3.1 * u;
    ctx.fillStyle = 'rgba(240,238,230,0.16)';
    ctx.beginPath(); ctx.ellipse(0, -6.4 * u, propR, propR * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(250,248,240,0.4)';
    ctx.lineWidth = Math.max(1, 0.14 * u);
    ctx.beginPath(); ctx.ellipse(0, -6.4 * u, propR, propR * 0.24, 0, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 2; i++) {
      const a = p.propAngle + i * Math.PI / 2;
      ctx.strokeStyle = 'rgba(70,52,40,0.55)';
      ctx.lineWidth = Math.max(1.4, 0.3 * u);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * propR * 0.92, -6.4 * u + Math.sin(a) * propR * 0.22);
      ctx.lineTo(-Math.cos(a) * propR * 0.92, -6.4 * u - Math.sin(a) * propR * 0.22);
      ctx.stroke();
    }

    // Main wing with crimson tips and aileron lines.
    const wing = (side) => {
      polygon([
        { x: side * 0.7 * u, y: wingY - 1.5 * u },
        { x: side * 7.6 * u, y: wingY - 0.55 * u },
        { x: side * 7.75 * u, y: wingY + 0.75 * u },
        { x: side * 0.7 * u, y: wingY + 1.35 * u },
      ], '#f2e3c2');
      polygon([
        { x: side * 5.9 * u, y: wingY - 0.78 * u },
        { x: side * 7.6 * u, y: wingY - 0.55 * u },
        { x: side * 7.75 * u, y: wingY + 0.75 * u },
        { x: side * 5.9 * u, y: wingY + 0.95 * u },
      ], '#c8452c');
      ctx.strokeStyle = 'rgba(120,90,60,0.55)';
      ctx.lineWidth = Math.max(1, 0.09 * u);
      ctx.beginPath();
      ctx.moveTo(side * 2.2 * u, wingY + 0.95 * u);
      ctx.lineTo(side * 5.8 * u, wingY + 0.6 * u);
      ctx.stroke();
      if (p.flaps > 0) {
        polygon([
          { x: side * 0.9 * u, y: wingY + 1.3 * u },
          { x: side * 3.4 * u, y: wingY + 1.05 * u },
          { x: side * 3.4 * u, y: wingY + (1.5 + p.flaps * 0.35) * u },
          { x: side * 0.9 * u, y: wingY + (1.75 + p.flaps * 0.35) * u },
        ], '#d9c49a');
      }
      // Wingtip navigation light, blinking.
      const blink = (time * 1.4 + (side > 0 ? 0.5 : 0)) % 1 < 0.72;
      ctx.fillStyle = side < 0 ? (blink ? '#ff5040' : '#8a2a22') : (blink ? '#3fe08a' : '#1f7a4a');
      ctx.beginPath(); ctx.arc(side * 7.7 * u, wingY + 0.1 * u, Math.max(2, 0.3 * u), 0, Math.PI * 2); ctx.fill();
    };
    wing(-1); wing(1);

    // Wing lettering.
    ctx.fillStyle = 'rgba(46,92,104,0.85)';
    ctx.font = `800 ${Math.max(7, 1.15 * u)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.save(); ctx.translate(-3.6 * u, wingY + 0.12 * u); ctx.rotate(0.055); ctx.fillText('SKY', 0, 0); ctx.restore();
    ctx.save(); ctx.translate(3.6 * u, wingY + 0.12 * u); ctx.rotate(-0.055); ctx.fillText('POST', 0, 0); ctx.restore();

    // Fuselage: tapered body from tail to cowl, teal cheatline.
    const body = ctx.createLinearGradient(-1.3 * u, 0, 1.3 * u, 0);
    body.addColorStop(0, '#d8c49c'); body.addColorStop(0.42, '#f7ecd2');
    body.addColorStop(0.62, '#fbf3de'); body.addColorStop(1, '#cbb488');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -6.7 * u);
    ctx.bezierCurveTo(1.25 * u, -6.1 * u, 1.35 * u, -3.4 * u, 1.05 * u, -0.6 * u);
    ctx.bezierCurveTo(0.8 * u, 2.2 * u, 0.45 * u, 4.6 * u, 0.22 * u, 5.9 * u);
    ctx.lineTo(-0.22 * u, 5.9 * u);
    ctx.bezierCurveTo(-0.45 * u, 4.6 * u, -0.8 * u, 2.2 * u, -1.05 * u, -0.6 * u);
    ctx.bezierCurveTo(-1.35 * u, -3.4 * u, -1.25 * u, -6.1 * u, 0, -6.7 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2e6f7e';
    ctx.beginPath();
    ctx.ellipse(0, -3.1 * u, 1.24 * u, 0.5 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cowl and spinner.
    ctx.fillStyle = '#c8452c';
    ctx.beginPath(); ctx.ellipse(0, -6.15 * u, 1.02 * u, 0.78 * u, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f7ecd2';
    ctx.beginPath(); ctx.ellipse(0, -6.45 * u, 0.34 * u, 0.3 * u, 0, 0, Math.PI * 2); ctx.fill();
    // Canopy glass with a dawn glint.
    const glass = ctx.createLinearGradient(-0.8 * u, -3.4 * u, 0.8 * u, -0.6 * u);
    glass.addColorStop(0, '#7fb6c9'); glass.addColorStop(0.5, '#cfe9ef'); glass.addColorStop(1, '#4d8296');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -1.9 * u, 0.78 * u, 1.5 * u, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(70,60,48,0.7)';
    ctx.lineWidth = Math.max(1, 0.1 * u);
    ctx.beginPath(); ctx.moveTo(0, -3.35 * u); ctx.lineTo(0, -0.5 * u); ctx.stroke();
    // Mail sacks strapped behind the canopy.
    for (const side of [-1, 1]) {
      ctx.fillStyle = side < 0 ? '#a97c50' : '#b98a5c';
      ctx.beginPath(); ctx.ellipse(side * 0.95 * u, 1.5 * u, 0.55 * u, 0.95 * u, side * 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(90,62,38,0.8)';
      ctx.beginPath(); ctx.moveTo(side * 0.5 * u, 0.9 * u); ctx.lineTo(side * 1.4 * u, 2.1 * u); ctx.stroke();
    }
    // Tailplane and fin with the post horn mark.
    polygon([
      { x: -3.1 * u, y: 5.15 * u }, { x: 3.1 * u, y: 5.15 * u },
      { x: 2.7 * u, y: 6.25 * u }, { x: -2.7 * u, y: 6.25 * u },
    ], '#f2e3c2');
    polygon([
      { x: -3.1 * u, y: 5.15 * u }, { x: -2.1 * u, y: 5.15 * u },
      { x: -1.9 * u, y: 6.25 * u }, { x: -2.7 * u, y: 6.25 * u },
    ], '#c8452c');
    polygon([
      { x: 2.1 * u, y: 5.15 * u }, { x: 3.1 * u, y: 5.15 * u },
      { x: 2.7 * u, y: 6.25 * u }, { x: 1.9 * u, y: 6.25 * u },
    ], '#c8452c');
    ctx.fillStyle = '#c8452c';
    ctx.beginPath();
    ctx.moveTo(0, 3.4 * u);
    ctx.quadraticCurveTo(0.55 * u, 4.9 * u, 0.3 * u, 6.1 * u);
    ctx.lineTo(-0.3 * u, 6.1 * u);
    ctx.quadraticCurveTo(-0.55 * u, 4.9 * u, 0, 3.4 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f7ecd2';
    ctx.font = `800 ${Math.max(6, 0.85 * u)}px system-ui, sans-serif`;
    ctx.fillText('✉', 0, 5.15 * u);
    // Gear legs and spats when down.
    if (p.gearDown) {
      for (const side of [-1, 1]) {
        ctx.strokeStyle = '#5a5148';
        ctx.lineWidth = Math.max(1.6, 0.2 * u);
        ctx.beginPath();
        ctx.moveTo(side * 0.8 * u, 0.4 * u);
        ctx.lineTo(side * 1.75 * u, 2.1 * u);
        ctx.stroke();
        ctx.fillStyle = '#33302e';
        ctx.beginPath(); ctx.ellipse(side * 1.85 * u, 2.35 * u, 0.42 * u, 0.62 * u, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c8452c';
        ctx.beginPath(); ctx.ellipse(side * 1.85 * u, 2.2 * u, 0.34 * u, 0.4 * u, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // Cockpit foreground: cowl, prop arc, wing roots, windshield frame.
  // The lit instrument panel itself is drawn by hud.js.
  function drawCockpitFrame(p, time) {
    // Wing roots sweeping in from the lower corners.
    polygon([
      { x: -10, y: H * 0.86 }, { x: W * 0.3, y: H * 0.74 },
      { x: W * 0.34, y: H * 0.82 }, { x: -10, y: H },
    ], '#e9d7b4');
    polygon([
      { x: W + 10, y: H * 0.86 }, { x: W * 0.7, y: H * 0.74 },
      { x: W * 0.66, y: H * 0.82 }, { x: W + 10, y: H },
    ], '#e2cda6');
    // Engine cowl nose.
    const cowl = ctx.createLinearGradient(W * 0.38, 0, W * 0.62, 0);
    cowl.addColorStop(0, '#a83a26'); cowl.addColorStop(0.5, '#d1543a'); cowl.addColorStop(1, '#93331f');
    ctx.fillStyle = cowl;
    ctx.beginPath();
    ctx.moveTo(W * 0.4, H * 0.78);
    ctx.quadraticCurveTo(W * 0.5, H * 0.6, W * 0.6, H * 0.78);
    ctx.lineTo(W * 0.62, H * 0.86);
    ctx.lineTo(W * 0.38, H * 0.86);
    ctx.closePath(); ctx.fill();
    // Prop blur disc.
    ctx.fillStyle = 'rgba(242,240,232,0.13)';
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.68, W * 0.125, H * 0.155, 0, 0, Math.PI * 2); ctx.fill();
    const a = p.propAngle;
    ctx.strokeStyle = 'rgba(70,52,40,0.5)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(W / 2 + Math.cos(a) * W * 0.12, H * 0.68 + Math.sin(a) * H * 0.15);
    ctx.lineTo(W / 2 - Math.cos(a) * W * 0.12, H * 0.68 - Math.sin(a) * H * 0.15);
    ctx.stroke();
    // Windshield pillars and top frame.
    ctx.strokeStyle = 'rgba(38,34,32,0.92)';
    ctx.lineWidth = Math.max(10, W * 0.012);
    ctx.beginPath();
    ctx.moveTo(W * 0.06, H * 0.9); ctx.lineTo(W * 0.2, H * 0.06);
    ctx.moveTo(W * 0.94, H * 0.9); ctx.lineTo(W * 0.8, H * 0.06);
    ctx.moveTo(W * 0.2, H * 0.06); ctx.quadraticCurveTo(W / 2, -H * 0.03, W * 0.8, H * 0.06);
    ctx.stroke();
    ctx.lineWidth = Math.max(5, W * 0.005);
    ctx.beginPath(); ctx.moveTo(W / 2, H * 0.02); ctx.lineTo(W / 2, H * 0.3); ctx.stroke();
    void time;
  }

  function drawParticles(dt, camera) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
      pt.vy -= 6 * dt;
      const s = camera.project(pt.x, pt.y, pt.z);
      if (s.behind) continue;
      ctx.fillStyle = pt.colour;
      ctx.globalAlpha = Math.min(0.9, pt.life);
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(1.6, 2.6 * s.scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // One full scene. Returns the camera so the HUD can place its markers.
  function draw(state, dt) {
    const { plane: p, sortie, light, view, time, snap } = state;
    const palette = PALETTES[light] || PALETTES.dawn;
    const camera = makeCamera(p, view, dt, snap);
    drawSky(palette, light, camera, time);
    drawTerrain(palette, camera, time);
    drawRunway(palette, light, camera, time);
    drawObjects(palette, light, camera, time, p);
    drawShadow(p, camera);
    drawRings(sortie, camera, time);
    drawClouds(palette, camera, time);
    if (view === 'chase') drawPlane(p, camera, time);
    else drawCockpitFrame(p, time);
    drawParticles(dt, camera);
    // Gentle vignette to seat the instruments.
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vig.addColorStop(0, 'rgba(10,16,28,0)');
    vig.addColorStop(1, 'rgba(10,16,28,0.28)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    return camera;
  }

  return {
    resize, draw, spawnBurst,
    get width() { return W; },
    get height() { return H; },
    snapCamera() { cam.snapped = false; },
  };
}
