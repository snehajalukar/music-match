// game.js — runs the room page.
//
// Once a second we ask the server for the room's state, then show the screen
// that matches its stage: lobby → playing → voting → results.

const CODE = document.querySelector(".room").dataset.code;
const TOKEN = Tokens.load(CODE);

const LANES = 4;
const STEPS = 16;

// How each drum looks. The names match Room::SOUNDS in lib/room.rb.
const SOUNDS = {
  kick:    { label: "Kick",     emoji: "🥁", color: "#ff5d73" },
  snare:   { label: "Snare",    emoji: "💥", color: "#ffb84d" },
  hihat:   { label: "Hi-hat",   emoji: "✨", color: "#ffe66d" },
  openhat: { label: "Open hat", emoji: "🌟", color: "#9be564" },
  clap:    { label: "Clap",     emoji: "👏", color: "#4ecdc4" },
  tom:     { label: "Tom",      emoji: "🪘", color: "#6c8cff" },
  cowbell: { label: "Cowbell",  emoji: "🐄", color: "#c77dff" },
};

let current = null;        // the latest state from the server
let myBeat = emptyBeat();  // the beat this player is building
let selectedSound = null;  // for tap-to-place (phones can't drag and drop)
let draggedFrom = null;    // the grid square a drum is being dragged out of
let playingButton = null;  // whichever ▶ button is currently playing

// ---- Talking to the server ----------------------------------------------

