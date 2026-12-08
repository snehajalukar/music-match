# 🎵 Music Match

A tiny multiplayer party game. Everyone in a room gets the same random mood
("spooky", "bouncy", "sad"…) and has **3 minutes** to build a drum beat that fits it.
Then you listen to each other's beats and vote for the best one.

## Run it

You need Ruby 3.1 or newer.

```bash
bundle install
bundle exec ruby app.rb
```

Open <http://localhost:4567>. To try multiplayer by yourself, open a few browser
tabs. Each tab counts as a separate player.

To play with people on the same Wi-Fi, run `bundle exec ruby app.rb -o 0.0.0.0`
and send them `http://YOUR-COMPUTER'S-IP:4567`.

Run the tests with `bundle exec ruby test/room_test.rb`.

## How a game goes

1. Someone creates a room and gets a 4-letter invite code and an invite link.
2. Up to 6 people join. The first person in the room is the host 👑.
3. The host presses **Start game**. A random mood appears and a 3-minute timer starts.
4. Each player drags drums onto a grid (4 rows to start; **+ more rows** adds up to 12). You can change the tempo and press Play to hear your beat.
5. When time's up, everyone listens to the beats and votes. You can't vote for your own.
6. The votes are counted, and the host can start another round.

## Where things live

| File | What it does |
| --- | --- |
| `lib/room.rb` | **All the game rules.** Rooms, players, moods, timers, voting. Start reading here. |
| `app.rb` | The web server. Turns each URL into a call on a `Room` and sends back JSON. |
| `views/*.erb` | The HTML for the front page and the room page. |
| `public/game.js` | The room page. Asks the server for the state every second and draws the matching screen. |
| `public/studio.js` + `views/_studio.erb` | The beat-making grid, drum palette and Play/Tempo/Clear controls, shared by the game and freeplay. |
| `public/freeplay.js` | Freeplay (`/freeplay`): make beats alone with no timer. Your beat is saved in your browser. |
| `public/drums.js` | Every drum sound: its name, emoji, color, and how to make it with the Web Audio API (no audio files). Also loops beats. |
| `public/home.js` | The front page: create or join a room. |
| `public/style.css` | All the styling: the sketchbook look, the DJ controller, the game screens. |
| `public/fonts/` | The two hand-drawn fonts (Caveat and Patrick Hand, both free under the SIL Open Font License). |

## Easy things to change

- **Moods:** edit `MOODS` in `lib/room.rb`.
- **Round length or room size:** `ROUND_SECONDS`, `VOTING_SECONDS` and `MAX_PLAYERS` in `lib/room.rb`.
- **A new sound:** add an entry to `SOUNDS` in `public/drums.js` (label, emoji, color and
  a `play` recipe built from `tone` and `hiss`), then add its name to `SOUNDS` in
  `lib/room.rb` so the server accepts it. Restart the server.

## Good to know

- Rooms are kept in memory, so restarting the server clears them.
- Browsers check in with the server once a second (simple "polling"). That's
  plenty for a room of 6 and far easier to follow than WebSockets.
- A player whose page hasn't checked in for 90 seconds is treated as gone. If
  that was the host, the next player becomes host.

