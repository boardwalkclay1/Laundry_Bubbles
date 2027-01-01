import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";
import { createToken, hashPassword } from "../src/auth.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of ["0001_marketplace.sql", "0002_communications.sql"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
  }
  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async first() { return sqlite.prepare(sql).get(...args) || null; },
        async all() { return { results: sqlite.prepare(sql).all(...args) }; },
        async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }; }
      };
    },
    async batch(statements) { for (const statement of statements) await statement.run(); }
  };
  const env = { DB, JWT_SECRET: "test-secret" };
  const tokens = {};
  for (const [id, role] of [["c", "customer"], ["w", "washer"], ["x", "customer"], ["a", "admin"]]) {
    sqlite.prepare("INSERT INTO users (id, first_name, last_name, email, password_hash, role) VALUES (?, ?, 'T', ?, 'unused', ?)")
      .run(id, id, `${id}@example.com`, role);
    tokens[id] = await createToken({ id }, env.JWT_SECRET);
  }
  sqlite.exec(`INSERT INTO lb_orders (id, customer_id, washer_id, pickup_address, total_cents, fee_cents, washer_cents)
    VALUES ('o', 'c', 'w', 'Street', 1000, 70, 930)`);
  async function call(id, path, body) {
    const response = await worker.fetch(new Request(`https://example.com/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${tokens[id]}` },
      ...(body ? { body: JSON.stringify(body) } : {})
    }), env);
    return { status: response.status, data: await response.json() };
  }
  return { sqlite, env, call };
}

test("order chat is private, idempotent, tracked as unread, and closes", async () => {
  const { sqlite, call } = await setup();
  const path = "comms/orders/o/messages";
  const message = { body: "Gate code is 12", client_id: "one" };
  assert.equal((await call("c", path, message)).status, 201);
  assert.equal((await call("c", path, message)).status, 201);
  assert.equal((await call("x", path)).status, 404);
  assert.equal((await call("x", path, message)).status, 404);
  assert.equal((await call("c", path, { body: "  ", client_id: "two" })).status, 400);

  const received = (await call("w", path)).data.messages;
  assert.equal(received.length, 1);
  assert.equal((await call("w", "comms/summary")).data.unread_messages, 1);
  assert.equal((await call("c", "comms/summary")).data.unread_messages, 0);
  assert.equal((await call("w", "comms/threads")).data.threads[0].unread, 1);
  await call("w", "comms/orders/o/read", { seq: received[0].seq });
  assert.equal((await call("w", "comms/summary")).data.unread_messages, 0);
  assert.equal((await call("w", "comms/threads")).data.threads[0].unread, 0);
  assert.equal((await call("w", `${path}?after=${received[0].seq}`)).data.messages.length, 0);

  sqlite.exec("UPDATE lb_orders SET status = 'cancelled' WHERE id = 'o'");
  assert.equal((await call("c", path, { body: "hello", client_id: "three" })).status, 409);
});

test("order events notify the right people", async () => {
  const { sqlite, call } = await setup();
  const bodies = async id => (await call(id, "comms/notifications")).data.notifications.map(n => n.body);
  assert.deepEqual(await bodies("w"), ["New laundry request"]);
  sqlite.exec("UPDATE lb_orders SET status = 'accepted'");
  assert.deepEqual(await bodies("c"), ["Order is now accepted"]);
  sqlite.exec("UPDATE lb_orders SET payment_status = 'submitted'");
  assert.deepEqual(await bodies("a"), ["A payment is waiting for review"]);
  sqlite.exec("UPDATE lb_orders SET payment_status = 'paid'");
  assert.equal((await bodies("c"))[0], "Payment confirmed");
  assert.deepEqual(await bodies("x"), []);
});

test("support tickets are private and replies notify the other side", async () => {
  const { call } = await setup();
  const created = await call("c", "comms/support", { subject: "Help", body: "Missing sock" });
  assert.equal(created.status, 201);
  const path = `comms/support/${created.data.ticket_id}`;
  assert.equal((await call("x", path)).status, 404);
  assert.equal((await call("w", path, { body: "hi" })).status, 404);
  assert.equal((await call("a", "comms/summary")).data.unread_notifications, 1);
  assert.equal((await call("a", path, { body: "Looking into it" })).status, 201);
  assert.equal((await call("c", "comms/summary")).data.unread_notifications, 1);
  assert.equal((await call("c", path)).data.messages.length, 2);
  assert.equal((await call("c", "comms/summary")).data.unread_notifications, 0);
});

test("message and login limits, security headers, and supported hash cost", async () => {
  const { env, call } = await setup();
  for (let i = 0; i < 30; i++) {
    assert.equal((await call("c", "comms/orders/o/messages", { body: "x", client_id: `${i}` })).status, 201);
  }
  assert.equal((await call("c", "comms/orders/o/messages", { body: "x", client_id: "over" })).status, 429);

  let last;
  for (let i = 0; i < 11; i++) {
    last = await worker.fetch(new Request("https://example.com/api/auth/login", {
      method: "POST", body: JSON.stringify({ email: "nobody@example.com", password: "wrong" })
    }), env);
  }
  assert.equal(last.status, 429);
  assert.equal(last.headers.get("X-Content-Type-Options"), "nosniff");
  // Production Workers throw above this; local runtimes do not.
  assert.ok(Number((await hashPassword("long-password-123")).split("$")[1]) <= 100000);
});
