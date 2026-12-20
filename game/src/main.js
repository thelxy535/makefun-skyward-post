// main.js — Skyward Post game loop and screens: title with sortie select,
// the flight itself, pause and help, debriefs and the campaign tally,
// plus deterministic staged states for screenshots (?shot=cover|title|
// cockpit|debrief).

import { createRenderer } from './render.js';
import { drawHud, drawCockpitPanel, drawTitle, drawHelp, drawPause, drawDebrief, titleCardRects } from './hud.js';
import { freshPlane, stepPlane } from './plane.js';
import { MISSIONS, freshSortie, checkRing, objectiveLine, scoreSortie, debriefTitle, debriefLine } from './missions.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { heightAt } from './world.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

const game = {
  screen: 'title', // 'title' | 'fly' | 'debrief'
  paused: false, help: false,
  view: 'chase',
  missionIndex: 0, selected: 0,
  plane: freshPlane(),
  sortie: freshSortie(MISSIONS[0]),
  campaign: { total: 0, medals: [null, null, null], best: [0, 0, 0] },
  message: '', messageUntil: 0,
  time: 0, endingTimer: null, breakdown: null,
  stallHornAt: 0, shot: null,
};

function say(message, seconds = 2.6) {
  game.message = message;
  game.messageUntil = game.time + seconds;
}

function startSortie(index) {
  game.missionIndex = index;
  game.selected = index;
  game.plane = freshPlane();
  game.plane.fuel = MISSIONS[index].fuel;
  game.sortie = freshSortie(MISSIONS[index]);
  game.screen = 'fly';
  game.paused = false;
  game.help = false;
  game.view = 'chase';
  game.endingTimer = null;
  game.breakdown = null;
  game.fuelWarned = false;
  renderer.snapCamera();
  say(`${MISSIONS[index].name} — throttle up with W`, 3.4);
  statusEl.textContent = `${MISSIONS[index].name}. ${MISSIONS[index].brief}`;
}

function toTitle() {
  game.screen = 'title';
  game.paused = false;
  game.help = false;
  stageTitleFlight();
  renderer.snapCamera();
}

// The title backdrop: the mail plane circling the dawn bay, autopilot on.
function stageTitleFlight() {
  const p = game.plane;
  Object.assign(p, freshPlane());
  p.x = 760; p.y = 320; p.z = 1180;
  p.heading = -0.72; p.roll = -0.3; p.pitch = 0.03;
  p.speed = 52; p.throttle = 0.68; p.gearDown = false; p.fuel = 74;
  p.onGround = false; p.airborneOnce = true;
  game.sortie = freshSortie(MISSIONS[0]);
  game.sortie.nextRing = 1;
  game.sortie.rings[0].taken = true;
}

function finishSortie() {
  const breakdown = scoreSortie(game.sortie, game.plane);
  game.breakdown = breakdown;
  game.sortie.finished = true;
  const i = game.missionIndex;
  if (breakdown.total > game.campaign.best[i]) game.campaign.best[i] = breakdown.total;
  const medalRank = { bronze: 1, silver: 2, gold: 3 };
  if (breakdown.medal
    && (medalRank[breakdown.medal] > (medalRank[game.campaign.medals[i]] || 0))) {
    game.campaign.medals[i] = breakdown.medal;
  }
  game.campaign.total = game.campaign.best.reduce((a, b) => a + b, 0);
  game.screen = 'debrief';
  if (breakdown.complete) audio.fanfare();
  statusEl.textContent = `${debriefTitle(game.sortie, game.plane, breakdown)}. Score ${breakdown.total}.`;
}

