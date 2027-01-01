import {
  createToken,
  verifyToken,
  hashPassword,
  verifyPassword
} from "./auth.js";
import { marketplace } from "./marketplace.js";
import { comms } from "./comms.js";
import { allow, secure } from "./security.js";

/*
========================================
LAUNDRY BUBBLES API
Cloudflare Workers + D1
Database binding: DB
JWT secret: env.JWT_SECRET
========================================
*/

const ROLES = ["client", "washer", "partner", "admin"];
const MAP_TYPES = ["washer", "partner", "job"];

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });

const error = (message, status = 400) =>
  json({ success: false, message }, status);

const normalizeRole = role =>
  role === "customer" ? "client" : role;

const validText = (value, max = 255) =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.trim().length <= max;

const validEmail = email =>
  typeof email === "string" &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
  email.length <= 254;

async function readBody(request) {
  try {
    if (Number(request.headers.get("Content-Length")) > 16384) return null;
    const raw = await request.text();
    if (raw.length > 16384) return null;
    const body = JSON.parse(raw);
    return body && typeof body === "object" &&
      !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

async function authenticate(request, env) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);

  if (!match) return null;

  const payload = await verifyToken(match[1], env.JWT_SECRET);

  if (!payload?.id) return null;

  const user = await env.DB.prepare(`
    SELECT id, first_name, last_name, email, role,
           is_active, is_verified
    FROM users
    WHERE id = ?
  `).bind(payload.id).first();

  if (!user || user.is_active === 0) return null;

  return {
    ...user,
    role: normalizeRole(user.role)
  };
}

function publicUser(user) {
  return {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    role: normalizeRole(user.role),
    is_verified: Boolean(user.is_verified)
  };
}

/*
========================================
DATABASE SCHEMA DISCOVERY

Supports the existing D1 table names
without inventing missing columns.
========================================
*/

