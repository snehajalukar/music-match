require "securerandom"

# A Room is one game of Music Match: up to 6 players, one mood, one round.
#
# Every room goes through these stages, in order:
#
#   "lobby"    waiting for players; the host presses Start
#   "playing"  3 minutes to build a beat that fits the mood
#   "voting"   everyone listens to the beats and votes for their favorite
#   "results"  the votes are counted; the host can start another round
#
# All the game rules live in this file. If an action breaks a rule, the
# method raises a GameError with a friendly message for the player.
class Room
  class GameError < StandardError; end

  MAX_PLAYERS    = 6
  ROUND_SECONDS  = 3 * 60
  VOTING_SECONDS = 60
  IDLE_SECONDS   = 90  # a player whose browser hasn't checked in for this long has left

  MOODS = {
    "happy"  => "😄", "sad"    => "😢", "funny"  => "🤪", "bouncy" => "🦘",
    "spooky" => "👻", "chill"  => "😎", "angry"  => "😠", "dreamy" => "☁️",
    "epic"   => "⚔️", "sleepy" => "😴", "sneaky" => "🕵️", "party"  => "🎉"
  }

  # The drum sounds a beat may use. public/drums.js knows how to play each one.
  SOUNDS = %w[
    kick snare hihat openhat clap tom cowbell bass shaker rim zap bell
    moo quack boing airhorn burp whistle pop squeak boom wahwah
  ]
  MIN_LANES = 4   # a beat starts with 4 rows; "+ more rows" adds more,
  MAX_LANES = 12  # up to 12 (these must match public/studio.js)
  STEPS  = 16  # columns in the beat grid (one bar of 16th notes)
  MIN_BPM, MAX_BPM = 60, 180

  # Letters for invite codes. I and O are left out so nobody mixes them up with 1 and 0.
  CODE_LETTERS = ("A".."Z").to_a - %w[I O]

  # Each player has a public id (everyone sees it) and a secret token
  # (only their own browser knows it, and sends it to prove who they are).
  class Player
    attr_reader :id, :token, :name

    def initialize(name)
      @id = SecureRandom.hex(4)
      @token = SecureRandom.hex(16)
      @name = name
      seen!
    end

    def seen!
      @last_seen = Time.now
    end

    def idle?
      Time.now - @last_seen > IDLE_SECONDS
    end
  end

  attr_reader :code, :players, :stage, :mood

  def initialize(code)
    @code = code
    @players = []
    @stage = "lobby"
    reset_round
  end

  # The host is whoever has been in the room longest.
  # If they leave, the next person in line becomes the host.
  def host
    players.first
  end

  def empty?
    players.empty?
  end

  def player_with_token(token)
    players.find { |player| player.token == token }
  end

  # ---- Things players can do ------------------------------------------

  def add_player(name)
    name = name.to_s.strip[0, 20]
    raise GameError, "Please type your name." if name.empty?
    raise GameError, "This room is full (#{MAX_PLAYERS} players max)." if players.size >= MAX_PLAYERS
    raise GameError, "This game has already started. Try again after this round!" unless stage == "lobby"

    player = Player.new(name)
    players << player
    player
  end

  def start!(player)
    raise GameError, "Only the host can start the game." unless player == host
    raise GameError, "The game has already started." unless stage == "lobby"

    reset_round
    @mood = MOODS.keys.sample
    @ends_at = Time.now + ROUND_SECONDS
    @stage = "playing"
  end

  def save_beat(player, beat)
    raise GameError, "Time's up! Beats can't be changed now." unless stage == "playing"

    @beats[player.id] = clean_beat(beat)
  end

  # A player says they're finished (or changes their mind). When every
  # player is done, the round ends early instead of waiting for the timer.
  def set_done!(player, done)
    raise GameError, "The round isn't on right now." unless stage == "playing"

    if done
      @done << player.id unless @done.include?(player.id)
    else
      @done.delete(player.id)
    end
    tick!
  end

  def vote!(player, choice_id)
    raise GameError, "It's not time to vote." unless stage == "voting"
    raise GameError, "You can't vote for your own beat!" if choice_id == player.id
    raise GameError, "That player isn't in this room." unless players.any? { |p| p.id == choice_id }

    @votes[player.id] = choice_id
    tick!  # if that was the last vote, show the results right away
  end

  def play_again!(player)
    raise GameError, "Only the host can start a new round." unless player == host
    raise GameError, "This round isn't over yet." unless stage == "results"

    reset_round
    @stage = "lobby"
  end

  # ---- Time passing -----------------------------------------------------

  # Moves the game along as time passes. The server calls this on every
  # request, so the room never needs a background timer of its own.
  def tick!
    players.reject!(&:idle?)

    if stage == "playing" && (Time.now >= @ends_at || everyone_done?)
      start_voting
    elsif stage == "voting" && (Time.now >= @ends_at || everyone_voted?)
      @stage = "results"
    end
  end

  # ---- What each browser gets to see -----------------------------------

  def state_for(viewer)
    {
      code: code,
      stage: stage,
      mood: mood,
      mood_emoji: MOODS[mood],
      seconds_left: seconds_left,
      you: viewer.id,
      host_id: host.id,
      max_players: MAX_PLAYERS,
      players: players.map { |p| { id: p.id, name: p.name, done: @done.include?(p.id), has_voted: @votes.key?(p.id) } },
      your_beat: @beats[viewer.id],
      your_vote: @votes[viewer.id],
      # Beats stay secret while the round is on, so nobody can peek.
      beats: stage == "playing" ? {} : @beats.slice(*players.map(&:id)),
      results: stage == "results" ? results : nil
    }
  end

  private

  def reset_round
    @mood = nil
    @ends_at = nil
    @beats = {}  # player id => { "bpm" => 100, "grid" => [[...16 cells], ...4 lanes] }
    @votes = {}  # voter's player id => the player id they voted for
    @done = []   # ids of players who pressed "I'm done"
  end

  def start_voting
    if players.size < 2
      @stage = "results"  # nobody to vote against, so skip straight to the end
    else
      @stage = "voting"
      @ends_at = Time.now + VOTING_SECONDS
    end
  end

  def everyone_done?
    players.all? { |player| @done.include?(player.id) }
  end

  def everyone_voted?
    players.all? { |player| @votes.key?(player.id) }
  end

  def seconds_left
    return nil unless %w[playing voting].include?(stage)

    [(@ends_at - Time.now).ceil, 0].max
  end

  def results
    players
      .map { |p| { id: p.id, name: p.name, votes: @votes.values.count(p.id) } }
      .sort_by { |row| -row[:votes] }
  end

  # Never trust what a browser sends: keep only known sounds, in a grid
  # of exactly the right size, at a sensible tempo.
  def clean_beat(beat)
    beat = {} unless beat.is_a?(Hash)
    lanes = beat["grid"].is_a?(Array) ? beat["grid"] : []

    rows = lanes.size.clamp(MIN_LANES, MAX_LANES)
    grid = Array.new(rows) do |lane|
      row = lanes[lane].is_a?(Array) ? lanes[lane] : []
      Array.new(STEPS) { |step| SOUNDS.include?(row[step]) ? row[step] : nil }
    end

    { "bpm" => beat["bpm"].to_i.clamp(MIN_BPM, MAX_BPM), "grid" => grid }
  end
end
