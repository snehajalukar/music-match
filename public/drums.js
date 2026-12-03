// drums.js — makes every drum sound from scratch with the Web Audio API,
// so the game needs no audio files. It can also loop a whole beat.

const Drums = (() => {
  let ac = null;        // the AudioContext, created the first time it's needed
  let noise = null;     // one second of white noise, shared by the noisy drums
  let loopTimer = null;
  let onStep = null;

  // Browsers only allow sound after someone clicks, so we start audio lazily.
  function audio() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    if (ac.state === "suspended") ac.resume();
    return ac;
  }

  // A volume that starts at `volume` and fades to silence over `length` seconds.
  function fade(time, volume, length) {
    const gain = ac.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + length);
    gain.connect(ac.destination);
    return gain;
  }

  // A pitched note that can slide from one pitch to another (kicks, toms).
  function tone(time, { wave = "sine", from, to = from, volume, length }) {
    const osc = ac.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, time);
    osc.frequency.exponentialRampToValueAtTime(to, time + length);
    osc.connect(fade(time, volume, length));
    osc.start(time);
    osc.stop(time + length);
  }

  // A short burst of filtered noise (snares, hi-hats, claps).
  function hiss(time, { filter, freq, volume, length }) {
    const source = ac.createBufferSource();
    source.buffer = noise;
    const shaper = ac.createBiquadFilter();
    shaper.type = filter;
    shaper.frequency.value = freq;
    source.connect(shaper);
    shaper.connect(fade(time, volume, length));
    source.start(time);
    source.stop(time + length);
  }

  // One recipe per sound. These names match Room::SOUNDS in lib/room.rb.
  const RECIPES = {
    kick: (t) => tone(t, { from: 150, to: 40, volume: 1, length: 0.45 }),
    snare: (t) => {
      hiss(t, { filter: "highpass", freq: 1500, volume: 0.5, length: 0.2 });
      tone(t, { wave: "triangle", from: 200, to: 150, volume: 0.4, length: 0.1 });
    },
    hihat: (t) => hiss(t, { filter: "highpass", freq: 7000, volume: 0.3, length: 0.05 }),
    openhat: (t) => hiss(t, { filter: "highpass", freq: 7000, volume: 0.25, length: 0.35 }),
    clap: (t) => {
      // a clap is a few very quick bursts, like several hands at once
      hiss(t, { filter: "bandpass", freq: 1500, volume: 0.6, length: 0.02 });
      hiss(t + 0.012, { filter: "bandpass", freq: 1500, volume: 0.6, length: 0.02 });
      hiss(t + 0.024, { filter: "bandpass", freq: 1500, volume: 0.6, length: 0.18 });
    },
    tom: (t) => tone(t, { from: 220, to: 110, volume: 0.8, length: 0.3 }),
    cowbell: (t) => {
      tone(t, { wave: "square", from: 560, volume: 0.12, length: 0.3 });
      tone(t, { wave: "square", from: 845, volume: 0.12, length: 0.3 });
    },
  };

  // Play one sound right now (used when you pick or drop a drum).
  function hit(sound) {
    audio();
    RECIPES[sound](ac.currentTime);
  }

  // Loop a beat: { bpm: 100, grid: [[sound or null, ...16], ...4 lanes] }.
  // Changes to `beat` are heard right away, because we read it on every step.
  // `stepCallback(step)` is told which column is playing, so it can be lit up.
  function play(beat, stepCallback) {
    stop();
    audio();
    onStep = stepCallback;
    let step = 0;

    function tick() {
      const time = ac.currentTime + 0.01;
      for (const lane of beat.grid) {
        if (lane[step]) RECIPES[lane[step]](time);
      }
      if (onStep) onStep(step);
      step = (step + 1) % beat.grid[0].length;
      const msPerStep = 60000 / beat.bpm / 4; // 4 steps per beat (16th notes)
      loopTimer = setTimeout(tick, msPerStep);
    }

    tick();
  }

  function stop() {
    clearTimeout(loopTimer);
    loopTimer = null;
    if (onStep) onStep(-1); // -1 means "nothing is playing"
    onStep = null;
  }

  return { hit, play, stop };
})();