async function tableExists(db, name) {
  const row = await db.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table' AND name = ?
  `).bind(name).first();

  return Boolean(row);
}

async function columnsFor(db, name) {
  if (!await tableExists(db, name)) return [];

  // Table names here come only from fixed server-side values.
  const result = await db.prepare(
    `PRAGMA table_info("${name}")`
  ).all();

  return (result.results || []).map(row => row.name);
}

const has = (columns, name) => columns.includes(name);

const field = (columns, name, fallback = "NULL") =>
  has(columns, name) ? `"${name}"` : fallback;

/*
========================================
MAP LISTING HELPERS
========================================
*/

function mapItem({
  id,
  type,
  name,
  area = "",
  description = "",
  price_label = "",
  latitude = null,
  longitude = null,
  directions_allowed = false
}) {
  const lat = latitude === null ? null : Number(latitude);
  const lng = longitude === null ? null : Number(longitude);

  const valid =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180;

  return {
    id: String(id),
    type,
    name: String(name || "Laundry Bubbles Listing"),
    area: String(area || ""),
    description: String(description || ""),
    price_label: String(price_label || ""),
    latitude: valid ? lat : null,
    longitude: valid ? lng : null,
    directions_allowed: valid && directions_allowed === true
  };
}

/*
========================================
DISCOVER WASHERS

Uses provider_profiles + users.
Does not expose private home addresses.
========================================
*/

async function discoverWashers(env) {
  const db = env.DB;

  if (!await tableExists(db, "provider_profiles")) return [];

  const profileCols = await columnsFor(db, "provider_profiles");
  const userCols = await columnsFor(db, "users");

  if (!has(profileCols, "user_id")) return [];

  const profileActive = has(profileCols, "active")
    ? "AND p.active = 1"
    : "";

  const userActive = has(userCols, "is_active")
    ? "AND u.is_active = 1"
    : "";

  const userRole = has(userCols, "role")
    ? "AND u.role IN ('washer', 'provider')"
    : "";

  const bio = has(profileCols, "bio")
    ? "p.bio"
    : "''";

  const results = await db.prepare(`
    SELECT
      u.id,
      u.first_name,
      u.last_name,
      ${bio} AS bio
    FROM provider_profiles p
    JOIN users u ON u.id = p.user_id
    WHERE 1 = 1
      ${profileActive}
      ${userActive}
      ${userRole}
    LIMIT 500
  `).all();

  return (results.results || []).map(row =>
    mapItem({
      id: row.id,
      type: "washer",
      name: [row.first_name, row.last_name]
        .filter(Boolean).join(" "),
      description: row.bio || "Laundry services available"
    })
  );
}

/*
========================================
DISCOVER PARTNERS

Supports approved partner_locations.
Only publicly available location data.
========================================
*/

async function discoverPartners(env) {
  const db = env.DB;

  if (!await tableExists(db, "partner_locations")) return [];

  const cols = await columnsFor(db, "partner_locations");

  if (!has(cols, "id")) return [];

  const name = has(cols, "location_name")
    ? '"location_name"'
    : has(cols, "business_name")
      ? '"business_name"'
      : "'Partner Location'";

  const active = has(cols, "active")
    ? "WHERE active = 1"
    : "";

  const results = await db.prepare(`
    SELECT
      id,
      ${name} AS name,
      ${field(cols, "city", "''")} AS city,
      ${field(cols, "state", "''")} AS state,
      ${field(cols, "latitude")} AS latitude,
      ${field(cols, "longitude")} AS longitude
    FROM partner_locations
    ${active}
    LIMIT 500
  `).all();

  return (results.results || []).map(row =>
    mapItem({
      id: row.id,
      type: "partner",
      name: row.name,
      area: [row.city, row.state].filter(Boolean).join(", "),
      description: "Laundry drop-off and pickup location",
      latitude: row.latitude,
      longitude: row.longitude,
      directions_allowed: true
    })
  );
}

/*
========================================
DISCOVER AVAILABLE JOBS

Only Washers and Admins may browse jobs.
No client address or private coordinates
are returned.
========================================
*/

async function discoverJobs(env) {
  const db = env.DB;

  if (!await tableExists(db, "orders")) return [];

  const cols = await columnsFor(db, "orders");

  if (!has(cols, "id") || !has(cols, "status")) return [];

  const providerColumn = has(cols, "provider_id")
    ? "provider_id"
    : has(cols, "washer_id")
      ? "washer_id"
      : null;

  const unassigned = providerColumn
    ? `AND "${providerColumn}" IS NULL`
    : "";

  const results = await db.prepare(`
    SELECT
      id,
      ${field(cols, "service_type", "''")} AS service_type,
      ${field(cols, "pickup_method", "''")} AS pickup_method
    FROM orders
    WHERE status = 'pending'
      ${unassigned}
    ORDER BY id DESC
    LIMIT 500
  `).all();

  return (results.results || []).map(row =>
    mapItem({
      id: row.id,
      type: "job",
      name: row.service_type || "Available Laundry Job",
      description: row.pickup_method
        ? `Handoff: ${row.pickup_method}`
        : "New laundry request"
    })
  );
}

/*
========================================
MAP DISCOVERY ROUTE
GET /api/maps/discover?type=washer
GET /api/maps/discover?type=partner
GET /api/maps/discover?type=job
========================================
*/

async function handleMapDiscovery(request, env, url) {
  const type = url.searchParams.get("type") || "washer";

  if (!MAP_TYPES.includes(type)) {
    return error("Invalid map type", 400);
  }

  const user = await authenticate(request, env);

  if (type === "job" &&
      (!user || !["washer", "admin"].includes(user.role))) {
    return error("Washer access required", 403);
  }

  let items = [];

  if (type === "washer") {
    items = await discoverWashers(env);
  }

  if (type === "partner") {
    items = await discoverPartners(env);
  }

  if (type === "job") {
    items = await discoverJobs(env);
  }

  return json({
    success: true,
    type,
    items
  });
}

/*
========================================
REGISTER
========================================
*/

async function register(request, env) {
  const body = await readBody(request);

  if (!body) return error("Invalid request body");

  const firstName = String(body.first_name || "").trim();
  const lastName = String(body.last_name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = body.password;

  if (!validText(firstName, 100) ||
      !validText(lastName, 100) ||
      !validEmail(email)) {
    return error("Valid name and email are required");
  }

  if (typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128) {
    return error("Password must be 12 to 128 characters");
  }

  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!await allow(env.DB, "register", ip, 5, 3600)) {
    return error("Too many sign-ups. Please try again later", 429);
  }

  const requestedRole = normalizeRole(body.role || "client");

  // Never allow public registration as admin.
  if (!["client", "washer", "partner"].includes(requestedRole)) {
    return error("Invalid account type");
  }

  const existing = await env.DB.prepare(`
    SELECT id FROM users WHERE email = ?
  `).bind(email).first();

  if (existing) {
    return error("Email already exists", 409);
  }

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);

  // Existing schema uses customer for client accounts.
  const dbRole = requestedRole === "client"
    ? "customer"
    : requestedRole;

  try {
    await env.DB.prepare(`
      INSERT INTO users (
        id, first_name, last_name,
        email, password_hash, role
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      id,
      firstName,
      lastName,
      email,
      passwordHash,
      dbRole
    ).run();
  } catch (err) {
    if (String(err.message).includes("UNIQUE")) {
      return error("Email already exists", 409);
    }
    throw err;
  }

  const user = {
    id,
    first_name: firstName,
    last_name: lastName,
    email,
    role: requestedRole,
    is_verified: false
  };

  const token = await createToken(user, env.JWT_SECRET);

  return json({
    success: true,
    token,
    user
  }, 201);
}

