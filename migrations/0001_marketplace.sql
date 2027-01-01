-- The users table may already exist in an established deployment.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_verified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lb_washer_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  bio TEXT NOT NULL DEFAULT '',
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  available INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lb_services (
  washer_id TEXT NOT NULL REFERENCES users(id),
  service TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  PRIMARY KEY (washer_id, service)
);

CREATE TABLE IF NOT EXISTS lb_orders (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES users(id),
  washer_id TEXT NOT NULL REFERENCES users(id),
  pickup_address TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  payment_reference TEXT NOT NULL DEFAULT '',
  payout_status TEXT NOT NULL DEFAULT 'unpaid',
  total_cents INTEGER NOT NULL,
  fee_cents INTEGER NOT NULL,
  washer_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS lb_orders_customer ON lb_orders(customer_id, created_at);
CREATE INDEX IF NOT EXISTS lb_orders_washer ON lb_orders(washer_id, created_at);

CREATE TABLE IF NOT EXISTS lb_order_items (
  order_id TEXT NOT NULL REFERENCES lb_orders(id),
  service TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  PRIMARY KEY (order_id, service)
);
