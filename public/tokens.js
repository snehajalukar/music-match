// tokens.js — remembers this browser tab's secret player token for a room.
//
// We use sessionStorage, which is separate for every tab. That means you can
// open 4 tabs and play as 4 different people, which is handy for testing.

const Tokens = (() => {
  const backup = {}; // used if the browser blocks sessionStorage

  function save(code, token) {
    backup[code] = token;
    try { sessionStorage.setItem("music-match:" + code, token); } catch (e) {}
  }

  function load(code) {
    try { return sessionStorage.getItem("music-match:" + code) || backup[code]; }
    catch (e) { return backup[code]; }
  }

  return { save, load };
})();
