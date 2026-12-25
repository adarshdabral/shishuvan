# Shishuvan Store — Babycare E-commerce Platform

Production-ready babycare e-commerce platform for **Shishuvan Store** with a Next.js storefront/admin UI, Express.js API, MongoDB/Mongoose data layer, JWT auth, and Cashfree-ready payment architecture (live payments disabled until KYC approval).

## Stack

- **Frontend:** Next.js 14 (App Router), React, TypeScript, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB + Mongoose
- **Auth:** JWT (access + refresh tokens in HttpOnly cookies), bcrypt password hashing
- **API:** REST (`/api/*`)
- **Payments:** Cashfree integration-ready (disabled by default; no live transactions)

## Project structure

```text
backend/    # Express API, Mongoose models, seed script
frontend/   # Next.js storefront + admin dashboard
```

## Key features implemented

### Customer
- Approved landing page sections: carousel, featured products, testimonials, FAQs, WhatsApp/social links, shopping entry point.
- **Auth gate before shopping:** clicking Shop redirects unauthenticated users to login/register and returns them to `/shop` after auth.
- JWT auth: register, login, logout, refresh, protected routes.
- Shop catalog with search, age/gender/category/price/availability filters, sorting, pagination-ready API.
- **Age-specific variants as purchasable units:** each variant has its own age range, price, SKU, stock. Cart/orders store `variantId`.
- Product detail with variant selector; price/SKU/stock update on variant change.
- Cart (DB-persisted per user), coupon application, checkout, invoice preview.
- **Coupon minimum-order-value (MOV) reminder:** when a coupon requires a higher spend, the cart shows a reminder popup with the shortfall and a progress bar; applying a below-threshold coupon also opens the reminder instead of a plain error.
- **Gift wrap + custom message before checkout:** customers can opt into gift wrapping and add a handwritten note on the cart and checkout pages. Prices are set in admin settings and always enforced server-side.
- Unified light/dark theme driven by CSS variables (one palette shared by Tailwind utilities and global styles).
- Order placement creates **pending payment** order (no live Cashfree charge). Stock is reserved at placement and released on eligible cancellation.
- Customer account: profile, order history/detail/invoice timeline (including gift extras), review submission.

### Admin
- Dashboard KPIs (revenue from paid orders only), trends, category sales, low-stock list, notifications.
- Product/category management.
- Variant management (age range, price, discounted price, SKU, stock, threshold).
- Inventory adjustments + movement history.
- CSV template download + CSV import (dry-run validation, row errors, SKU-based upsert).
- Customer directory + customer detail/segments.
- Order management with status transitions and manual payment-status reconciliation notes.
- Discounts (automatic) and Coupons (code-based) with validation rules.
- CMS: carousel, FAQs, testimonials, featured products (scoped as agreed).
- **Store Settings page** (`/admin/settings`): enable/disable gift wrap and custom message, set their labels, descriptions, prices and max length. Changes are cached briefly and invalidated immediately on save; storefront reads a public subset via `GET /api/catalog/settings`.
- Notifications (new orders/customers/stock/order/payment events).

## Local setup

### Prerequisites
- Node.js 18+
- MongoDB running locally (or a MongoDB URI)

### 1) Backend

```bash
cd backend
cp .env.example .env   # if not already present
npm install
npm run seed           # creates dev admin/customer + sample catalog/CMS data
npm run dev
```

Backend runs on `http://localhost:5001`.

### 2) Frontend

```bash
cd frontend
cp .env.example .env   # if not already present
npm install
npm run dev
```

Frontend runs on `http://localhost:3000`.

## Development credentials (seeded)

> **Development only. Change before any production deployment.**

- **Admin:** `admin@shishuvanstore.com` / `Admin@12345` (username: `admin`)
- **Customer:** `customer@shishuvanstore.com` / `Customer@12345` (username: `customer`)

The seed script is **idempotent** (safe to re-run; does not duplicate users or reset passwords) and refuses to run when `NODE_ENV=production`.

## Cashfree note (important)

Cashfree is **not enabled**. The code includes a payment abstraction/config placeholders, but:
- no live payment session is created,
- no fake successful payment is recorded,
- orders are created with `paymentStatus=pending` and a clear "payment not available / KYC pending" message,
- gateway secrets are server-side env vars only.

To enable later: complete KYC, set `CASHFREE_ENABLED=true` and credentials, implement server-side order/session creation + webhook signature verification + idempotent confirmation.

## Critical age-variant test case (seeded)

Product **ABC Babycare Product** includes:
- `2-6 months` (SKU `ABC-02`) — ₹345
- `1-2 years` (SKU `ABC-12`) — ₹250
- `3-4 years` (SKU `ABC-34`) — ₹123

Verify in UI/API:
1. Filter shop by `3-4 years` => ABC shows ₹123.
2. Filter by `2-6 months` => ABC shows ₹345.
3. Select variant on product page => price/SKU/stock update.
4. Add to cart => cart line references selected variant.
5. Checkout => order item stores selected variant SKU/age/price snapshot; stock reserved from that variant only.

## Security notes

- Passwords hashed with bcrypt; never stored/plaintext.
- JWT access/refresh tokens in HttpOnly cookies; refresh tokens hashed in DB; logout revokes refresh token.
- Role-based admin protection (`requireAuth` + `requireRole('admin')`).
- Server-side validation (Zod) and centralized error handling.
- CORS locked to client origin with credentials.
- Rate limiting on auth endpoints.
- Order totals/prices revalidated server-side; client prices are not trusted.
- Gift wrap/custom-message charges and coupon eligibility are re-resolved from admin settings server-side at checkout; client-supplied values are never trusted.
- Coupon usage is claimed atomically during checkout (no non-transactional fallback in production).
- Baseline API rate limiting plus stricter limits on auth/coupon endpoints.
- In production `COOKIE_SECURE` is forced on and `CLIENT_URL` is required; 5xx errors are logged.

## Useful scripts

Backend:
- `npm run dev` — start API (watch)
- `npm run start` — start API
- `npm run seed` — seed dev data

Frontend:
- `npm run dev` — Next dev server
- `npm run build` — production build
- `npm run start` — run production build

## Deployment checklist

- Set strong `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`.
- Set production `MONGODB_URI`, `CLIENT_URL`, `NODE_ENV=production`.
- Use HTTPS and `COOKIE_SECURE=true`.
- Change/remove development seed credentials.
- Set gift wrap/custom message prices and enablement in Admin → Settings before going live (defaults: wrap ₹49, message free, max 200 chars).
- Configure Cashfree secrets only on server after KYC; enable webhooks with signature verification. Keep `CASHFREE_ENABLED=false` until KYC is approved.
- Review CORS, rate limits, and backup/monitoring.
- Frontend fonts are self-hosted in `frontend/src/fonts`, so builds need no external font service.
