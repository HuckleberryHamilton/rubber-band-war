CREATE TABLE IF NOT EXISTS duel_rooms (
  code text PRIMARY KEY,
  body jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS duel_sessions (
  token text PRIMARY KEY,
  player_id text NOT NULL,
  code text,
  body jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS duel_rooms_updated_at ON duel_rooms (updated_at);
CREATE INDEX IF NOT EXISTS duel_sessions_code ON duel_sessions (code);
