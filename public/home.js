// home.js — the front page: create a room or join one with a code.

const nameInput = document.getElementById("name");
const codeInput = document.getElementById("code");
const message = document.getElementById("message");

// Invite links look like /?code=KQXT, so fill the code in for them.
const params = new URLSearchParams(location.search);
codeInput.value = params.get("code") || "";
if (params.get("message")) showMessage(params.get("message"));
nameInput.focus();

function showMessage(text) {
  message.textContent = text;
  message.hidden = false;
}

// Asks the server to create or join a room, then goes to the room page.
async function enterRoom(path) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: nameInput.value }),
  });
  const data = await response.json();

  if (!response.ok) return showMessage(data.error);

  Tokens.save(data.code, data.token);
  location.href = "/rooms/" + data.code;
}

document.getElementById("create").addEventListener("click", () => {
  enterRoom("/rooms");
});

document.getElementById("join").addEventListener("click", () => {
  const code = codeInput.value.trim().toUpperCase();
  if (!code) return showMessage("Type the invite code your friend sent you.");
  enterRoom("/rooms/" + encodeURIComponent(code) + "/join");
});

codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.toUpperCase();
});

// Pressing Enter in the code box joins the room.
codeInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") document.getElementById("join").click();
});

// The pads on the controller play drums, just for fun.
document.querySelectorAll(".pad").forEach((pad) => {
  pad.addEventListener("click", () => {
    Drums.hit(pad.dataset.sound);
    pad.classList.add("lit");
    setTimeout(() => pad.classList.remove("lit"), 150);
  });
});
