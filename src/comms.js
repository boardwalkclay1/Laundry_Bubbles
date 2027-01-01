import { allow } from "./security.js";

const CLOSED = ["declined", "cancelled"];

const text = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

export async function comms(request, env, url, helpers) {
  const path = url.pathname;
  if (!path.startsWith("/api/comms/")) return null;
  const { authenticate, json, error, readBody } = helpers;
  const user = await authenticate(request, env);
  if (!user) return error("Please sign in", 401);

  const db = env.DB;
  const admin = user.role === "admin";
  const { method } = request;
  const route = path.slice("/api/comms/".length);
  const ok = data => json({ success: true, ...data });
  const slowDown = () => error("Too many requests. Please wait and try again", 429);
  let match;

  if (route === "summary" && method === "GET") {
    const row = await db.prepare(`SELECT
      COUNT(CASE WHEN kind = 'message' THEN 1 END) AS messages, COUNT(*) AS notifications
      FROM lb_notifications WHERE user_id = ? AND is_read = 0`).bind(user.id).first();
    return ok({ unread_messages: row.messages, unread_notifications: row.notifications });
  }

  if (route === "threads" && method === "GET") {
    const filter = admin
      ? "EXISTS (SELECT 1 FROM lb_messages x WHERE x.order_id = o.id)"
      : "(o.customer_id = ?1 OR o.washer_id = ?1)";
    const result = await db.prepare(`SELECT o.id, o.status,
        c.first_name AS customer_name, w.first_name AS washer_name,
        m.body AS last_message, m.created_at AS last_at,
        (SELECT COUNT(*) FROM lb_messages u WHERE u.order_id = o.id AND u.sender_id <> ?1
          AND u.seq > COALESCE((SELECT r.seq FROM lb_reads r WHERE r.order_id = o.id AND r.user_id = ?1), 0)) AS unread
      FROM lb_orders o
      JOIN users c ON c.id = o.customer_id
      JOIN users w ON w.id = o.washer_id
      LEFT JOIN lb_messages m ON m.seq = (SELECT MAX(seq) FROM lb_messages WHERE order_id = o.id)
      WHERE ${filter}
      ORDER BY COALESCE(m.created_at, o.created_at) DESC LIMIT 100`).bind(user.id).all();
    return ok({ threads: result.results });
  }

  if ((match = /^orders\/([^/]+)\/(messages|read)$/.exec(route))) {
    const order = await db.prepare("SELECT id, customer_id, washer_id, status FROM lb_orders WHERE id = ?")
      .bind(match[1]).first();
    // Same response for missing and foreign orders, so ids cannot be probed.
    if (!order || (!admin && order.customer_id !== user.id && order.washer_id !== user.id)) {
      return error("Conversation not found", 404);
    }

    if (match[2] === "messages" && method === "GET") {
      const after = Number(url.searchParams.get("after") || 0);
      if (!Number.isSafeInteger(after) || after < 0) return error("Invalid cursor");
      const columns = `m.seq, m.body, m.created_at, m.sender_id, u.first_name AS sender_name, u.role AS sender_role
        FROM lb_messages m JOIN users u ON u.id = m.sender_id WHERE m.order_id = ?`;
      // First load returns the newest page; later polls page forward from the cursor.
      const result = after
        ? await db.prepare(`SELECT ${columns} AND m.seq > ? ORDER BY m.seq LIMIT 100`).bind(order.id, after).all()
        : await db.prepare(`SELECT * FROM (SELECT ${columns} ORDER BY m.seq DESC LIMIT 100) ORDER BY seq`)
          .bind(order.id).all();
      return ok({ messages: result.results, closed: CLOSED.includes(order.status), me: user.id });
    }

    if (match[2] === "messages" && method === "POST") {
      const body = await readBody(request);
      if (!body || !text(body.body, 2000) || !text(body.client_id, 64)) {
        return error("Messages must be 1 to 2000 characters");
      }
      if (CLOSED.includes(order.status)) return error("This conversation is closed", 409);
      if (!await allow(db, "message", user.id, 30, 60)) return slowDown();
      await db.prepare(`INSERT INTO lb_messages (order_id, sender_id, client_id, body) VALUES (?, ?, ?, ?)
        ON CONFLICT(sender_id, client_id) DO NOTHING`)
        .bind(order.id, user.id, body.client_id, body.body.trim()).run();
      return json({ success: true }, 201);
    }

    if (match[2] === "read" && method === "POST") {
      const body = await readBody(request);
      if (!body || !Number.isSafeInteger(body.seq) || body.seq < 0) return error("Invalid cursor");
      await db.batch([
        db.prepare(`INSERT INTO lb_reads (order_id, user_id, seq) VALUES (?, ?, ?)
          ON CONFLICT(order_id, user_id) DO UPDATE SET seq = MAX(seq, excluded.seq)`)
          .bind(order.id, user.id, body.seq),
        db.prepare(`UPDATE lb_notifications SET is_read = 1
          WHERE user_id = ? AND kind = 'message' AND ref_id = ?`).bind(user.id, order.id)
      ]);
      return ok({});
    }
  }

  if (route === "notifications" && method === "GET") {
    const result = await db.prepare(`SELECT id, kind, ref_id, body, is_read, created_at
      FROM lb_notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100`).bind(user.id).all();
    return ok({ notifications: result.results });
  }

  if (route === "notifications/read" && method === "POST") {
    const body = await readBody(request);
    if (!body || !Number.isSafeInteger(body.through)) return error("Invalid cursor");
    await db.prepare("UPDATE lb_notifications SET is_read = 1 WHERE user_id = ? AND id <= ?")
      .bind(user.id, body.through).run();
    return ok({});
  }

  if (route === "support" && method === "GET") {
    const query = db.prepare(`SELECT t.id, t.subject, t.status, t.updated_at, u.first_name, u.email
      FROM lb_tickets t JOIN users u ON u.id = t.user_id ${admin ? "" : "WHERE t.user_id = ?"}
      ORDER BY t.status DESC, t.updated_at DESC LIMIT 100`);
    const result = await (admin ? query : query.bind(user.id)).all();
    return ok({ tickets: result.results });
  }

  if (route === "support" && method === "POST") {
    const body = await readBody(request);
    if (!body || !text(body.subject, 150) || !text(body.body, 2000)) {
      return error("Add a subject (150 characters) and a message (2000 characters)");
    }
    if (!await allow(db, "ticket", user.id, 5, 3600)) return slowDown();
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare("INSERT INTO lb_tickets (id, user_id, subject) VALUES (?, ?, ?)")
        .bind(id, user.id, body.subject.trim()),
      db.prepare("INSERT INTO lb_ticket_messages (ticket_id, sender_id, body) VALUES (?, ?, ?)")
        .bind(id, user.id, body.body.trim())
    ]);
    return json({ success: true, ticket_id: id }, 201);
  }

  if ((match = /^support\/([^/]+)(\/status)?$/.exec(route))) {
    const ticket = await db.prepare("SELECT * FROM lb_tickets WHERE id = ?").bind(match[1]).first();
    if (!ticket || (!admin && ticket.user_id !== user.id)) return error("Ticket not found", 404);

    if (!match[2] && method === "GET") {
      const result = await db.prepare(`SELECT m.body, m.created_at, m.sender_id, u.first_name AS sender_name,
          u.role AS sender_role FROM lb_ticket_messages m JOIN users u ON u.id = m.sender_id
        WHERE m.ticket_id = ? ORDER BY m.seq LIMIT 500`).bind(ticket.id).all();
      await db.prepare(`UPDATE lb_notifications SET is_read = 1
        WHERE user_id = ? AND kind = 'support' AND ref_id = ?`).bind(user.id, ticket.id).run();
      return ok({ ticket, messages: result.results, me: user.id });
    }

    if (method === "POST") {
      const body = await readBody(request);
      if (match[2]) {
        if (!body || !["open", "closed"].includes(body.status)) return error("Invalid status");
        await db.prepare("UPDATE lb_tickets SET status = ?, updated_at = datetime('now') WHERE id = ?")
          .bind(body.status, ticket.id).run();
        return ok({});
      }
      if (!body || !text(body.body, 2000)) return error("Messages must be 1 to 2000 characters");
      if (!await allow(db, "reply", user.id, 30, 60)) return slowDown();
      await db.batch([
        db.prepare("INSERT INTO lb_ticket_messages (ticket_id, sender_id, body) VALUES (?, ?, ?)")
          .bind(ticket.id, user.id, body.body.trim()),
        db.prepare("UPDATE lb_tickets SET status = 'open', updated_at = datetime('now') WHERE id = ?")
          .bind(ticket.id)
      ]);
      return json({ success: true }, 201);
    }
  }

  return error("Endpoint not found", 404);
}