async function send(action, data = {}) {
  const response = await fetch(`/rooms/${CODE}/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: TOKEN, ...data }),
  });
  if (!response.ok) {
    const { error } = await response.json();
    alert(error);
  }
}

async function poll() {
  try {
    const response = await fetch(`/rooms/${CODE}/state?token=${encodeURIComponent(TOKEN)}`);
    const data = await response.json();
    if (!response.ok) return leaveRoom(data.error);
    render(data);
  } catch (e) {
    // A network hiccup. We'll simply try again in a second.
  }
  setTimeout(poll, 1000);
}

function leaveRoom(reason) {
  location.href = "/?code=" + CODE + "&message=" + encodeURIComponent(reason);
}

// ---- Showing the right screen ---------------------------------------------

const screens = {
  lobby:   { enter: () => {},      update: updateLobby },
  playing: { enter: enterPlaying,  update: updatePlaying },
  voting:  { enter: enterVoting,   update: updateVoting },
  results: { enter: enterResults,  update: updateResults },
};

function render(state) {
  const stageChanged = !current || current.stage !== state.stage;
  current = state;

  if (stageChanged) {
    stopPlaying();
    document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== state.stage));
    screens[state.stage].enter(state);
  }
  screens[state.stage].update(state);

  document.querySelectorAll(".mood-word").forEach((el) => {
    el.textContent = state.mood ? `${state.mood} ${state.mood_emoji}` : "";
  });
}

// ---- 1. Lobby --------------------------------------------------------------

function updateLobby(state) {
  const amHost = state.you === state.host_id;

  document.getElementById("invite-link").value = `${location.origin}/?code=${state.code}`;
  document.getElementById("lobby-players").innerHTML =
    state.players.map((p) => `<li>${playerName(p, state)}</li>`).join("") +
    `<li class="muted">${state.players.length} / ${state.max_players} players</li>`;

  document.getElementById("start").hidden = !amHost;
  document.getElementById("waiting-for-host").hidden = amHost;
}

document.getElementById("start").addEventListener("click", () => send("start"));

document.getElementById("copy-link").addEventListener("click", (event) => {
  const link = document.getElementById("invite-link");
  link.select();
  navigator.clipboard?.writeText(link.value);
  event.target.textContent = "Copied!";
  setTimeout(() => (event.target.textContent = "Copy"), 1500);
});

// ---- 2. Playing -------------------------------------------------------------

function enterPlaying(state) {
  // If you refresh mid-round, the server gives your saved beat back.
  myBeat = state.your_beat || emptyBeat();
  selectedSound = null;

  const holder = document.getElementById("my-grid");
  holder.innerHTML = "";
  holder.appendChild(buildGrid(myBeat, true));
  buildPalette();

  document.getElementById("bpm").value = myBeat.bpm;
  document.getElementById("bpm-value").textContent = myBeat.bpm;
}

function updatePlaying(state) {
  const timer = document.getElementById("timer");
  timer.textContent = "⏱ " + clock(state.seconds_left);
  timer.classList.toggle("hurry", state.seconds_left <= 10);
}

function buildPalette() {
  const palette = document.getElementById("palette");
  palette.innerHTML = "";

  for (const [sound, look] of Object.entries(SOUNDS)) {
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

// Puts a sound (or null, to empty it) into one square of my grid.
function placeSound(cell, sound) {
  myBeat.grid[cell.dataset.lane][cell.dataset.step] = sound;
  paintCell(cell, sound);
  if (sound) Drums.hit(sound);
  send("beat", { beat: myBeat });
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
    if (!SOUNDS[sound]) return;
    // Dragging a drum from one square to another moves it.
    if (draggedFrom && draggedFrom !== cell) placeSound(draggedFrom, null);
    placeSound(cell, sound);
  });

  // Drums already on the grid can be dragged somewhere else.
  cell.addEventListener("dragstart", (event) => {
    const sound = myBeat.grid[cell.dataset.lane][cell.dataset.step];
    if (!sound) return event.preventDefault();
    event.dataTransfer.setData("text/plain", sound);
    draggedFrom = cell;
  });
  cell.addEventListener("dragend", () => (draggedFrom = null));

  cell.addEventListener("click", () => {
    const filled = myBeat.grid[cell.dataset.lane][cell.dataset.step];
    if (filled) placeSound(cell, null);
    else if (selectedSound) placeSound(cell, selectedSound);
  });
}

document.getElementById("play").addEventListener("click", (event) => {
  togglePlay(event.target, myBeat, document.querySelector("#my-grid .grid"));
});

document.getElementById("bpm").addEventListener("input", (event) => {
  myBeat.bpm = Number(event.target.value);
  document.getElementById("bpm-value").textContent = myBeat.bpm;
});
document.getElementById("bpm").addEventListener("change", () => send("beat", { beat: myBeat }));

document.getElementById("clear").addEventListener("click", () => {
  myBeat.grid = emptyBeat().grid;
  document.querySelectorAll("#my-grid .cell").forEach((cell) => paintCell(cell, null));
  send("beat", { beat: myBeat });
});

// ---- 3. Voting --------------------------------------------------------------

function enterVoting(state) {
  const cards = document.getElementById("vote-cards");
  cards.innerHTML = "";

  for (const player of state.players) {
    const card = beatCard(player, state);
    if (player.id !== state.you) {
      const vote = document.createElement("button");
      vote.className = "vote-button";
      vote.dataset.playerId = player.id;
      vote.textContent = "Vote for this one";
      vote.addEventListener("click", () => send("vote", { player_id: player.id }));
      card.appendChild(vote);
    }
    cards.appendChild(card);
  }
}

function updateVoting(state) {
  const voted = state.players.filter((p) => p.has_voted).length;
  document.getElementById("vote-timer").textContent = clock(state.seconds_left);
  document.getElementById("vote-count").textContent = `${voted} of ${state.players.length} have voted`;

  document.querySelectorAll(".vote-button").forEach((button) => {
    const chosen = button.dataset.playerId === state.your_vote;
    button.classList.toggle("chosen", chosen);
    button.textContent = chosen ? "✓ Your vote" : "Vote for this one";
  });
}

// ---- 4. Results -------------------------------------------------------------

function enterResults(state) {
  const top = state.results[0];
  const winners = state.results.filter((r) => r.votes === top.votes);
  const heading = document.getElementById("winner");

  if (state.results.length === 1) heading.textContent = "Nice solo jam! Here's your beat:";
  else if (top.votes === 0) heading.textContent = "No votes this round!";
  else if (winners.length > 1) heading.textContent = `🤝 It's a tie between ${winners.map((w) => w.name).join(" & ")}!`;
  else heading.textContent = `🏆 ${top.name} wins!`;

  const cards = document.getElementById("result-cards");
  cards.innerHTML = "";
  for (const row of state.results) {
    const card = beatCard(row, state);
    const votes = document.createElement("p");
    votes.className = "vote-total";
    votes.textContent = `${row.votes} vote${row.votes === 1 ? "" : "s"}`;
    card.appendChild(votes);
    cards.appendChild(card);
  }
}

function updateResults(state) {
  const amHost = state.you === state.host_id;
  document.getElementById("play-again").hidden = !amHost;
  document.getElementById("waiting-again").hidden = amHost;
}

document.getElementById("play-again").addEventListener("click", () => send("play_again"));

// ---- Pieces shared by several screens -----------------------------------------

function emptyBeat() {
  return {
    bpm: 100,
    grid: Array.from({ length: LANES }, () => Array(STEPS).fill(null)),
  };
}

// Draws a beat as a grid of squares. Only your own grid, while playing, is editable.
function buildGrid(beat, editable) {
  const grid = document.createElement("div");
  grid.className = editable ? "grid editable" : "grid small";

  for (let lane = 0; lane < LANES; lane++) {
    for (let step = 0; step < STEPS; step++) {
      const cell = document.createElement("div");
      cell.className = step % 4 === 0 ? "cell downbeat" : "cell";
      cell.dataset.lane = lane;
      cell.dataset.step = step;
      paintCell(cell, beat.grid[lane][step]);
      if (editable) {
        cell.draggable = true;
        makeCellEditable(cell);
      }
      grid.appendChild(cell);
    }
  }
  return grid;
}

function paintCell(cell, sound) {
  cell.textContent = sound ? SOUNDS[sound].emoji : "";
  cell.style.background = sound ? SOUNDS[sound].color : "";
  cell.title = sound ? SOUNDS[sound].label : "";
}

// A card with someone's name, their beat, and a button to hear it.
function beatCard(player, state) {
  const beat = state.beats[player.id] || emptyBeat();
  const card = document.createElement("div");
  card.className = "beat-card";

  const title = document.createElement("h3");
  title.innerHTML = playerName(player, state);
  card.appendChild(title);

  const grid = buildGrid(beat, false);
  card.appendChild(grid);

  const listen = document.createElement("button");
  listen.className = "secondary";
  listen.dataset.label = `▶ Listen (${beat.bpm} BPM)`;
  listen.textContent = listen.dataset.label;
  listen.addEventListener("click", () => togglePlay(listen, beat, grid));
  card.appendChild(listen);

  return card;
}

function togglePlay(button, beat, gridElement) {
  const wasPlaying = playingButton === button;
  stopPlaying();
  if (wasPlaying) return;

  playingButton = button;
  button.textContent = "■ Stop";
  Drums.play(beat, (step) => {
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

function playerName(player, state) {
  let name = escapeHtml(player.name);
  if (player.id === state.host_id) name += " 👑";
  if (player.id === state.you) name += ' <span class="muted">(you)</span>';
  return name;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function clock(seconds) {
  const s = Math.max(0, seconds || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ---- Off we go ----------------------------------------------------------------

if (TOKEN) poll();
else location.href = "/?code=" + CODE; // no token in this tab yet: go pick a name first