/*
========================================
LOGIN
========================================
*/

async function login(request, env) {
  const body = await readBody(request);

  if (!body || !validEmail(body.email) ||
      typeof body.password !== "string") {
    return error("Invalid email or password", 401);
  }

  const email = body.email.trim().toLowerCase();

  // Keyed by address as well as email so others cannot lock an account out.
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!await allow(env.DB, "login-ip", ip, 50, 900) ||
      !await allow(env.DB, "login", `${ip}:${email}`, 10, 900)) {
    return error("Too many attempts. Please wait 15 minutes", 429);
  }

  const user = await env.DB.prepare(`
    SELECT *
    FROM users
    WHERE email = ?
  `).bind(email).first();

  if (!user || user.is_active === 0) {
    return error("Invalid email or password", 401);
  }

  const valid = await verifyPassword(
    body.password,
    user.password_hash
  );

  if (!valid) {
    return error("Invalid email or password", 401);
  }

  if (/^[0-9a-f]{64}$/.test(user.password_hash)) {
    const upgraded = await hashPassword(body.password);
    await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?")
      .bind(upgraded, user.id, user.password_hash).run();
  }

  const safeUser = publicUser(user);

  const token = await createToken(
    safeUser,
    env.JWT_SECRET
  );

  return json({
    success: true,
    token,
    user: safeUser
  });
}

/*
========================================
CURRENT USER
========================================
*/

async function currentUser(request, env) {
  const user = await authenticate(request, env);

  if (!user) return error("Unauthorized", 401);

  return json({
    success: true,
    user: publicUser(user)
  });
}

/*
========================================
CREATE ORDER
========================================
*/