function handleEvents(events) {
  const p = game.plane;
  for (const event of events) {
    if (event === 'liftoff') {
      say('Airborne — gear up with G, chase the golden ring');
      audio.click();
    } else if (event === 'touchdown') {
      const grade = p.touchdown.grade;
      say(grade === 'smooth' ? 'A greaser! Smooth touchdown'
        : grade === 'firm' ? 'Firm arrival — she is down'
          : 'Hard landing — check the damage', 3.2);
      audio.thump(grade === 'hard');
      renderer.spawnBurst(p.x, p.y - 1, p.z, 'rgba(226,204,168,0.9)', 30, 12);
    } else if (event === 'scrape') {
      say('You scraped the hillside — damage rising');
      audio.scrape();
      renderer.spawnBurst(p.x, p.y, p.z, 'rgba(255,180,90,0.95)', 18, 8);
    } else if (event === 'crash') {
      say('Down hard. The post can wait a day.', 4);
      audio.crash();
      renderer.spawnBurst(p.x, p.y + 2, p.z, 'rgba(150,130,110,0.95)', 46, 14);
      game.endingTimer = 1.6;
    } else if (event === 'ditch') {
      say('Down in the bay — the harbour launch is coming', 4);
      audio.splash();
      renderer.spawnBurst(p.x, 2, p.z, 'rgba(190,230,240,0.95)', 52, 13);
      game.endingTimer = 1.6;
    }
  }
}

function stepFlight(dt) {
  const p = game.plane;
  const sortie = game.sortie;
  const ctl = input.controls();
  const wheel = input.consumeWheel();
  if (wheel) p.throttle = Math.max(0, Math.min(1, p.throttle + wheel));
  const env = {
    wind: sortie.mission.wind,
    fuelBurn: sortie.mission.fuelBurn,
    time: game.time,
  };
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    handleEvents(stepPlane(p, ctl, env, dt / steps));
  }
  if (!p.onGround || p.speed > 12) sortie.time += dt;

  const ringEvent = checkRing(sortie, p);
  if (ringEvent?.kind === 'ring') {
    audio.ring();
    const ring = sortie.rings[sortie.nextRing - 1];
    renderer.spawnBurst(ring.x, ring.y, ring.z, 'rgba(255,214,110,0.98)', 40, 16);
    say(ringEvent.left > 0
      ? `Ring threaded — ${ringEvent.left} to go (+400)`
      : 'Every ring threaded — bring her home to the strip', 3);
  } else if (ringEvent?.kind === 'clip') {
    audio.clip();
    say('Clipped the rim — a little paint and pride lost', 2.6);
  }

  if (p.stalled && !p.onGround && game.time > game.stallHornAt) {
    audio.stallHorn();
    game.stallHornAt = game.time + 0.85;
  }
  if (p.fuel <= 0 && !p.onGround && !game.fuelWarned) {
    game.fuelWarned = true;
    say('Tank dry — glide her somewhere kind', 3.6);
  }

  const allRings = sortie.nextRing >= sortie.rings.length;
  if (game.endingTimer !== null) {
    game.endingTimer -= dt;
    if (game.endingTimer <= 0) finishSortie();
  } else if (p.outcome === 'stopped') {
    finishSortie();
  } else if (allRings && p.onGround && p.touchdown?.onStrip && p.speed < 4 && p.airborneOnce) {
    finishSortie();
  }
}

