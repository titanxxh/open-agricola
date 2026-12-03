-- ADR 0060: an ended game gets one public Replay package. NULL means the game uses the v1 Replay.
ALTER TABLE rooms ADD COLUMN replay_package_version INTEGER;
ALTER TABLE game_replays ADD COLUMN package_version INTEGER;

-- The previous release may start a waiting room that already locked a package
-- version; it does not know the column, so the header copies the lock itself.
CREATE FUNCTION copy_replay_package_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.package_version IS NULL THEN
    SELECT replay_package_version INTO NEW.package_version FROM rooms WHERE id = NEW.room_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER game_replays_package_version BEFORE INSERT ON game_replays
  FOR EACH ROW EXECUTE FUNCTION copy_replay_package_version();

CREATE TABLE replay_package_jobs (
  room_id TEXT PRIMARY KEY REFERENCES game_replays(room_id) ON DELETE CASCADE,
  package_version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'ready', 'failed')),
  -- Attempts started, including a running one.
  attempts INTEGER NOT NULL DEFAULT 0,
  queued_at BIGINT NOT NULL,
  -- A queued job may start from this time on.
  available_at BIGINT NOT NULL,
  -- The running attempt: a new claim id per attempt, the instance that runs it
  -- and its last sign of progress. Every write of an attempt checks its claim id.
  claim_id TEXT,
  claimed_by TEXT,
  heartbeat_at BIGINT,
  started_at BIGINT,
  finished_at BIGINT,
  last_error TEXT,
  CHECK ((status = 'running') = (claim_id IS NOT NULL))
);
CREATE INDEX idx_replay_package_jobs_open ON replay_package_jobs(available_at) WHERE status IN ('queued', 'running');

CREATE TABLE replay_packages (
  room_id TEXT PRIMARY KEY REFERENCES replay_package_jobs(room_id) ON DELETE CASCADE,
  package_version INTEGER NOT NULL,
  index_json TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE replay_package_segments (
  room_id TEXT NOT NULL REFERENCES replay_package_jobs(room_id) ON DELETE CASCADE,
  segment_no INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  payload_gzip BYTEA NOT NULL,
  PRIMARY KEY (room_id, segment_no)
);
-- The payload is already compressed.
ALTER TABLE replay_package_segments ALTER COLUMN payload_gzip SET STORAGE EXTERNAL;