async function createOrder(request, env) {
  const user = await authenticate(request, env);

  if (!user) return error("Unauthorized", 401);

  if (user.role !== "client") {
    return error("Client account required", 403);
  }

  const body = await readBody(request);

  if (!body ||
      !validText(body.service_type, 100) ||
      !validText(body.pickup_method, 100)) {
    return error("Service and pickup method are required");
  }

  const weight = Number(body.estimated_weight || 0);

  if (!Number.isFinite(weight) ||
      weight < 0 ||
      weight > 10000) {
    return error("Invalid estimated weight");
  }

  const orderId = crypto.randomUUID();

  // Do not trust prices submitted by the browser.
  // Server-side pricing will be connected to services/payments.
  await env.DB.prepare(`
    INSERT INTO orders (
      id,
      customer_id,
      service_type,
      pickup_method,
      status,
      estimated_weight,
      total_price
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    orderId,
    user.id,
    body.service_type.trim(),
    body.pickup_method.trim(),
    "pending",
    weight,
    0
  ).run();

  return json({
    success: true,
    orderId,
    status: "pending",
    message: "Order created. Pricing is pending confirmation."
  }, 201);
}

/*
========================================
LIST ORDERS
========================================
*/

async function listOrders(request, env) {
  const user = await authenticate(request, env);

  if (!user) return error("Unauthorized", 401);

  let result;

  if (user.role === "admin") {
    result = await env.DB.prepare(`
      SELECT *
      FROM orders
      ORDER BY created_at DESC
      LIMIT 100
    `).all();
  } else if (user.role === "washer") {
    const cols = await columnsFor(env.DB, "orders");

    const owner = has(cols, "provider_id")
      ? "provider_id"
      : has(cols, "washer_id")
        ? "washer_id"
        : null;

    if (!owner) {
      return json({ success: true, orders: [] });
    }

    result = await env.DB.prepare(`
      SELECT *
      FROM orders
      WHERE "${owner}" = ?
      ORDER BY created_at DESC
      LIMIT 100
    `).bind(user.id).all();
  } else if (user.role === "client") {
    result = await env.DB.prepare(`
      SELECT *
      FROM orders
      WHERE customer_id = ?
      ORDER BY created_at DESC
      LIMIT 100
    `).bind(user.id).all();
  } else {
    return error("Not authorized to view orders", 403);
  }

  return json({
    success: true,
    orders: result.results || []
  });
}

/*
========================================
MAIN WORKER
========================================
*/

export default {
  async fetch(request, env) {
    const response = await route(request, env);
    return secure(response, new URL(request.url).pathname);
  }
};

async function route(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (!path.startsWith("/api/")) {
      if (/^\/pages\/client\/inbox(\.html)?$/.test(path)) {
        return Response.redirect(new URL("/pages/messages.html", url), 302);
      }
      if (/^\/pages\/(?:client|washer)\/[^/]+$/.test(path)) {
        return Response.redirect(new URL("/pages/marketplace.html", url), 302);
      }
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Allow": "GET, POST, OPTIONS"
        }
      });
    }

    try {
      if (!env.DB) {
        return error("Database binding unavailable", 503);
      }

      if (!env.JWT_SECRET) {
        return error("Authentication configuration unavailable", 503);
      }

      const helpers = { authenticate, json, error, readBody };

      if (path === "/api/health" && request.method === "GET") {
        // Fails with 500 when migrations have not been applied.
        await env.DB.prepare("SELECT 1 FROM lb_orders, lb_messages, lb_rate_limits LIMIT 1").first();
        return json({ success: true });
      }

      if (path === "/api/marketplace/orders" && request.method === "POST") {
        const user = await authenticate(request, env);
        if (user && !await allow(env.DB, "order", user.id, 20, 3600)) {
          return error("Too many requests. Please try again later", 429);
        }
      }

      const handled = await marketplace(request, env, url, helpers) ||
        await comms(request, env, url, helpers);
      if (handled) return handled;

      // MAP DISCOVERY
      if (request.method === "GET" &&
          path === "/api/maps/discover") {
        return await handleMapDiscovery(request, env, url);
      }

      // AUTHENTICATION
      if (request.method === "POST" &&
          path === "/api/auth/register") {
        return await register(request, env);
      }

      if (request.method === "POST" &&
          path === "/api/auth/login") {
        return await login(request, env);
      }

      // USERS
      if (request.method === "GET" &&
          path === "/api/users/me") {
        return await currentUser(request, env);
      }

      // ORDERS
      if (request.method === "POST" &&
          path === "/api/orders") {
        return await createOrder(request, env);
      }

      if (request.method === "GET" &&
          path === "/api/orders") {
        return await listOrders(request, env);
      }

      return error("Endpoint not found", 404);

    } catch (err) {
      console.error("Laundry Bubbles Worker error:", err);

      return error("Internal server error", 500);
    }
}
