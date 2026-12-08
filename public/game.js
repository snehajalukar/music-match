// game.js — runs the room page.
//
// Once a second we ask the server for the room's state, then show the screen
// that matches its stage: lobby → playing → voting → results.

const CODE = document.querySelector(".room").dataset.code;
const TOKEN = Tokens.load(CODE);

// The beat grid itself lives in studio.js; this file handles the multiplayer parts.
let current = null; // the latest state from the server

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
    Studio.stopPlaying();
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
  // Every edit is sent to the server, so others see it at voting time.
  Studio.start(state.your_beat || Studio.emptyBeat(), (beat) => send("beat", { beat }), `music-match-${state.mood}`);
}

function updatePlaying(state) {
  const timer = document.getElementById("timer");
  timer.textContent = "⏱ " + clock(state.seconds_left);
  timer.classList.toggle("hurry", state.seconds_left <= 10);

  // The "I'm done" button, and how many players are finished.
  const me = state.players.find((p) => p.id === state.you);
  const doneCount = state.players.filter((p) => p.done).length;
  document.getElementById("done").textContent = me.done ? "↩ Keep editing" : "✓ I'm done";
  document.getElementById("done-status").textContent = `${doneCount}/${state.players.length} done`;
}

document.getElementById("done").addEventListener("click", () => {
  const me = current.players.find((p) => p.id === current.you);
  send("done", { done: !me.done });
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

    // Anyone can download any beat once the round is over (if it has notes).
    const beat = state.beats[row.id] || Studio.emptyBeat();
    if (beat.grid.flat().some(Boolean)) {
      const save = document.createElement("button");
      save.className = "secondary";
      save.textContent = "⬇ Download (30 sec)";
      save.addEventListener("click", () =>
        Studio.download(beat, 30, `music-match-${state.mood}-${row.name}`, save));
      card.appendChild(save);
    }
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

// A card with someone's name, their beat, and a button to hear it.
function beatCard(player, state) {
  const beat = state.beats[player.id] || Studio.emptyBeat();
  const card = document.createElement("div");
  card.className = "beat-card";

  const title = document.createElement("h3");
  title.innerHTML = playerName(player, state);
  card.appendChild(title);

  const grid = Studio.buildGrid(beat, false);
  card.appendChild(grid);

  const listen = document.createElement("button");
  listen.className = "secondary";
  listen.dataset.label = `▶ Listen (${beat.bpm} BPM)`;
  listen.textContent = listen.dataset.label;
  listen.addEventListener("click", () => Studio.togglePlay(listen, beat, grid));
  card.appendChild(listen);

  return card;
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
