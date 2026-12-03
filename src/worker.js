import {
  createToken,
  verifyToken,
  hashPassword,
  verifyPassword
} from "./js/auth.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return cors();
    }

    try {

      // REGISTER

      if (
        request.method === "POST" &&
        url.pathname === "/api/auth/register"
      ) {

        const body = await request.json();

        const id = crypto.randomUUID();

        const passwordHash =
          await hashPassword(body.password);

        const existing = await env.DB
          .prepare(
            "SELECT id FROM users WHERE email = ?"
          )
          .bind(body.email)
          .first();

        if (existing) {
          return json({
            success: false,
            message: "Email already exists"
          }, 400);
        }

        await env.DB
          .prepare(`
            INSERT INTO users (
              id,
              first_name,
              last_name,
              email,
              password_hash,
              role
            )
            VALUES (?, ?, ?, ?, ?, ?)
          `)
          .bind(
            id,
            body.first_name,
            body.last_name,
            body.email,
            passwordHash,
            "customer"
          )
          .run();

        const token = await createToken({
          id,
          email: body.email,
          role: "customer"
        });

        return json({
          success: true,
          token
        });
      }

      // LOGIN

      if (
        request.method === "POST" &&
        url.pathname === "/api/auth/login"
      ) {

        const body = await request.json();

        const user = await env.DB
          .prepare(`
            SELECT *
            FROM users
            WHERE email = ?
          `)
          .bind(body.email)
          .first();

        if (!user) {
          return json({
            success: false,
            message: "Invalid login"
          }, 401);
        }

        const valid =
          await verifyPassword(
            body.password,
            user.password_hash
          );

        if (!valid) {
          return json({
            success: false,
            message: "Invalid login"
          }, 401);
        }

        const token =
          await createToken(user);

        return json({
          success: true,
          token,
          user: {
            id: user.id,
            email: user.email,
            role: user.role,
            first_name: user.first_name,
            last_name: user.last_name
          }
        });
      }

      // CURRENT USER

      if (
        request.method === "GET" &&
        url.pathname === "/api/users/me"
      ) {

        const auth =
          request.headers.get("Authorization");

        if (!auth) {
          return json({
            success: false
          }, 401);
        }

        const token =
          auth.replace("Bearer ", "");

        const user =
          await verifyToken(token);

        if (!user) {
          return json({
            success: false
          }, 401);
        }

        return json(user);
      }

      // CREATE ORDER

      if (
        request.method === "POST" &&
        url.pathname === "/api/orders"
      ) {

        const auth =
          request.headers.get("Authorization");

        if (!auth) {
          return json({
            success: false
          }, 401);
        }

        const token =
          auth.replace("Bearer ", "");

        const user =
          await verifyToken(token);

        if (!user) {
          return json({
            success: false
          }, 401);
        }

        const body = await request.json();

        const orderId =
          crypto.randomUUID();

        await env.DB
          .prepare(`
            INSERT INTO orders (
              id,
              customer_id,
              service_type,
              pickup_method,
              status,
              estimated_weight,
              total_price
            )
            VALUES (
              ?, ?, ?, ?, ?, ?, ?
            )
          `)
          .bind(
            orderId,
            user.id,
            body.service_type,
            body.pickup_method,
            "pending",
            body.estimated_weight,
            body.total_price
          )
          .run();

        return json({
          success: true,
          orderId
        });
      }

      // LIST ORDERS

      if (
        request.method === "GET" &&
        url.pathname === "/api/orders"
      ) {

        const auth =
          request.headers.get("Authorization");

        if (!auth) {
          return json({
            success: false
          }, 401);
        }

        const token =
          auth.replace("Bearer ", "");

        const user =
          await verifyToken(token);

        if (!user) {
          return json({
            success: false
          }, 401);
        }

        const orders =
          await env.DB
            .prepare(`
              SELECT *
              FROM orders
              WHERE customer_id = ?
              ORDER BY created_at DESC
            `)
            .bind(user.id)
            .all();

        return json(orders.results);
      }

      return json({
        success: false,
        message: "Not Found"
      }, 404);

    } catch (err) {

      return json({
        success: false,
        error: err.message
      }, 500);

    }
  }
};

function json(data, status = 200) {
  return new Response(
    JSON.stringify(data),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "*",
        "Access-Control-Allow-Methods": "*"
      }
    }
  );
}

function cors() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "*"
    }
  });
}
