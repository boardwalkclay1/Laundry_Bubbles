CREATE TABLE lb_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES lb_orders(id),
  sender_id TEXT NOT NULL REFERENCES users(id),
  client_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (sender_id, client_id)
);
CREATE INDEX lb_messages_order ON lb_messages(order_id, seq);

CREATE TABLE lb_reads (
  order_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (order_id, user_id)
);

CREATE TABLE lb_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX lb_notifications_user ON lb_notifications(user_id, is_read, id);

CREATE TABLE lb_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE lb_ticket_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id TEXT NOT NULL REFERENCES lb_tickets(id),
  sender_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX lb_ticket_messages_ticket ON lb_ticket_messages(ticket_id, seq);

CREATE TABLE lb_rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX lb_rate_limits_expires ON lb_rate_limits(expires);

-- Triggers keep notifications atomic with the change that caused them.
CREATE TRIGGER lb_notify_new_order AFTER INSERT ON lb_orders
BEGIN
  INSERT INTO lb_notifications (user_id, kind, ref_id, body)
  VALUES (NEW.washer_id, 'order', NEW.id, 'New laundry request');
END;

CREATE TRIGGER lb_notify_order_status AFTER UPDATE OF status ON lb_orders
WHEN OLD.status <> NEW.status
BEGIN
  INSERT INTO lb_notifications (user_id, kind, ref_id, body)
  SELECT id, 'order', NEW.id, 'Order is now ' || REPLACE(NEW.status, '_', ' ')
  FROM users WHERE id IN (NEW.customer_id, NEW.washer_id)
    AND ((NEW.status = 'cancelled' AND id = NEW.washer_id)
      OR (NEW.status <> 'cancelled' AND id = NEW.customer_id));
END;

CREATE TRIGGER lb_notify_payment AFTER UPDATE OF payment_status ON lb_orders
WHEN OLD.payment_status <> NEW.payment_status
BEGIN
  INSERT INTO lb_notifications (user_id, kind, ref_id, body)
  SELECT id, 'order', NEW.id, 'A payment is waiting for review'
  FROM users WHERE NEW.payment_status = 'submitted' AND role = 'admin' AND is_active = 1;
  INSERT INTO lb_notifications (user_id, kind, ref_id, body)
  SELECT id, 'order', NEW.id, 'Payment confirmed'
  FROM users WHERE NEW.payment_status = 'paid' AND id IN (NEW.customer_id, NEW.washer_id);
  INSERT INTO lb_notifications (user_id, kind, ref_id, body)
  SELECT id, 'order', NEW.id, 'Payment could not be verified. Please resubmit'
  FROM users WHERE NEW.payment_status = 'unpaid' AND id = NEW.customer_id;
END;

CREATE TRIGGER lb_notify_payout AFTER UPDATE OF payout_status ON lb_orders
WHEN NEW.payout_status = 'paid' AND OLD.payout_status <> 'paid'
BEGIN
  INSERT INTO lb_notifications (user_id, kind, ref_id, body)
  VALUES (NEW.washer_id, 'order', NEW.id, 'Your payout was sent');
END;

CREATE TRIGGER lb_notify_message AFTER INSERT ON lb_messages
BEGIN
  DELETE FROM lb_notifications
  WHERE kind = 'message' AND ref_id = NEW.order_id AND is_read = 0 AND user_id <> NEW.sender_id;
  INSERT INTO lb_notifications (user_id, kind, ref_id, body)
  SELECT u.id, 'message', NEW.order_id, 'New message about your order'
  FROM lb_orders o JOIN users u ON u.id IN (o.customer_id, o.washer_id)
  WHERE o.id = NEW.order_id AND u.id <> NEW.sender_id;
END;

CREATE TRIGGER lb_notify_ticket AFTER INSERT ON lb_ticket_messages
BEGIN
  INSERT INTO lb_notifications (user_id, kind, ref_id, body)
  SELECT u.id, 'support', NEW.ticket_id, 'New support message'
  FROM lb_tickets t JOIN users u
    ON (NEW.sender_id = t.user_id AND u.role = 'admin' AND u.is_active = 1)
    OR (NEW.sender_id <> t.user_id AND u.id = t.user_id)
  WHERE t.id = NEW.ticket_id AND u.id <> NEW.sender_id;
END;