function onAction(code, event) {
  audio.ensure();
  if (code === 'KeyM') {
    say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.4);
    return;
  }
  if (game.help) {
    if (code === 'KeyH' || code === 'Escape' || code === 'Enter') game.help = false;
    return;
  }
  if (code === 'KeyH') { game.help = true; return; }

  if (game.screen === 'title') {
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
      game.selected = Number(code.slice(-1)) - 1;
      audio.click();
    } else if (code === 'ArrowLeft') game.selected = (game.selected + 2) % 3;
    else if (code === 'ArrowRight') game.selected = (game.selected + 1) % 3;
    else if (code === 'Enter' || code === 'Space') startSortie(game.selected);
    else if (code === 'PointerDown' && event) {
      const rects = titleCardRects(renderer.width, renderer.height);
      const hit = rects.findIndex((r) => event.clientX >= r.x && event.clientX <= r.x + r.w
        && event.clientY >= r.y && event.clientY <= r.y + r.h);
      if (hit >= 0) startSortie(hit);
    }
    return;
  }

  if (game.screen === 'debrief') {
    if (code === 'Enter') startSortie((game.missionIndex + 1) % 3);
    else if (code === 'KeyR') startSortie(game.missionIndex);
    else if (code === 'Escape') toTitle();
    return;
  }

  // Flying.
  if (code === 'KeyP' || code === 'Escape') { game.paused = !game.paused; return; }
  if (game.paused) {
    if (code === 'KeyR') startSortie(game.missionIndex);
    return;
  }
  if (code === 'KeyC') {
    game.view = game.view === 'chase' ? 'cockpit' : 'chase';
    renderer.snapCamera();
    say(game.view === 'cockpit' ? 'Cockpit — mind the gauges' : 'Chase view', 1.6);
  } else if (code === 'KeyF') {
    game.plane.flaps = (game.plane.flaps + 1) % 3;
    audio.gear();
    say(`Flaps ${['up', 'one notch', 'full'][game.plane.flaps]}`, 1.6);
  } else if (code === 'KeyG') {
    if (!game.plane.onGround) {
      game.plane.gearDown = !game.plane.gearDown;
      audio.gear();
      say(game.plane.gearDown ? 'Gear down — three greens' : 'Gear up', 1.6);
    }
  } else if (code === 'KeyR') {
    startSortie(game.missionIndex);
  }
}

const input = createInput(canvas, onAction);

// --- Deterministic staged states for screenshots -------------------------

function stageShot(name) {
  game.shot = name;
  const p = game.plane;
  if (name === 'title') {
    game.screen = 'title';
    game.selected = 0;
    game.campaign = { total: 0, medals: [null, null, null], best: [0, 0, 0] };
    stageTitleFlight();
    game.time = 12.4;
  } else if (name === 'cover') {
    game.screen = 'fly';
    game.missionIndex = 0;
    game.sortie = freshSortie(MISSIONS[0]);
    game.sortie.nextRing = 5;
    game.sortie.rings.forEach((r, i) => { r.taken = i < 5; });
    game.sortie.score = 2000;
    game.sortie.time = 148;
    Object.assign(p, freshPlane());
    p.x = -330; p.y = 238; p.z = 510;
    p.heading = 0.81; p.roll = 0.46; p.pitch = 0.04;
    p.speed = 54; p.throttle = 0.72; p.fuel = 68; p.damage = 6;
    p.gearDown = false; p.onGround = false; p.airborneOnce = true; p.vy = 3.2;
    game.view = 'chase';
    game.time = 21.7;
    say('Final ring — lined up for home', 99);
  } else if (name === 'cockpit') {
    game.screen = 'fly';
    game.missionIndex = 0;
    game.sortie = freshSortie(MISSIONS[0]);
    game.sortie.score = 0;
    game.sortie.time = 42;
    Object.assign(p, freshPlane());
    p.x = 120; p.y = 232; p.z = -420;
    p.heading = -0.223; p.roll = -0.18; p.pitch = -0.015;
    p.speed = 48; p.throttle = 0.58; p.fuel = 57; p.damage = 0;
    p.gearDown = true; p.flaps = 1; p.onGround = false; p.airborneOnce = true; p.vy = -1.4;
    game.view = 'cockpit';
    game.time = 9.3;
    say('Gear down, flaps one — ring over the harbour mouth', 99);
  } else if (name === 'debrief') {
    game.screen = 'debrief';
    game.missionIndex = 2;
    game.sortie = freshSortie(MISSIONS[2]);
    game.sortie.nextRing = game.sortie.rings.length;
    game.sortie.rings.forEach((r) => { r.taken = true; });
    game.sortie.score = 3200;
    game.sortie.time = 231;
    Object.assign(p, freshPlane());
    p.x = 0; p.y = 16.2; p.z = 130;
    p.heading = 0; p.roll = 0; p.pitch = 0;
    p.speed = 0; p.throttle = 0; p.fuel = 38; p.damage = 4;
    p.gearDown = true; p.flaps = 2; p.onGround = true; p.airborneOnce = true;
    p.touchdown = { grade: 'smooth', sink: 1.8, speed: 31, onStrip: true };
    p.outcome = 'stopped';
    game.breakdown = scoreSortie(game.sortie, p);
    game.campaign = { total: 9240, medals: ['gold', 'silver', 'gold'], best: [3600, 2980, 4420] };
    game.view = 'chase';
    game.time = 33.1;
  }
  renderer.snapCamera();
}

