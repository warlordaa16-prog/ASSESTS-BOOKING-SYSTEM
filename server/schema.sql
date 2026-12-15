-- AssetFlow PostgreSQL Reference Schema
-- Aligned with server/index.ts domain entities and data-access helpers.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
  department TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Active', 'Pending', 'Inactive')),
  avatar_initials TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otp_activations (
  email TEXT PRIMARY KEY,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  tag TEXT NOT NULL UNIQUE,
  location TEXT NOT NULL,
  condition TEXT NOT NULL CHECK (condition IN ('Excellent', 'Good', 'Fair')),
  icon TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Available', 'Reserved', 'In use', 'Maintenance')),
  serial_number TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  asset_name TEXT NOT NULL,
  asset_tag TEXT NOT NULL,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  requester_phone TEXT,
  department TEXT NOT NULL,
  start_date DATE NOT NULL,
  start_time TEXT NOT NULL DEFAULT '08:00',
  end_date DATE NOT NULL,
  end_time TEXT NOT NULL DEFAULT '17:00',
  purpose TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Pending approval', 'Approved', 'Issued', 'Returned', 'Rejected')),
  notes TEXT,
  return_remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  returned_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  decision_by TEXT,
  CONSTRAINT chk_booking_dates CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('booking', 'approval', 'return', 'system')),
  read BOOLEAN NOT NULL DEFAULT FALSE,
  related_booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('user', 'asset', 'booking', 'session')),
  target_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_bookings_asset_dates ON bookings(asset_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_events(created_at DESC);
