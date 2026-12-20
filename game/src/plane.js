// plane.js — the little mail plane and her flight model: throttle, pitch,
// banked turns, stall and buffet, flaps and gear drag, ground roll,
// touchdown grading and the ways a sortie can end badly.

import { heightAt, onRunway, WORLD } from './world.js';

export const KNOTS = 1.94384; // m/s -> knots for the tapes
export const FEET = 3.28084;  // metres -> feet for the altimeter

export function freshPlane() {
  return {
    x: WORLD.runway.x, y: WORLD.runway.elevation + 2.2, z: 380,
    heading: 0, pitch: 0, roll: 0, // radians; heading 0 = north
    speed: 0, vy: 0, throttle: 0,
    fuel: 100, damage: 0,
    gearDown: true, flaps: 0, // flaps 0, 1, 2
    onGround: true, airborneOnce: false, stalled: false,
    propAngle: 0, buffet: 0, scrapeCooldown: 0,
    outcome: null, // 'landed' | 'crashed' | 'ditched' | 'stopped'
    touchdown: null, // { grade, sink, speed }
  };
}

export function stallSpeed(p) { return p.flaps > 0 ? 21 - p.flaps * 2 : 24; }
export function headingDeg(p) { return ((p.heading * 180 / Math.PI) % 360 + 360) % 360; }
export function altitudeFt(p) { return Math.max(0, p.y) * FEET; }
export function airspeedKt(p) { return p.speed * KNOTS; }

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// One physics step. `ctl` carries the pilot's inputs for this frame and
// `env` the mission weather. Returns events the caller turns into sound
// and messages: 'liftoff', 'touchdown', 'crash', 'ditch', 'scrape'.
export function stepPlane(p, ctl, env, dt) {
  const events = [];
  if (p.outcome === 'crashed' || p.outcome === 'ditched') return events;

  // Throttle lever: W/S or Shift/Ctrl nudge it, the wheel sets it.
  p.throttle = clamp(p.throttle + ctl.throttleRate * dt, 0, 1);
  if (p.fuel <= 0) p.throttle = 0;
  p.fuel = Math.max(0, p.fuel - dt * (0.16 + 1.05 * p.throttle * p.throttle) * env.fuelBurn);

  const gust = env.wind * Math.sin(env.time * 0.9 + p.x * 0.001)
    + env.wind * 0.6 * Math.sin(env.time * 2.3 + p.z * 0.0013);

  if (p.onGround) {
    const drag = 0.012 * p.speed + (ctl.brake ? 7.5 : 0) + p.flaps * 0.35;
    p.speed = Math.max(0, p.speed + (p.throttle * 13.5 - drag) * dt);
    // Nose-wheel steering, stronger as the roll builds.
    p.heading += ctl.rudder * dt * clamp(p.speed / 16, 0, 1) * 0.55;
    p.heading += ctl.roll * dt * clamp(p.speed / 30, 0, 0.6) * 0.4;
    p.roll += ((ctl.roll * 0.05) - p.roll) * Math.min(1, dt * 5);
    p.pitch += ((ctl.pitch > 0.25 && p.speed > stallSpeed(p) ? 0.16 : 0) - p.pitch) * Math.min(1, dt * 4);
    moveForward(p, dt, gust * 0.15);
    const ground = Math.max(heightAt(p.x, p.z), 0);
    p.y = ground + 2.2;
    p.vy = 0;
    const liftReady = p.speed > stallSpeed(p) + 4;
    if (liftReady && (ctl.pitch > 0.2 || p.speed > 44)) {
      p.onGround = false;
      p.airborneOnce = true;
      p.pitch = Math.max(p.pitch, 0.14);
      p.vy = 2.5;
      events.push('liftoff');
    } else if (!onRunway(p.x, p.z, 26) && heightAt(p.x, p.z) < 1 && p.speed > 6) {
      p.outcome = 'ditched'; p.speed = 0; events.push('ditch');
    } else if (p.speed < 0.4 && p.airborneOnce && p.throttle < 0.05) {
      p.outcome = 'stopped';
    }
  } else {
    // Airborne: pitch and roll chase the stick, bank makes the turn.
    const authority = clamp(p.speed / 30, 0.35, 1.25);
    const targetPitch = ctl.pitch * 0.42 * authority;
    p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 3.2);
    const targetRoll = ctl.roll * 1.12 + gust * 0.035;
    p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.1);
    p.heading += (9.81 * Math.tan(clamp(p.roll, -1.2, 1.2)) / Math.max(16, p.speed)) * dt;
    p.heading += ctl.rudder * dt * 0.22;

    const flapDrag = p.flaps * 1.5, gearDrag = p.gearDown ? 1.1 : 0;
    const thrust = p.throttle * 16.5;
    const drag = 0.0042 * p.speed * p.speed + flapDrag + gearDrag;
    p.speed = clamp(p.speed + (thrust - drag - 9.81 * Math.sin(p.pitch)) * dt, 0, 92);

    p.stalled = p.speed < stallSpeed(p);
    if (p.stalled) {
      p.buffet = Math.min(1, p.buffet + dt * 3);
      p.pitch -= dt * 0.55; // the nose drops through the buffet
    } else {
      p.buffet = Math.max(0, p.buffet - dt * 4);
    }
    const liftSink = p.stalled ? -(stallSpeed(p) - p.speed) * 0.55 : 0;
    const groundEffect = p.y - heightAt(p.x, p.z) < 14 ? 0.7 : 0;
    p.vy = p.speed * Math.sin(p.pitch) * 1.0 + liftSink + groundEffect
      - Math.abs(Math.sin(p.roll)) * 2.2;
    moveForward(p, dt, gust);
    p.y += p.vy * dt;

    const terrain = heightAt(p.x, p.z);
    const floor = Math.max(terrain, 0) + 2.2;
    if (p.y <= floor) {
      p.y = floor;
      landOrCrash(p, terrain, events);
    } else if (p.y < terrain + 7 && p.scrapeCooldown <= 0 && terrain > 4) {
      p.damage = Math.min(100, p.damage + 9);
      p.scrapeCooldown = 1.2;
      events.push('scrape');
    }
  }

  p.scrapeCooldown = Math.max(0, p.scrapeCooldown - dt);
  p.propAngle += dt * (6 + p.throttle * 90 + p.speed * 0.4);
  if (p.damage >= 100 && !p.outcome) {
    p.outcome = heightAt(p.x, p.z) < 0 ? 'ditched' : 'crashed';
    events.push(p.outcome === 'ditched' ? 'ditch' : 'crash');
  }
  return events;
}

