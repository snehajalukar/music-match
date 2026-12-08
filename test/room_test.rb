# Run with:  bundle exec ruby test/room_test.rb
require "minitest/autorun"
require_relative "../lib/room"

class RoomTest < Minitest::Test
  def setup
    @room = Room.new("ABCD")
    @host = @room.add_player("Sneha")
    @guest = @room.add_player("Sam")
  end

  def test_first_player_is_host
    assert_equal @host, @room.host
  end

  def test_room_holds_six_players_max
    %w[Three Four Five Six].each { |name| @room.add_player(name) }
    error = assert_raises(Room::GameError) { @room.add_player("Seven") }
    assert_match "full", error.message
  end

  def test_only_host_can_start
    assert_raises(Room::GameError) { @room.start!(@guest) }
    @room.start!(@host)
    assert_equal "playing", @room.stage
    assert Room::MOODS.key?(@room.mood)
  end

  def test_nobody_can_join_mid_game
    @room.start!(@host)
    assert_raises(Room::GameError) { @room.add_player("Late") }
  end

  def test_beats_are_cleaned_up
    @room.start!(@host)
    @room.save_beat(@host, { "bpm" => 999, "grid" => [["kick", "explosion", nil]] })
    beat = @room.state_for(@host)[:your_beat]

    assert_equal 180, beat["bpm"]
    assert_equal "kick", beat["grid"][0][0]
    assert_nil beat["grid"][0][1]
    assert_equal [Room::MIN_LANES, Room::STEPS], [beat["grid"].size, beat["grid"][0].size]
  end

  def test_beats_can_have_more_rows_up_to_a_limit
    @room.start!(@host)
    @room.save_beat(@host, { "bpm" => 100, "grid" => Array.new(6) { [] } })
    assert_equal 6, @room.state_for(@host)[:your_beat]["grid"].size

    @room.save_beat(@host, { "bpm" => 100, "grid" => Array.new(50) { [] } })
    assert_equal Room::MAX_LANES, @room.state_for(@host)[:your_beat]["grid"].size
  end

  def test_beats_stay_secret_during_the_round
    @room.start!(@host)
    @room.save_beat(@guest, { "bpm" => 100, "grid" => [] })
    assert_empty @room.state_for(@host)[:beats]
  end

  def test_round_ends_early_when_everyone_is_done
    @room.start!(@host)
    @room.set_done!(@host, true)
    assert_equal "playing", @room.stage  # Sam isn't done yet
    @room.set_done!(@guest, true)
    assert_equal "voting", @room.stage
  end

  def test_full_round
    @room.start!(@host)
    @room.instance_variable_set(:@ends_at, Time.now - 1) # pretend 3 minutes went by
    @room.tick!
    assert_equal "voting", @room.stage

    assert_raises(Room::GameError) { @room.vote!(@host, @host.id) } # no voting for yourself
    @room.vote!(@host, @guest.id)
    @room.vote!(@guest, @host.id)
    assert_equal "results", @room.stage

    @room.play_again!(@host)
    assert_equal "lobby", @room.stage
  end
end
