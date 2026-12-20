// audio.js — every sound synthesised with WebAudio: the engine hum that
// follows the throttle, wind rush with speed, ring chimes, the stall
// horn, touchdown thump, splash and a gentle dawn plucked loop.

export function createAudio() {
  let ctx = null, master = null, muted = false;
  let engine = null, engineGain = null, windGain = null, windFilter = null;
  let musicTimer = 0, musicStep = 0;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitched by RPM.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    const oscA = ctx.createOscillator(); oscA.type = 'sawtooth'; oscA.frequency.value = 55;
    const oscB = ctx.createOscillator(); oscB.type = 'square'; oscB.frequency.value = 27.5;
    const gainB = ctx.createGain(); gainB.gain.value = 0.5;
    oscA.connect(filter); oscB.connect(gainB); gainB.connect(filter);
    filter.connect(engineGain); engineGain.connect(master);
    oscA.start(); oscB.start();
    engine = { oscA, oscB, filter };

    // Wind: looped noise through a bandpass that opens with speed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 600; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    noise.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.2, when = 0, slideTo = null) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, vol, freq, type = 'lowpass') {
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq;
    const gain = ctx.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start();
  }

  // Per-frame: engine pitch and wind follow the flight state; the dawn
  // loop plucks a pentatonic figure under everything, quietly.
  function update(p, flying, dt) {
    if (!ctx) return;
    const rpm = flying ? 0.25 + p.throttle * 0.95 : 0;
    const base = 42 + rpm * 78;
    engine.oscA.frequency.setTargetAtTime(base, ctx.currentTime, 0.08);
    engine.oscB.frequency.setTargetAtTime(base / 2, ctx.currentTime, 0.08);
    engine.filter.frequency.setTargetAtTime(300 + rpm * 900, ctx.currentTime, 0.1);
    engineGain.gain.setTargetAtTime(flying ? 0.05 + p.throttle * 0.075 : 0, ctx.currentTime, 0.12);
    windGain.gain.setTargetAtTime(flying ? Math.min(0.16, p.speed * 0.0022) : 0, ctx.currentTime, 0.15);
    windFilter.frequency.setTargetAtTime(400 + p.speed * 14, ctx.currentTime, 0.15);

    musicTimer -= dt;
    if (musicTimer <= 0) {
      musicTimer = 0.42;
      const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33];
      const pattern = [0, 2, 4, 3, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 3, 2];
      const note = scale[pattern[musicStep % pattern.length]];
      if (musicStep % 2 === 0) tone(note, 0.9, 'triangle', 0.045);
      if (musicStep % 16 === 0) tone(130.81, 2.4, 'sine', 0.05);
      musicStep += 1;
    }
  }

  return {
    ensure, update,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.85;
      return muted;
    },
    ring() { [880, 1108.7, 1318.5, 1760].forEach((f, i) => tone(f, 0.55, 'sine', 0.16, i * 0.07)); },
    clip() { noiseBurst(0.18, 0.25, 2600, 'bandpass'); tone(220, 0.25, 'square', 0.08, 0, 160); },
    stallHorn() { tone(740, 0.32, 'square', 0.07); },
    thump(hard) { noiseBurst(0.28, hard ? 0.5 : 0.3, 220); tone(72, 0.3, 'sine', 0.3, 0, 48); },
    splash() { noiseBurst(0.9, 0.4, 900); noiseBurst(0.5, 0.25, 2400, 'bandpass'); },
    crash() { noiseBurst(0.7, 0.55, 500); tone(90, 0.7, 'sawtooth', 0.2, 0, 40); },
    scrape() { noiseBurst(0.3, 0.3, 3200, 'bandpass'); },
    click() { tone(660, 0.07, 'triangle', 0.12); },
    fanfare() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.8, 'triangle', 0.14, i * 0.13)); },
    gear() { noiseBurst(0.12, 0.18, 700); tone(180, 0.15, 'square', 0.06, 0.05, 120); },
  };
}
