// freeplay.js — make beats on your own: no room, no timer, no voting.
// Your beat is kept in this browser, so it's still here next time you visit.

const SAVE_KEY = "music-match:freeplay";

function loadBeat() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (saved && Array.isArray(saved.grid)) return saved;
  } catch (e) {
    // nothing saved yet, or the browser blocks storage
  }
  return Studio.emptyBeat();
}

function saveBeat(beat) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(beat));
  } catch (e) {
    // the browser blocks storage; the beat just won't be remembered
  }
}

Studio.start(loadBeat(), saveBeat, "music-match-freeplay");

// "Give me a mood" picks one of the game's moods, for inspiration.
// The moods come from Room::MOODS in lib/room.rb, via views/freeplay.erb.
const moods = JSON.parse(document.querySelector(".freeplay").dataset.moods);

document.getElementById("pick-mood").addEventListener("click", () => {
  const names = Object.keys(moods);
  const mood = names[Math.floor(Math.random() * names.length)];
  document.getElementById("freeplay-mood").textContent = `${mood} ${moods[mood]}`;
});
