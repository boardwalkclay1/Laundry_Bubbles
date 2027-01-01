# Laundry Bubbles

The Worker serves the static site and the marketplace API. Customers can find
available washers within a configurable 1–60 mile radius, select priced
services, and request a pickup. Washers set flat prices per unit, accept
requests, and update the order through delivery. The platform fee is 7% of the
order total, rounded to the nearest cent; the remaining 93% is the washer payout.
Payment processor fees and refunds must be handled separately.

## Setup

1. Install Wrangler using Cloudflare's instructions and configure access to the
   Cloudflare account. The D1 binding in `wrangler.toml` is named `DB`.
2. Before applying migrations to an existing database, back it up and inspect
   the existing `users` table. The Worker requires `id`, `first_name`,
   `last_name`, `email`, `password_hash`, `role`, `is_active`, and
   `is_verified`, with unique emails and defaults for the last two fields.
   The migration creates this table only if it does not exist; it does not alter
   or migrate an existing users table. Resolve incompatible schemas first.
3. Run `wrangler d1 migrations apply bubbles --local` for local development.
   After reviewing the migration and backing up the remote database, use
   `wrangler d1 migrations apply bubbles --remote` for the deployed database.
   The new `lb_` tables are separate from legacy order tables; existing orders
   are not imported.
4. Configure `JWT_SECRET` as a long random secret using `wrangler secret put
   JWT_SECRET`. Configure `PAYPAL_URL` using `wrangler secret put PAYPAL_URL`;
   use an HTTPS `paypal.me` or `paypal.com` payment link belonging to Laundry
   Bubbles. For local development put these values in an untracked `.dev.vars`
   file. Never commit secrets.
5. Register an account, then use an authorized D1 administrator to change
   that user's `role` to `admin`. Public registration cannot create admins.
   Make sure the existing users schema permits the `admin` role.
6. Run `wrangler dev` locally and deploy with `wrangler deploy` after reviewing
   the deployment configuration.

## Payment and payout

The link does **not** automatically collect a specified amount or verify a
transaction. After a washer accepts, the customer sends the exact order total
to the platform and submits the PayPal transaction ID. An admin must check the
transaction, amount, currency, and order reference in PayPal before confirming
payment in the marketplace. The washer can then update the order through
delivery. After delivery, an admin sends the washer payout outside the app and
marks it sent. Nothing automatically transfers the platform fee or washer
payout. Rejected payment submissions can be resubmitted. Refunds, disputes,
processor fees, payment reconciliation records, and cancellation after
acceptance require manual handling.

## Current limitations

The marketplace is a new, consolidated flow. Legacy client and washer pages
redirect to it when served by the Worker; other legacy pages are prototypes and
are not integrated. Messaging, notifications, scheduling, reviews, verification,
partner accounts, refunds, and automatic payments/payouts are not implemented
in the marketplace. Washer coordinates are stored rounded to two decimal
places, so distance and map markers are approximate. The map uses an
OpenStreetMap embed after selecting a washer.

This is not yet a production-ready marketplace: operational controls such as
rate limiting, account recovery, identity checks, audit logs, payment
reconciliation, and a full review of the existing deployment and database are
still needed. Never treat a customer-submitted transaction ID as proof of
payment.

Run the Worker lifecycle tests with Node.js 24 or newer:

```sh
node --test test/marketplace.test.mjs
```