// --- Frame loop ------------------------------------------------------------

let lastStamp = performance.now();
function frame(stamp) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (stamp - lastStamp) / 1000));
  lastStamp = stamp;
  const ctx = canvas.getContext('2d');
  const W = renderer.width, H = renderer.height;
  const p = game.plane;

  if (!game.shot) {
    game.time += dt;
    if (game.screen === 'title') {
      // Autopilot circle over the bay behind the title cards.
      p.heading += dt * 0.055;
      p.x += Math.sin(p.heading) * p.speed * dt;
      p.z += -Math.cos(p.heading) * p.speed * dt;
      p.y = 265 + Math.sin(game.time * 0.4) * 14;
      p.propAngle += dt * 70;
      if (Math.hypot(p.x, p.z) > 2600) stageTitleFlight();
    } else if (game.screen === 'fly' && !game.paused && !game.help) {
      stepFlight(dt);
    }
    audio.update(p, game.screen === 'fly' && !game.paused, dt);
  }

  const light = game.screen === 'title' ? 'dawn' : game.sortie.mission.light;
  const camera = renderer.draw({
    plane: p, sortie: game.sortie, light,
    view: game.view, time: game.time, snap: Boolean(game.shot),
  }, game.shot ? 0 : dt);

  if (game.screen === 'title') {
    drawTitle(ctx, W, H, MISSIONS, game.campaign, game.selected, game.time);
  } else if (game.screen === 'fly') {
    if (game.view === 'cockpit') drawCockpitPanel(ctx, W, H, p, game.time);
    drawHud(ctx, W, H, {
      plane: p, sortie: game.sortie,
      objective: objectiveLine(game.sortie, p),
      time: game.time, view: game.view,
      message: game.message,
      messageAlpha: game.messageUntil - game.time,
    }, camera);
  } else if (game.screen === 'debrief' && game.breakdown) {
    drawDebrief(ctx, W, H, game.sortie, p, game.breakdown,
      debriefTitle(game.sortie, p, game.breakdown),
      debriefLine(game.sortie, p, game.breakdown),
      game.campaign.total);
  }
  if (game.paused && game.screen === 'fly') drawPause(ctx, W, H);
  if (game.help) drawHelp(ctx, W, H);
}

function boot() {
  renderer.resize();
  window.addEventListener('resize', () => renderer.resize());
  const shot = new URLSearchParams(window.location.search).get('shot');
  if (shot && ['cover', 'title', 'cockpit', 'debrief'].includes(shot)) stageShot(shot);
  else toTitle();
  requestAnimationFrame(frame);
}

// Debug hook for the interaction test: read state, stage sorties.
window.__game = {
  get screen() { return game.screen; },
  get plane() { return game.plane; },
  get sortie() { return game.sortie; },
  get view() { return game.view; },
  get paused() { return game.paused; },
  get help() { return game.help; },
  get campaign() { return game.campaign; },
  get breakdown() { return game.breakdown; },
  startSortie, stageShot, toTitle,
  heightAt,
  teleport(x, y, z, heading, speed) {
    const p = game.plane;
    p.x = x; p.y = y; p.z = z; p.heading = heading; p.speed = speed;
    p.onGround = false; p.airborneOnce = true; p.gearDown = false;
    renderer.snapCamera();
  },
};

boot();
