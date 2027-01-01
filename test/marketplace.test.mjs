import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";
import { createToken, hashPassword, verifyPassword } from "../src/auth.js";

function database() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of ["0001_marketplace.sql", "0002_communications.sql"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
  }
  const wrap = sql => {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      async first() { return sqlite.prepare(sql).get(...args) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }; }
    };
  };
  return {
    prepare: wrap,
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    }
  };
}

test("marketplace order, manual payment, and payout lifecycle", async () => {
  const DB = database();
  const env = { DB, JWT_SECRET: "test-secret", PAYPAL_URL: "https://paypal.me/example" };
  for (const [id, role] of [["c", "customer"], ["w", "washer"], ["other", "washer"], ["a", "admin"]]) {
    await DB.prepare("INSERT INTO users (id, first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, id, "Test", `${id}@example.com`, "unused", role).run();
  }
  const tokens = {};
  for (const id of ["c", "w", "other", "a"]) tokens[id] = await createToken({ id }, env.JWT_SECRET);
  async function call(id, path, method = "GET", body) {
    const response = await worker.fetch(new Request(`https://example.com/api/${path}`, {
      method, headers: { Authorization: `Bearer ${tokens[id]}`, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {})
    }), env);
    return { status: response.status, data: await response.json() };
  }
  assert.equal((await call("c", "marketplace/profile", "PUT", {})).status, 404);
  assert.equal((await call("w", "marketplace/profile", "PUT", {
    bio: "Laundry", latitude: 33.749, longitude: -84.388, available: true,
    services: [{ service: "washing", price_cents: 1025 }, { service: "pickup", price_cents: 350 }]
  })).status, 200);
  const nearby = await call("c", "marketplace/washers?lat=33.75&lon=-84.39&radius=40");
  assert.equal(nearby.data.washers.length, 1);
  assert.equal(nearby.data.washers[0].latitude, 33.75);
  assert.equal((await call("c", "marketplace/washers?lat=0&lon=0&radius=60")).data.washers.length, 0);
  assert.equal((await call("c", "marketplace/orders", "POST", {
    washer_id: "w", pickup_address: "Address", notes: "", items: [{ service: "sewing", quantity: 1, price_cents: 500 }]
  })).status, 409);
  assert.equal((await call("c", "marketplace/orders", "POST", {
    washer_id: "w", pickup_address: "Address", notes: "", items: [{ service: "washing", quantity: 1, price_cents: 1 }]
  })).status, 409);
  const created = await call("c", "marketplace/orders", "POST", {
    washer_id: "w", pickup_address: "123 Main", notes: "Handle carefully",
    items: [{ service: "washing", quantity: 2, price_cents: 1025 }, { service: "pickup", quantity: 1, price_cents: 350 }],
    total_cents: 1
  });
  assert.equal(created.status, 201);
  const id = created.data.order_id;
  const path = `marketplace/orders/${id}`;
  assert.equal((await call("other", `${path}/status`, "POST", { status: "accepted" })).status, 403);
  assert.equal((await call("w", `${path}/status`, "POST", { status: "picked_up" })).status, 403);
  assert.equal((await call("w", `${path}/status`, "POST", { status: "accepted" })).status, 200);
  assert.equal((await call("w", `${path}/status`, "POST", { status: "picked_up" })).status, 403);
  assert.equal((await call("c", `${path}/payment`, "POST", { status: "paid" })).status, 403);
  assert.equal((await call("c", `${path}/payment`, "POST", { status: "submitted", reference: "PAY-123" })).status, 200);
  assert.equal((await call("w", `${path}/payment`, "POST", { status: "paid" })).status, 403);
  assert.equal((await call("a", `${path}/payment`, "POST", { status: "unpaid" })).status, 200);
  assert.equal((await call("c", `${path}/payment`, "POST", { status: "submitted", reference: "PAY-456" })).status, 200);
  assert.equal((await call("a", `${path}/payment`, "POST", { status: "paid" })).status, 200);
  assert.equal((await call("a", `${path}/payout`, "POST", { status: "paid" })).status, 403);
  for (const status of ["picked_up", "washing", "ready", "delivered"]) {
    assert.equal((await call("w", `${path}/status`, "POST", { status })).status, 200);
  }
  assert.equal((await call("a", `${path}/payout`, "POST", { status: "paid" })).status, 200);
  const order = (await call("c", "marketplace/orders")).data.orders[0];
  assert.equal(order.total_cents, 2400);
  assert.equal(order.fee_cents, 168);
  assert.equal(order.washer_cents, 2232);
  assert.equal(order.payout_status, "paid");
  assert.equal((await call("other", "marketplace/orders")).data.orders.length, 0);
});

test("passwords use salted PBKDF2 and legacy hashes can be verified", async () => {
  const first = await hashPassword("long-password-123");
  const second = await hashPassword("long-password-123");
  assert.notEqual(first, second);
  assert.equal(await verifyPassword("long-password-123", first), true);
  assert.equal(await verifyPassword("wrong-password", first), false);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("long-password-123"));
  const old = Buffer.from(digest).toString("hex");
  assert.equal(await verifyPassword("long-password-123", old), true);
});

test("registration and login work against the migrated database", async () => {
  const DB = database();
  const env = { DB, JWT_SECRET: "test-secret" };
  async function post(path, body) {
    const response = await worker.fetch(new Request(`https://example.com/api/auth/${path}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    }), env);
    return { status: response.status, data: await response.json() };
  }
  const registration = await post("register", {
    first_name: "Test", last_name: "User", email: "Test@example.com", password: "long-password-123", role: "client"
  });
  assert.equal(registration.status, 201);
  assert.equal(registration.data.user.role, "client");
  assert.equal((await post("register", {
    first_name: "Test", last_name: "User", email: "admin@example.com", password: "long-password-123", role: "admin"
  })).status, 400);
  assert.equal((await post("login", { email: "test@example.com", password: "wrong" })).status, 401);
  const login = await post("login", { email: "test@example.com", password: "long-password-123" });
  assert.equal(login.status, 200);
  const response = await worker.fetch(new Request("https://example.com/api/users/me", {
    headers: { Authorization: `Bearer ${login.data.token}` }
  }), env);
  assert.equal((await response.json()).user.role, "client");
  const legacy = await worker.fetch(new Request("https://example.com/pages/client/request-pickup.html"), env);
  assert.equal(legacy.status, 302);
  assert.equal(legacy.headers.get("location"), "https://example.com/pages/marketplace.html");
  const cleanUrl = await worker.fetch(new Request("https://example.com/pages/client/request-pickup"), env);
  assert.equal(cleanUrl.status, 302);
});
