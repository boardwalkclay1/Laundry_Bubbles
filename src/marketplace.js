const SERVICES = ["washing", "pickup", "dropoff", "folding", "shoe_cleaning", "sewing"];
const STEPS = ["accepted", "picked_up", "washing", "ready", "delivered"];

function distanceMiles(lat1, lon1, lat2, lon2) {
  const radians = n => n * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) *
    Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function coordinates(lat, lon) {
  return typeof lat === "number" && Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    typeof lon === "number" && Number.isFinite(lon) && lon >= -180 && lon <= 180;
}

function paypalUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password &&
        (url.hostname === "paypal.me" || url.hostname === "www.paypal.com" ||
         url.hostname === "paypal.com")) return url.href;
  } catch {
    // Missing or invalid payment configuration is reported to the client.
  }
  return null;
}

export async function marketplace(request, env, url, helpers) {
  const { authenticate, json, error, readBody } = helpers;
  const path = url.pathname;
  if (!path.startsWith("/api/marketplace/")) return null;

  const user = await authenticate(request, env);
  if (!user) return error("Please sign in", 401);
  const db = env.DB;

  if (path === "/api/marketplace/config" && request.method === "GET") {
    return json({ success: true, services: SERVICES, paypal_url: paypalUrl(env.PAYPAL_URL) });
  }

  if (path === "/api/marketplace/profile" && user.role === "washer") {
    if (request.method === "GET") {
      const profile = await db.prepare("SELECT * FROM lb_washer_profiles WHERE user_id = ?").bind(user.id).first();
      const services = await db.prepare("SELECT service, price_cents FROM lb_services WHERE washer_id = ?").bind(user.id).all();
      return json({ success: true, profile, services: services.results });
    }
    if (request.method === "PUT") {
      const body = await readBody(request);
      if (!body || !coordinates(body.latitude, body.longitude) ||
          typeof body.bio !== "string" || body.bio.length > 500 ||
          typeof body.available !== "boolean" || !Array.isArray(body.services) ||
          body.services.length > SERVICES.length ||
          body.services.some(item => !item || !SERVICES.includes(item.service) ||
            !Number.isSafeInteger(item.price_cents) || item.price_cents < 1 || item.price_cents > 10000000) ||
          new Set(body.services.map(item => item.service)).size !== body.services.length ||
          (body.available && body.services.length === 0)) {
        return error("Provide a location and valid, unique service prices");
      }
      const statements = [
        db.prepare(`INSERT INTO lb_washer_profiles (user_id, bio, latitude, longitude, available)
          VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET
          bio=excluded.bio, latitude=excluded.latitude, longitude=excluded.longitude, available=excluded.available`)
          .bind(user.id, body.bio.trim(), Math.round(body.latitude * 100) / 100,
            Math.round(body.longitude * 100) / 100, body.available ? 1 : 0),
        db.prepare("DELETE FROM lb_services WHERE washer_id = ?").bind(user.id),
        ...body.services.map(item => db.prepare(
          "INSERT INTO lb_services (washer_id, service, price_cents) VALUES (?, ?, ?)"
        ).bind(user.id, item.service, item.price_cents))
      ];
      await db.batch(statements);
      return json({ success: true });
    }
  }

  if (path === "/api/marketplace/washers" && request.method === "GET") {
    if (user.role !== "client") return error("Client account required", 403);
    const rawLat = url.searchParams.get("lat");
    const rawLon = url.searchParams.get("lon");
    const rawRadius = url.searchParams.get("radius");
    const lat = Number(rawLat), lon = Number(rawLon), radius = Number(rawRadius);
    if (rawLat === null || rawLon === null || rawRadius === null ||
        !coordinates(lat, lon) || !Number.isFinite(radius) || radius < 1 || radius > 60) {
      return error("Valid location and radius from 1 to 60 miles required");
    }
    const profiles = await db.prepare(`SELECT p.user_id, p.bio, p.latitude, p.longitude,
      u.first_name, u.last_name FROM lb_washer_profiles p JOIN users u ON u.id=p.user_id
      WHERE p.available=1 AND u.is_active=1 AND u.role='washer' LIMIT 1000`).all();
    const services = await db.prepare("SELECT washer_id, service, price_cents FROM lb_services").all();
    const washers = profiles.results.map(p => ({
      id: p.user_id, name: `${p.first_name} ${p.last_name}`, bio: p.bio,
      latitude: Math.round(p.latitude * 100) / 100,
      longitude: Math.round(p.longitude * 100) / 100,
      distance: distanceMiles(lat, lon, p.latitude, p.longitude),
      services: services.results.filter(s => s.washer_id === p.user_id)
        .map(({ service, price_cents }) => ({ service, price_cents }))
    })).filter(p => p.distance <= radius && p.services.length)
      .sort((a, b) => a.distance - b.distance);
    return json({ success: true, washers });
  }

  if (path === "/api/marketplace/orders" && request.method === "POST") {
    if (user.role !== "client") return error("Client account required", 403);
    const body = await readBody(request);
    if (!body || typeof body.washer_id !== "string" ||
        typeof body.pickup_address !== "string" || !body.pickup_address.trim() || body.pickup_address.length > 500 ||
        typeof body.notes !== "string" || body.notes.length > 1000 ||
        !Array.isArray(body.items) || !body.items.length || body.items.length > SERVICES.length ||
        body.items.some(i => !i || !SERVICES.includes(i.service) ||
          !Number.isSafeInteger(i.quantity) || i.quantity < 1 || i.quantity > 100 ||
          !Number.isSafeInteger(i.price_cents) || i.price_cents < 1) ||
        new Set(body.items.map(i => i.service)).size !== body.items.length) {
      return error("Provide a pickup address and valid services");
    }
    const profile = await db.prepare(`SELECT p.user_id FROM lb_washer_profiles p
      JOIN users u ON u.id=p.user_id WHERE p.user_id=? AND p.available=1 AND u.is_active=1 AND u.role='washer'`)
      .bind(body.washer_id).first();
    if (!profile) return error("Washer is unavailable", 409);
    const rows = await db.prepare("SELECT service, price_cents FROM lb_services WHERE washer_id=?").bind(body.washer_id).all();
    const prices = new Map(rows.results.map(row => [row.service, row.price_cents]));
    if (body.items.some(i => !prices.has(i.service))) return error("A selected service is unavailable", 409);
    if (body.items.some(i => prices.get(i.service) !== i.price_cents)) {
      return error("Prices changed. Search again to review the current prices", 409);
    }
    const total = body.items.reduce((sum, i) => sum + prices.get(i.service) * i.quantity, 0);
    if (!Number.isSafeInteger(total) || total > 100000000) return error("Order total is too large");
    const fee = Math.round(total * 7 / 100);
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare(`INSERT INTO lb_orders
        (id, customer_id, washer_id, pickup_address, notes, total_cents, fee_cents, washer_cents)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, user.id, body.washer_id, body.pickup_address.trim(), body.notes.trim(), total, fee, total - fee),
      ...body.items.map(i => db.prepare("INSERT INTO lb_order_items VALUES (?, ?, ?, ?)")
        .bind(id, i.service, i.quantity, prices.get(i.service)))
    ]);
    return json({ success: true, order_id: id }, 201);
  }

  if (path === "/api/marketplace/orders" && request.method === "GET") {
    let query, args;
    if (user.role === "admin") {
      query = "SELECT * FROM lb_orders ORDER BY created_at DESC LIMIT 200";
      args = [];
    } else if (user.role === "client" || user.role === "washer") {
      query = `SELECT * FROM lb_orders WHERE ${user.role === "client" ? "customer_id" : "washer_id"}=? ORDER BY created_at DESC LIMIT 200`;
      args = [user.id];
    } else return error("Not authorized", 403);
    const orders = await db.prepare(query).bind(...args).all();
    const items = await db.prepare(`SELECT i.* FROM lb_order_items i JOIN lb_orders o ON o.id=i.order_id
      ${user.role === "admin" ? "" : `WHERE o.${user.role === "client" ? "customer_id" : "washer_id"}=?`}`)
      .bind(...args).all();
    return json({ success: true, orders: orders.results.map(order => ({
      ...order, items: items.results.filter(item => item.order_id === order.id)
    })) });
  }

  const match = /^\/api\/marketplace\/orders\/([^/]+)\/(status|payment|payout)$/.exec(path);
  if (match && request.method === "POST") {
    const order = await db.prepare("SELECT * FROM lb_orders WHERE id=?").bind(match[1]).first();
    if (!order) return error("Order not found", 404);
    const body = await readBody(request);
    if (!body) return error("Invalid request body");
    let statement;
    if (match[2] === "status") {
      const cancel = user.role === "client" && order.customer_id === user.id &&
        order.status === "pending" && body.status === "cancelled" && order.payment_status === "unpaid";
      const decline = user.role === "washer" && order.washer_id === user.id &&
        order.status === "pending" && body.status === "declined" && order.payment_status === "unpaid";
      const advance = user.role === "washer" && order.washer_id === user.id &&
        ((order.status === "pending" && body.status === "accepted") ||
         (order.payment_status === "paid" && STEPS.indexOf(order.status) >= 0 &&
          STEPS.indexOf(body.status) === STEPS.indexOf(order.status) + 1));
      if (!cancel && !decline && !advance) return error("Order status change not allowed", 403);
      statement = db.prepare(`UPDATE lb_orders SET status=?, updated_at=datetime('now')
        WHERE id=? AND status=? AND payment_status=?`).bind(body.status, order.id, order.status, order.payment_status);
    } else if (match[2] === "payment") {
      if (user.role === "client" && order.customer_id === user.id && body.status === "submitted" &&
          order.status === "accepted" && order.payment_status === "unpaid" &&
          typeof body.reference === "string" && body.reference.trim().length >= 3 && body.reference.length <= 200) {
        statement = db.prepare(`UPDATE lb_orders SET payment_status='submitted', payment_reference=?, updated_at=datetime('now')
          WHERE id=? AND status='accepted' AND payment_status='unpaid'`).bind(body.reference.trim(), order.id);
      } else if (user.role === "admin" && body.status === "paid" && order.payment_status === "submitted") {
        statement = db.prepare(`UPDATE lb_orders SET payment_status='paid', updated_at=datetime('now')
          WHERE id=? AND payment_status='submitted'`).bind(order.id);
      } else if (user.role === "admin" && body.status === "unpaid" && order.payment_status === "submitted") {
        statement = db.prepare(`UPDATE lb_orders SET payment_status='unpaid', payment_reference='', updated_at=datetime('now')
          WHERE id=? AND payment_status='submitted'`).bind(order.id);
      } else return error("Payment change not allowed", 403);
    } else {
      if (user.role !== "admin" || body.status !== "paid" || order.status !== "delivered" ||
          order.payment_status !== "paid" || order.payout_status !== "unpaid") {
        return error("Payout change not allowed", 403);
      }
      statement = db.prepare(`UPDATE lb_orders SET payout_status='paid', updated_at=datetime('now')
        WHERE id=? AND status='delivered' AND payment_status='paid' AND payout_status='unpaid'`).bind(order.id);
    }
    const result = await statement.run();
    if (!result.meta.changes) return error("Order changed; refresh and try again", 409);
    return json({ success: true });
  }

  return error("Endpoint not found", 404);
}