function moveForward(p, dt, lateralWind) {
  const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
  const rx = Math.cos(p.heading), rz = Math.sin(p.heading);
  p.x += (fx * p.speed + rx * lateralWind) * dt;
  p.z += (fz * p.speed + rz * lateralWind) * dt;
  // Soft world edge: a gentle headwind wall far out over the sea.
  const d = Math.hypot(p.x, p.z);
  if (d > 5200) { p.x *= 5200 / d; p.z *= 5200 / d; }
}

// Touchdown: grade it, or end the sortie in the sea / on the hillside.
function landOrCrash(p, terrain, events) {
  const sink = -p.vy;
  const overStrip = onRunway(p.x, p.z, 10);
  if (terrain < 0.5 && !overStrip) {
    p.outcome = 'ditched'; p.speed = 0; p.vy = 0;
    events.push('ditch');
    return;
  }
  const aligned = Math.abs(Math.sin(p.heading)) < 0.45;
  const gentle = sink < 5.2 && Math.abs(p.roll) < 0.42 && p.speed < 58;
  if (!p.gearDown || !gentle || (terrain > 30 && sink > 3)) {
    p.outcome = 'crashed';
    p.damage = Math.min(100, p.damage + 55 + sink * 6);
    p.speed = 0; p.vy = 0;
    events.push('crash');
    return;
  }
  let grade = 'smooth';
  if (sink > 3.4 || Math.abs(p.roll) > 0.24) grade = 'firm';
  if (sink > 4.4) grade = 'hard';
  if (grade === 'hard') p.damage = Math.min(100, p.damage + 14);
  p.touchdown = { grade, sink, speed: p.speed, onStrip: overStrip && aligned };
  p.onGround = true;
  p.vy = 0;
  p.pitch = 0;
  p.roll = 0;
  events.push('touchdown');
}
