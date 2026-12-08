// drums.js — every drum sound, made from scratch with the Web Audio API,
// so the game needs no audio files. It can also loop a whole beat.
//
// To add a sound: add an entry to SOUNDS below, then add its name to
// Room::SOUNDS in lib/room.rb (the server only accepts sounds it knows).

const Drums = (() => {
  let ac = null;        // the AudioContext the recipes play into (the speakers, or a file being made)
  let noise = null;     // one second of white noise, shared by the noisy drums
  let loopTimer = null;
  let onStep = null;

  // Browsers only allow sound after someone clicks, so we start audio lazily.
  function audio() {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    makeNoise(ac);
    addLimiter(ac);
    if (ac.state === "suspended") ac.resume();
    return ac;
  }

  // Every sound goes through one "soft limiter". Quiet sounds pass through
  // almost unchanged; when loud sounds pile up (a kick, an 808 and a boom all
  // at once), the peaks get rounded off smoothly instead of crackling.
  function addLimiter(context) {
    if (context.limiter) return;
    context.limiter = context.createGain();
    context.limiter.gain.value = 0.4; // turn everything down first...

    const roundOff = context.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1; // from -1 to 1
      curve[i] = Math.tanh(2.5 * x);              // ...then round off the peaks
    }
    roundOff.curve = curve;

    context.limiter.connect(roundOff);
    roundOff.connect(context.destination);
  }

  function makeNoise(context) {
    if (noise) return;
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  // A volume that starts at `volume` and fades to silence over `length` seconds.
  // `hold` (0 to 1) keeps it at full volume for that part of the time first.
  function fade(time, volume, length, hold = 0) {
    const gain = ac.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.setValueAtTime(volume, time + length * hold);
    gain.gain.exponentialRampToValueAtTime(0.001, time + length);
    gain.connect(ac.limiter);
    return gain;
  }

  // A pitched note that can slide from one pitch to another (kicks, toms, bass).
  // wave can be "sine" (smooth), "triangle", "square" (buzzy) or "sawtooth" (buzzier).
  function tone(time, { wave = "sine", from, to = from, volume, length, hold = 0 }) {
    const osc = ac.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, time);
    osc.frequency.exponentialRampToValueAtTime(to, time + length);
    osc.connect(fade(time, volume, length, hold));
    osc.start(time);
    osc.stop(time + length);
  }

  // A short burst of filtered noise (snares, hi-hats, claps, shakers).
  // filter "highpass" keeps the hiss, "lowpass" the rumble, "bandpass" the middle.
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

  // A buzzy note through a filter that slides open or shut. A sliding filter
  // is what makes sounds voice-like: "mooo", "quack", "wah".
  function buzz(time, { from, to = from, filterFrom, filterTo = filterFrom, volume, length, hold = 0 }) {
    const osc = ac.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(from, time);
    osc.frequency.exponentialRampToValueAtTime(to, time + length);

    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 8; // a sharp peak at the cutoff sounds more like a mouth
    filter.frequency.setValueAtTime(filterFrom, time);
    filter.frequency.exponentialRampToValueAtTime(filterTo, time + length);

    osc.connect(filter);
    filter.connect(fade(time, volume, length, hold));
    osc.start(time);
    osc.stop(time + length);
  }

  // Every sound: how it looks on screen, and how to play it at time `t`.
  // The order here is the order of the drum tiles in the palette.
  const SOUNDS = {
    kick: {
      label: "Kick", emoji: "🥁", color: "#ff5d73",
      play: (t) => tone(t, { from: 150, to: 40, volume: 1, length: 0.45 }),
    },
    snare: {
      label: "Snare", emoji: "💥", color: "#ffb84d",
      play: (t) => {
        hiss(t, { filter: "highpass", freq: 1500, volume: 0.5, length: 0.2 });
        tone(t, { wave: "triangle", from: 200, to: 150, volume: 0.4, length: 0.1 });
      },
    },
    hihat: {
      label: "Hi-hat", emoji: "✨", color: "#ffe66d",
      play: (t) => hiss(t, { filter: "highpass", freq: 7000, volume: 0.3, length: 0.05 }),
    },
    openhat: {
      label: "Open hat", emoji: "🌟", color: "#9be564",
      play: (t) => hiss(t, { filter: "highpass", freq: 7000, volume: 0.25, length: 0.35 }),
    },
    clap: {
      label: "Clap", emoji: "👏", color: "#4ecdc4",
      play: (t) => {
        // a clap is a few very quick bursts, like several hands at once
        hiss(t, { filter: "bandpass", freq: 1500, volume: 0.6, length: 0.02 });
        hiss(t + 0.012, { filter: "bandpass", freq: 1500, volume: 0.6, length: 0.02 });
        hiss(t + 0.024, { filter: "bandpass", freq: 1500, volume: 0.6, length: 0.18 });
      },
    },
    tom: {
      label: "Tom", emoji: "🪘", color: "#6c8cff",
      play: (t) => tone(t, { from: 220, to: 110, volume: 0.8, length: 0.3 }),
    },
    cowbell: {
      label: "Cowbell", emoji: "🐄", color: "#c77dff",
      play: (t) => {
        tone(t, { wave: "square", from: 560, volume: 0.12, length: 0.3 });
        tone(t, { wave: "square", from: 845, volume: 0.12, length: 0.3 });
      },
    },
    bass: {
      // a long, low hum, like the bass drum on an 808 drum machine
      label: "808 bass", emoji: "🔊", color: "#ff70a6",
      play: (t) => tone(t, { from: 65, to: 50, volume: 1, length: 0.9 }),
    },
    shaker: {
      label: "Shaker", emoji: "🧂", color: "#ffd6a5",
      play: (t) => hiss(t, { filter: "highpass", freq: 5000, volume: 0.25, length: 0.09 }),
    },
    rim: {
      // a sharp "tock", like hitting the metal rim of a snare
      label: "Rim", emoji: "🪵", color: "#d4a373",
      play: (t) => {
        tone(t, { wave: "square", from: 1700, volume: 0.12, length: 0.03 });
        hiss(t, { filter: "bandpass", freq: 2500, volume: 0.4, length: 0.03 });
      },
    },
    zap: {
      // a laser "pew": a buzzy note sliding quickly from high to low
      label: "Zap", emoji: "⚡", color: "#48cae4",
      play: (t) => tone(t, { wave: "sawtooth", from: 1500, to: 100, volume: 0.15, length: 0.2 }),
    },
    bell: {
      // two pure notes together ring like a little bell
      label: "Bell", emoji: "🔔", color: "#cdb4db",
      play: (t) => {
        tone(t, { from: 1320, volume: 0.25, length: 0.8 });
        tone(t, { from: 1980, volume: 0.1, length: 0.6 });
      },
    },

    // ---- The silly ones ----
    moo: {
      // a low buzz with the filter opening up: "mmmOOOO"
      label: "Moo", emoji: "🐮", color: "#c9e4de",
      play: (t) => buzz(t, { from: 150, to: 115, filterFrom: 300, filterTo: 1100, volume: 0.6, length: 1, hold: 0.7 }),
    },
    quack: {
      label: "Quack", emoji: "🦆", color: "#fcd5ce",
      play: (t) => buzz(t, { from: 560, to: 420, filterFrom: 1900, filterTo: 900, volume: 0.45, length: 0.18, hold: 0.5 }),
    },
    boing: {
      label: "Boing", emoji: "🪀", color: "#b5ead7",
      play: (t) => tone(t, { wave: "triangle", from: 100, to: 500, volume: 0.6, length: 0.3 }),
    },
    airhorn: {
      // two clashing buzzy notes held long: the party air horn
      label: "Air horn", emoji: "📯", color: "#ff9b85",
      play: (t) => {
        buzz(t, { from: 466, filterFrom: 3000, volume: 0.3, length: 0.7, hold: 0.8 });
        buzz(t, { from: 587, filterFrom: 3000, volume: 0.3, length: 0.7, hold: 0.8 });
      },
    },
    burp: {
      label: "Burp", emoji: "🥤", color: "#d8e2dc",
      play: (t) => buzz(t, { from: 95, to: 70, filterFrom: 600, filterTo: 250, volume: 0.8, length: 0.45, hold: 0.4 }),
    },
    whistle: {
      // a slide whistle zooming up
      label: "Whistle", emoji: "🌬️", color: "#a0c4ff",
      play: (t) => tone(t, { from: 600, to: 1800, volume: 0.25, length: 0.5, hold: 0.6 }),
    },
    pop: {
      label: "Pop", emoji: "🫧", color: "#bdb2ff",
      play: (t) => tone(t, { from: 300, to: 1500, volume: 0.6, length: 0.06 }),
    },
    squeak: {
      label: "Squeak", emoji: "🐭", color: "#ffc6ff",
      play: (t) => tone(t, { from: 1800, to: 2600, volume: 0.25, length: 0.12, hold: 0.5 }),
    },
    boom: {
      // a deep rumble plus a falling low note: an explosion
      label: "Boom", emoji: "💣", color: "#adb5bd",
      play: (t) => {
        hiss(t, { filter: "lowpass", freq: 150, volume: 1, length: 1.2 });
        tone(t, { from: 70, to: 30, volume: 0.8, length: 0.8 });
      },
    },
    wahwah: {
      // the "sad trombone": two drooping notes, "wah... wahhh"
      label: "Wah-wah", emoji: "🎺", color: "#f9c74f",
      play: (t) => {
        buzz(t, { from: 311, to: 294, filterFrom: 1500, filterTo: 400, volume: 0.4, length: 0.4, hold: 0.5 });
        buzz(t + 0.4, { from: 277, to: 247, filterFrom: 1500, filterTo: 300, volume: 0.4, length: 0.8, hold: 0.5 });
      },
    },
  };

  // Play one sound right now (used when you pick or drop a drum).
  function hit(sound) {
    audio();
    if (SOUNDS[sound]) SOUNDS[sound].play(ac.currentTime);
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
        const sound = SOUNDS[lane[step]];
        if (sound) sound.play(time);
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

  // ---- Downloading a beat as a .wav file ------------------------------------

  // Plays a beat on repeat for about `seconds` into a file instead of the
  // speakers. It always ends on a whole loop, plus a moment for the last
  // sounds to ring out. Returns the file as a Blob, ready to download.
  async function renderWav(beat, seconds) {
    const sampleRate = 44100;
    const steps = beat.grid[0].length;
    const stepSeconds = 60 / beat.bpm / 4;
    const loopSeconds = steps * stepSeconds;
    const loops = Math.max(1, Math.round(seconds / loopSeconds));
    const totalSeconds = loops * loopSeconds + 1;

    // An OfflineAudioContext works like the speakers, but records instead,
    // as fast as the computer can go. The recipes play into whatever `ac` is,
    // so we point `ac` at the recorder while we schedule every note.
    const recorder = new OfflineAudioContext(1, Math.ceil(totalSeconds * sampleRate), sampleRate);
    makeNoise(recorder);
    addLimiter(recorder);
    const speakers = ac;
    ac = recorder;
    for (let loop = 0; loop < loops; loop++) {
      for (let step = 0; step < steps; step++) {
        const time = (loop * steps + step) * stepSeconds;
        for (const lane of beat.grid) {
          const sound = SOUNDS[lane[step]];
          if (sound) sound.play(time);
        }
      }
    }
    ac = speakers;

    const recording = await recorder.startRendering();
    return wavFile(recording);
  }

  // Packs recorded audio into the .wav format: a 44-byte header describing
  // the audio, then every sample as a 16-bit number.
  function wavFile(recording) {
    const samples = recording.getChannelData(0);
    const bytes = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const writeText = (offset, text) =>
      [...text].forEach((char, i) => bytes.setUint8(offset + i, char.charCodeAt(0)));

    writeText(0, "RIFF");
    bytes.setUint32(4, 36 + samples.length * 2, true);
    writeText(8, "WAVE");
    writeText(12, "fmt ");
    bytes.setUint32(16, 16, true);                        // size of this format section
    bytes.setUint16(20, 1, true);                         // plain, uncompressed audio
    bytes.setUint16(22, 1, true);                         // 1 channel (mono)
    bytes.setUint32(24, recording.sampleRate, true);
    bytes.setUint32(28, recording.sampleRate * 2, true);  // bytes per second
    bytes.setUint16(32, 2, true);                         // bytes per sample
    bytes.setUint16(34, 16, true);                        // bits per sample
    writeText(36, "data");
    bytes.setUint32(40, samples.length * 2, true);

    samples.forEach((sample, i) => {
      const clipped = Math.max(-1, Math.min(1, sample)); // keep loud moments from wrapping around
      bytes.setInt16(44 + i * 2, clipped * 0x7fff, true);
    });
    return new Blob([bytes], { type: "audio/wav" });
  }

  return { SOUNDS, hit, play, stop, renderWav };
})();
