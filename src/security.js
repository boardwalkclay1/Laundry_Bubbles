export async function allow(db, scope, id, limit, seconds) {
  const now = Math.floor(Date.now() / 1000);
  const window = Math.floor(now / seconds);
  const row = await db.prepare(`INSERT INTO lb_rate_limits (key, count, expires) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count`)
    .bind(`${scope}:${id}:${window}`, (window + 1) * seconds).first();
  if (row.count === 1) {
    await db.prepare("DELETE FROM lb_rate_limits WHERE expires < ?").bind(now).run();
  }
  return row.count <= limit;
}

const APP_PAGES = /^\/pages\/(marketplace|messages|notifications|support|login|register)(\.html)?$/;

const CSP = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "frame-src https://www.openstreetmap.org",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

export function secure(response, path) {
  const result = new Response(response.body, response);
  result.headers.set("X-Content-Type-Options", "nosniff");
  result.headers.set("X-Frame-Options", "DENY");
  result.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  result.headers.set("Strict-Transport-Security", "max-age=31536000");
  result.headers.set("Permissions-Policy", "geolocation=(self), camera=(), microphone=()");
  // Legacy pages rely on inline scripts, so CSP covers only the rebuilt pages.
  if (APP_PAGES.test(path)) result.headers.set("Content-Security-Policy", CSP);
  return result;
}
