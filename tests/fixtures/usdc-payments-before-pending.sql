-- Snapshot of the users and USDC tables at main 5181c66, before pending payments.
-- Keep the old constraints fixed so the upgrade test does not derive them from the new schema.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  auth_id TEXT NOT NULL UNIQUE,
  login TEXT,
  email TEXT,
  username TEXT UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  unit_price_cents INTEGER NOT NULL DEFAULT 500,
  stripe_key_enc TEXT,
  stripe_mode TEXT,
  threshold_reached_at BIGINT,
  sub_id TEXT,
  sub_status TEXT,
  sub_plan TEXT,
  sub_period_end BIGINT,
  sub_event_at BIGINT,
  created_at BIGINT NOT NULL
);

CREATE TABLE usdc_payments (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  address TEXT NOT NULL,
  network TEXT NOT NULL DEFAULT 'base',
  tx_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'verifying', 'confirmed', 'failed', 'expired')),
  amount_cents INTEGER,
  reason TEXT,
  supporter_name TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  visit_source TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  last_checked_at BIGINT,
  confirmed_at BIGINT,
  UNIQUE (creator_id, tx_hash)
);
CREATE INDEX usdc_payments_open ON usdc_payments(status, last_checked_at);
ALTER TABLE usdc_payments ENABLE ROW LEVEL SECURITY;
