// studio.js — the beat-making grid, shared by the game and freeplay.
//
// Both pages include views/_studio.erb (the palette, grid and controls).
// A page calls Studio.start(beat, onChange) to fill them in; onChange(beat)
// is called after every edit so the page can save the beat however it likes.

const Studio = (() => {
  const MIN_LANES = 4;   // a beat starts with 4 rows...
  const MAX_LANES = 12;  // ..."+ more rows" adds more, up to 12 (must match lib/room.rb)
  const STEPS = 16;      // columns: one bar of 16th notes

  let beat = emptyBeat();      // the beat being edited
  let onChange = () => {};
  let selectedSound = null;    // for tap-to-place (phones can't drag and drop)
  let draggedFrom = null;      // the grid square a drum is being dragged out of
  let playingButton = null;    // whichever ▶ button is currently playing
  let downloadName = "music-match";

  function emptyBeat() {
    return {
      bpm: 100,
      grid: Array.from({ length: MIN_LANES }, () => Array(STEPS).fill(null)),
    };
  }

  // Copies a beat into a tidy grid (4 to 12 rows of exactly 16 steps), so a
  // beat saved by an older version of the game still opens.
  function fitToGrid(oldBeat) {
    const oldGrid = Array.isArray(oldBeat.grid) ? oldBeat.grid : [];
    const rows = Math.min(Math.max(oldGrid.length, MIN_LANES), MAX_LANES);
    return {
      bpm: oldBeat.bpm || 100,
      grid: Array.from({ length: rows }, (_, lane) =>
        Array.from({ length: STEPS }, (_, step) => (oldGrid[lane] || [])[step] || null)
      ),
    };
  }

  // Shows `startingBeat` in the editable grid on this page.
  // `name` becomes the downloaded file's name, e.g. "music-match-sleepy".
  function start(startingBeat, changeCallback, name = "music-match") {
    downloadName = name;
    stopPlaying();
    beat = fitToGrid(startingBeat);
    onChange = changeCallback;
    selectedSound = null;

    const holder = document.getElementById("my-grid");
    holder.innerHTML = "";
    holder.appendChild(buildGrid(beat, true));
    buildPalette();

    document.getElementById("bpm").value = beat.bpm;
    document.getElementById("bpm-value").textContent = beat.bpm;
    updateAddRowButton();
  }

  function changed() {
    onChange(beat);
  }

  // ---- The palette of drums --------------------------------------------

  function buildPalette() {
    const palette = document.getElementById("palette");
    palette.innerHTML = "";

    for (const [sound, look] of Object.entries(Drums.SOUNDS)) {
      const tile = document.createElement("div");
      tile.className = "drum-tile";
      tile.draggable = true;
      tile.style.background = look.color;
      tile.textContent = `${look.emoji} ${look.label}`;

      tile.addEventListener("dragstart", (event) => {
        event.dataTransfer.setData("text/plain", sound);
        draggedFrom = null;
      });

      // Tapping a drum plays it and selects it for tap-to-place.
      tile.addEventListener("click", () => {
        Drums.hit(sound);
        selectedSound = selectedSound === sound ? null : sound;
        palette.querySelectorAll(".drum-tile").forEach((t) => t.classList.remove("selected"));
        if (selectedSound) tile.classList.add("selected");
      });

      palette.appendChild(tile);
    }
  }

  // ---- The grid ----------------------------------------------------------

  // Draws a beat as a grid of squares. Only the studio's own grid is editable;
  // the small grids on the voting and results screens are just for looking at.
  function buildGrid(beatToShow, editable) {
    if (!editable) beatToShow = fitToGrid(beatToShow);
    const grid = document.createElement("div");
    grid.className = editable ? "grid editable" : "grid small";
    beatToShow.grid.forEach((row, lane) => addRowOfCells(grid, lane, row, editable));
    return grid;
  }

  // Adds one row of 16 squares to the bottom of a grid on screen.
  function addRowOfCells(grid, lane, row, editable) {
    for (let step = 0; step < STEPS; step++) {
      const cell = document.createElement("div");
      cell.className = step % 4 === 0 ? "cell downbeat" : "cell";
      cell.dataset.lane = lane;
      cell.dataset.step = step;
      paintCell(cell, row[step]);
      if (editable) {
        // Only filled squares can be dragged. If empty ones could too, Safari
        // would treat a slightly wobbly tap as a drag, and the tap would be lost.
        cell.draggable = Boolean(row[step]);
        makeCellEditable(cell);
      }
      grid.appendChild(cell);
    }
  }

  function paintCell(cell, sound) {
    const look = Drums.SOUNDS[sound]; // undefined for an empty square
    cell.textContent = look ? look.emoji : "";
    cell.style.background = look ? look.color : "";
    cell.title = look ? look.label : "";
  }

  // Puts a sound (or null, to empty it) into one square of the grid.
  function placeSound(cell, sound) {
    beat.grid[cell.dataset.lane][cell.dataset.step] = sound;
    paintCell(cell, sound);
    cell.draggable = Boolean(sound);
    if (sound) Drums.hit(sound);
    changed();
  }

  function soundAt(cell) {
    return beat.grid[cell.dataset.lane][cell.dataset.step];
  }

  function makeCellEditable(cell) {
    cell.addEventListener("dragover", (event) => {
      event.preventDefault(); // this is what allows dropping here
      cell.classList.add("drop-target");
    });
    cell.addEventListener("dragleave", () => cell.classList.remove("drop-target"));

    cell.addEventListener("drop", (event) => {
      event.preventDefault();
      cell.classList.remove("drop-target");
      const sound = event.dataTransfer.getData("text/plain");
      if (!Drums.SOUNDS[sound]) return;
      // Dragging a drum from one square to another moves it.
      if (draggedFrom && draggedFrom !== cell) placeSound(draggedFrom, null);
      placeSound(cell, sound);
    });

    // Drums already on the grid can be dragged somewhere else.
    cell.addEventListener("dragstart", (event) => {
      if (!soundAt(cell)) return event.preventDefault();
      event.dataTransfer.setData("text/plain", soundAt(cell));
      draggedFrom = cell;
    });
    cell.addEventListener("dragend", () => (draggedFrom = null));

    cell.addEventListener("click", () => {
      if (soundAt(cell)) placeSound(cell, null);
      else if (selectedSound) placeSound(cell, selectedSound);
    });
  }

  // ---- Playing beats -------------------------------------------------------

  // Starts or stops a ▶ button's beat, lighting up its grid as it plays.
  function togglePlay(button, beatToPlay, gridElement) {
    const wasPlaying = playingButton === button;
    stopPlaying();
    if (wasPlaying) return;

    playingButton = button;
    button.textContent = "■ Stop";
    Drums.play(beatToPlay, (step) => {
      gridElement.querySelectorAll(".cell").forEach((cell) => {
        cell.classList.toggle("now", Number(cell.dataset.step) === step);
      });
    });
  }

  function stopPlaying() {
    Drums.stop();
    if (playingButton) playingButton.textContent = playingButton.dataset.label;
    playingButton = null;
  }

  // ---- Downloading -------------------------------------------------------------

  // Saves about `seconds` of a beat as a .wav file. `button` shows progress.
  async function download(beatToSave, seconds, name, button) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Making file…";
    try {
      const file = await Drums.renderWav(beatToSave, seconds);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = fileName(name) + ".wav";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  // "Music Match Sleepy!" becomes "music-match-sleepy"
  function fileName(text) {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "music-match";
  }

  // ---- The controls under the grid (Play, Tempo, Clear, Download) -----------

  document.getElementById("play").addEventListener("click", (event) => {
    togglePlay(event.target, beat, document.querySelector("#my-grid .grid"));
  });

  document.getElementById("bpm").addEventListener("input", (event) => {
    beat.bpm = Number(event.target.value);
    document.getElementById("bpm-value").textContent = beat.bpm;
  });
  document.getElementById("bpm").addEventListener("change", changed);

  // "+ more rows" adds an empty row to the bottom of the grid.
  document.getElementById("add-row").addEventListener("click", () => {
    if (beat.grid.length >= MAX_LANES) return;
    const newRow = Array(STEPS).fill(null);
    beat.grid.push(newRow);
    addRowOfCells(document.querySelector("#my-grid .grid"), beat.grid.length - 1, newRow, true);
    updateAddRowButton();
    changed();
  });

  function updateAddRowButton() {
    const button = document.getElementById("add-row");
    const full = beat.grid.length >= MAX_LANES;
    button.disabled = full;
    button.textContent = full ? "Max rows" : "+ more rows";
  }

  document.getElementById("clear").addEventListener("click", () => {
    // Empty every square, but keep the same number of rows that are on screen.
    beat.grid = beat.grid.map((row) => row.map(() => null));
    document.querySelectorAll("#my-grid .cell").forEach((cell) => {
      paintCell(cell, null);
      cell.draggable = false;
    });
    changed();
  });

  document.getElementById("download").addEventListener("click", (event) => {
    download(beat, 30, downloadName, event.target);
  });

  return { emptyBeat, start, buildGrid, togglePlay, stopPlaying, download };
})();
