// Synthesize soft wind and bells locally, then position them in space.
export function createSceneAudio(context) {
  const effectsBus = context.createGain();
  effectsBus.gain.value = 10 ** (-18 / 20);
  effectsBus.connect(context.destination);
  const bank = {};
  const rate = 24000;
  for (const [key, duration] of [
    ['brush', 2.8],
    ['glitter', 2.3],
    ['bell', 3.4],
  ]) {
    const buffer = context.createBuffer(1, Math.ceil(duration * rate), rate);
    const channel = buffer.getChannelData(0);
    let soft = 0,
      breeze = 0;
    for (let i = 0; i < channel.length; i++) {
      const t = i / rate;
      if (key === 'brush') {
        soft += 0.22 * (Math.random() * 2 - 1 - soft);
        breeze += 0.025 * (soft - breeze);
        channel[i] = 0.31 * (soft - breeze) * (0.78 + 0.2 * Math.sin(t * 5));
      } else {
        const pitches = key === 'bell' ? [660, 988, 1318] : [1175, 1568, 1976, 2349];
        for (let k = 0; k < pitches.length; k++) {
          const a = t - k * 0.17;
          if (a < 0) continue;
          const phase = 2 * Math.PI * pitches[k] * a;
          channel[i] +=
            0.11 *
            (1 - Math.exp(-24 * a)) *
            Math.exp(-1.65 * a) *
            (Math.sin(phase) + 0.16 * Math.sin(phase * 2.01));
        }
      }
    }
    bank[key] = buffer;
  }
  function layer(key, from, to, level, start, length, rate = 1, delay = 0) {
    const buf = bank[key],
      now = context.currentTime + delay;
    const duration = Math.min(length, (buf.duration - start) / rate);
    if (duration <= 0.04) return;
    const src = context.createBufferSource(),
      gain = context.createGain(),
      pan = context.createPanner();
    src.buffer = buf;
    src.playbackRate.value = rate;
    pan.panningModel = 'HRTF';
    pan.refDistance = 1.6;
    pan.rolloffFactor = 0.45;
    [pan.positionX, pan.positionY, pan.positionZ].forEach((param, i) => {
      param.setValueAtTime(from[i], now);
      param.linearRampToValueAtTime(to[i], now + duration);
    });
    const attack = Math.min(0.23, duration * 0.28);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + attack);
    gain.gain.setTargetAtTime(0.00001, now + duration * 0.54, duration * 0.11);
    src.connect(gain);
    gain.connect(pan);
    pan.connect(effectsBus);
    src.start(now, start);
    src.stop(now + duration);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      pan.disconnect();
    };
  }
  const offsets = {
    enter: 0.12,
    cameraOn: 0.42,
    cameraOff: 0.82,
    guideOn: 0.54,
    guideOff: 0.91,
    show: 0.46,
    hide: 0.84,
    play: 0.21,
    pause: 1.03,
    focus: 0.33,
    blur: 0.89,
    grab: 0.57,
    release: 0.96,
  };
  function cue(name, pos = [0, 0, -1.5]) {
    if (name === 'burst' || name === 'gather') {
      const out = name === 'burst';
      for (const [i, outer] of [
        [-2.7, 0.6, 1.5],
        [2.6, 1.2, 1.2],
      ].entries()) {
        const from = out ? pos : outer,
          to = out ? outer : pos;
        layer('brush', from, to, 0.18, 0.18 + i * 0.53, out ? 1.45 : 1.17, out ? 1 : 0.89, i * 0.12);
        layer('bell', from, to, 0.15, 0.15 + i * 0.68, out ? 1.95 : 1.55, out ? 1.02 : 0.91, 0.12 + i * 0.18);
      }
    } else if (name in offsets) {
      layer('glitter', pos, pos, 0.13, offsets[name], name === 'enter' || name === 'focus' ? 1.05 : 0.61);
    }
  }
  let previous,
    lastSweep = -1;
  function frame(s) {
    if (previous) {
      if (s.burst !== previous.burst) cue(s.burst ? 'burst' : 'gather', s.tree);
      if (s.photo !== previous.photo)
        cue(s.photo ? 'focus' : 'blur', s.photo ? s.framePos : previous.framePos);
      if (s.grab !== previous.grab) cue(s.grab ? 'grab' : 'release', s.grab ? s.finger : previous.finger);
      const movingDust = s.grab && Math.hypot(...s.finger.map((x, i) => x - previous.finger[i])) > 0.012;
      const turn = s.angle - previous.angle,
        zoom = s.distance - previous.distance;
      if (
        context.currentTime > lastSweep + 0.44 &&
        (movingDust || Math.abs(turn) > 0.002 || Math.abs(zoom) > 0.009)
      ) {
        const from = movingDust ? previous.finger : s.tree,
          to = movingDust ? s.finger : [Math.sign(turn) * 1.5, 0.2, zoom < 0 ? -0.9 : -2];
        layer('brush', from, to, 0.14, 0.12 + Math.random() * 0.85, 0.87, 0.93);
        if (movingDust) layer('glitter', from, to, 0.065, 0.35 + Math.random() * 0.7, 0.81, 0.95, 0.06);
        lastSweep = context.currentTime;
      }
    }
    previous = s;
  }
  return { cue, frame };
}
