# Music Match — a tiny multiplayer beat-making game.
#
#   Start it:   bundle exec ruby app.rb
#   Then open:  http://localhost:4567
#
# The game rules live in lib/room.rb. This file only turns web requests
# into calls on Room objects and sends the answers back as JSON.
# Browsers ask for the latest room state once a second (see public/game.js).

require "sinatra"
require "json"
require_relative "lib/room"

# Every room lives in memory, keyed by its invite code (like "KQXT").
# Restarting the server clears them all, which is fine for a party game.
ROOMS = {}

# The server handles several requests at the same time, so we only let one
# request at a time touch ROOMS. LOCK.synchronize { ... } makes sure of that.
LOCK = Mutex.new

helpers do
  # The JSON the browser sent, e.g. {"name": "Sneha", "token": "..."}
  def body_params
    @body_params ||= JSON.parse(request.body.read)
  rescue JSON::ParserError
    @body_params = {}
  end

  def json(data)
    content_type :json
    data.to_json
  end

  # Runs one game action. If it breaks a rule (Room::GameError), the
  # browser gets status 422 and a friendly message instead of a crash.
  def game_action
    result = LOCK.synchronize do
      tidy_up_rooms
      yield
    end
    json(result)
  rescue Room::GameError => e
    halt 422, json(error: e.message)
  end

  # Let time pass in every room, and forget rooms that everyone has left.
  def tidy_up_rooms
    ROOMS.each_value(&:tick!)
    ROOMS.delete_if { |_code, room| room.empty? }
  end

  def new_room_code
    loop do
      code = Array.new(4) { Room::CODE_LETTERS.sample }.join
      return code unless ROOMS.key?(code)
    end
  end

  def find_room!
    ROOMS[params[:code].to_s.upcase] or
      raise Room::GameError, "We couldn't find a room with that code."
  end

  def find_player!(room)
    token = body_params["token"] || params[:token]
    room.player_with_token(token) or
      raise Room::GameError, "You're not in this room anymore."
  end
end

# ---- Pages ---------------------------------------------------------------

get "/" do
  erb :index
end

# Make beats alone, with no room or timer. It all runs in the browser.
get "/freeplay" do
  erb :freeplay
end

get "/rooms/:code" do
  @code = params[:code].upcase
  erb :room
end

# ---- Game actions (the browser calls these with fetch) ---------------------

post "/rooms" do
  game_action do
    room = Room.new(new_room_code)
    ROOMS[room.code] = room
    player = room.add_player(body_params["name"])
    { code: room.code, token: player.token }
  end
end

post "/rooms/:code/join" do
  game_action do
    room = find_room!
    player = room.add_player(body_params["name"])
    { code: room.code, token: player.token }
  end
end

get "/rooms/:code/state" do
  game_action do
    room = find_room!
    player = find_player!(room)
    player.seen!
    room.state_for(player)
  end
end

post "/rooms/:code/start" do
  game_action do
    room = find_room!
    room.start!(find_player!(room))
    { ok: true }
  end
end

post "/rooms/:code/beat" do
  game_action do
    room = find_room!
    room.save_beat(find_player!(room), body_params["beat"])
    { ok: true }
  end
end

post "/rooms/:code/done" do
  game_action do
    room = find_room!
    room.set_done!(find_player!(room), body_params["done"] == true)
    { ok: true }
  end
end

post "/rooms/:code/vote" do
  game_action do
    room = find_room!
    room.vote!(find_player!(room), body_params["player_id"])
    { ok: true }
  end
end

post "/rooms/:code/play_again" do
  game_action do
    room = find_room!
    room.play_again!(find_player!(room))
    { ok: true }
  end
end
