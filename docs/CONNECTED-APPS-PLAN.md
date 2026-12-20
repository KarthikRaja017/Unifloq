# Connected Apps Plan — Orynez products inside Unifloq

## Decision
Unifloq does **not** host the other apps. Each product stays deployed
separately (Vercel frontend + Render backend, as today). Unifloq is the
company hub: it connects to each product over its REST API, shows
role-scoped data widgets, answers chatbot questions, and deep-links
into the product for full work.

## Architecture
```
Browser (Unifloq UI + Assistant)
   │  Supabase JWT (shared identity)
   ▼
Unifloq Flask backend  ── API gateway / proxy ──►  NahiQ API (Render)
   │  RBAC + connector scopes enforced here        EasyBillz API
   │  service tokens server-side only              Trivon API
   │  audit log every cross-product read/write     Rivaa API
   ▼                                               ORYNEZ LEARN API
Supabase (roles, connector config, audit, cached KPIs)
```

Rules:
1. **Never expose product API keys to the browser.** Keys live in the
   Unifloq backend env / secret store; UI only ever sees masked values.
2. **SSO / shared JWT:** one Supabase Auth identity across products;
   Unifloq backend mints short-lived service tokens per product call.
3. **RBAC + data scopes:** role must be granted the connector *and*
   the data scope (e.g. EasyBillz `revenue` vs `orders`) in
   Master → Connectors / Connected Apps. Enforced in the backend
   proxy and mirrored in UI + chatbot. Denied = not visible at all.
4. **Open app:** deep link in a new tab to the product (SSO session
   carries over). Optional iframe embed only where the product's CSP
   (`frame-ancestors`) explicitly allows Unifloq's origin — default off.
5. **Live query vs sync:** KPIs are live-queried with a short cache
   (60s) in Unifloq; heavy/reporting data syncs nightly into Supabase.
6. **Webhooks:** products POST events (new order, low occupancy,
   appointment booked) to Unifloq → notifications + chatbot context.
7. **Audit:** every cross-product read/write is audit-logged
   (actor, product, scope, timestamp).

## API contract per product (to implement in each product)
```
GET {endpoint}/summary            -> { metrics: {...}, updated_at }
GET {endpoint}/metrics/{scope}    -> scope-specific JSON
Authorization: Bearer <service token>
```
Scopes: NahiQ restaurants/orders/settlements · EasyBillz
orders/revenue/menu · Trivon occupancy/residents/payments · Rivaa
appointments/billing/revenue · LEARN students/courses/progress.

## Phases
1. **Now (done):** Connected Apps tab + Master → Connectors, role/scope
   config, chatbot answers with clearly labelled demo data.
2. **API contract:** add `/summary` + scoped metrics endpoints and
   service-token auth to each product backend; connect one by one,
   starting EasyBillz + Trivon (already live).
3. **Live:** replace demo data, webhook events into Unifloq
   notifications, SSO deep links, optional embeds, nightly sync for
   reporting.
