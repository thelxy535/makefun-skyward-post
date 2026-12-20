// input.js — keyboard and mouse for the pilot: stick, throttle, rudder,
// flaps, gear and brake, plus the screen keys. Held keys are polled each
// frame; one-shot keys are queued as actions for the main loop.

export function createInput(canvas, onAction) {
  const held = new Set();
  const mouse = { down: false, x: 0.5, y: 0.5, wheel: 0 };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyF', 'KeyG', 'KeyB',
    'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  ]);

  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    onAction(e.code);
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointerdown', (e) => {
    mouse.down = true;
    mouse.x = e.clientX / window.innerWidth;
    mouse.y = e.clientY / window.innerHeight;
    onAction('PointerDown', e);
  });
  window.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX / window.innerWidth;
    mouse.y = e.clientY / window.innerHeight;
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    mouse.wheel += e.deltaY < 0 ? 0.06 : -0.06;
  }, { passive: false });

  const has = (...codes) => codes.some((c) => held.has(c));

  // The pilot's controls for one frame, each in [-1, 1] unless noted.
  function controls() {
    let pitch = 0, roll = 0, rudder = 0, throttleRate = 0;
    if (has('ArrowUp')) pitch -= 1;    // push: nose down
    if (has('ArrowDown')) pitch += 1;  // pull: nose up
    if (has('ArrowLeft', 'KeyA')) roll -= 1;
    if (has('ArrowRight', 'KeyD')) roll += 1;
    if (has('KeyQ')) rudder -= 1;
    if (has('KeyE')) rudder += 1;
    if (has('KeyW', 'ShiftLeft', 'ShiftRight')) throttleRate += 0.55;
    if (has('KeyS', 'ControlLeft', 'ControlRight')) throttleRate -= 0.55;
    if (mouse.down) {
      // Hold the mouse to steer: offset from centre is the stick.
      roll += Math.max(-1, Math.min(1, (mouse.x - 0.5) * 2.6));
      pitch += Math.max(-1, Math.min(1, (mouse.y - 0.5) * 2.6));
    }
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      rudder, throttleRate,
      brake: has('KeyB', 'Space'),
      wheel: mouse.wheel,
    };
  }

  function consumeWheel() {
    const w = mouse.wheel;
    mouse.wheel = 0;
    return w;
  }

  return { controls, consumeWheel, mouse, held };
}

export const HELP_LINES = [
  ['W / S or Shift / Ctrl', 'throttle up / down (mouse wheel too)'],
  ['↓ / ↑  (pull / push)', 'pitch — climb and descend'],
  ['A / D or ← / →', 'bank left / right to turn'],
  ['Q / E', 'rudder — steer on the ground, slip in the air'],
  ['Hold mouse', 'steer with the mouse'],
  ['F', 'flaps — slower stall, more drag'],
  ['G', 'landing gear up / down'],
  ['B or Space', 'wheel brake on the ground'],
  ['C', 'cockpit / chase camera'],
  ['P or Esc', 'pause'],
  ['H', 'this help'],
  ['M', 'mute'],
  ['R', 'restart the sortie'],
];
