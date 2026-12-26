# Shishuvan Store — Babycare E-commerce Platform

Production-ready babycare e-commerce platform for **Shishuvan Store** with a Next.js storefront/admin UI, an Express API, MongoDB/Mongoose data layer, JWT auth, and Cashfree-ready payment architecture (**live payments remain disabled until KYC/merchant approval**).

## Stack

- **Frontend:** Next.js 14 (App Router), React, TypeScript, Tailwind CSS, Framer Motion
- **Backend:** Node.js, Express.js
- **Database:** MongoDB + Mongoose
- **Auth:** JWT (access + refresh tokens in HttpOnly cookies), bcrypt password hashing
- **API:** REST (`/api/*`)
- **Payments:** Cashfree integration-ready (disabled by default; no live transactions)

## Project structure

```text
backend/    # Express API, models, services, seed script, tests, preflight
frontend/   # Next.js storefront + admin dashboard + Playwright E2E
.github/    # CI workflow
```

## Key features

### Customer
- Lavender & Milk storefront with layered hero parallax, sticky brand story, scroll-driven product showcase, and a closing CTA transition (reduced-motion static equivalents included).
- Catalog with search, age/gender/category/price/availability filters.
- Age-specific variants as purchasable units (variant owns price/SKU/stock; cart/orders store `variantId`).
- Auth gate before shopping/cart/checkout.
- Cart (DB-persisted), coupon application, gift wrap/custom message extras, checkout.
- Order placement creates a **pending payment** order (no live Cashfree charge). Stock is reserved at placement.
- Customer account: profile, order history/detail/invoice timeline, review submission.

### Admin
- Dashboard KPIs, inventory movements, CSV import, customer directory, order/payment reconciliation.
- Discounts/coupons, store settings, catalog/CMS management.
- **Homepage editor** (`/admin/home`): edit every landing-page section (hero, marquee, age stages, category tiles, seasonal highlight heading, scroll showcase, featured heading/CTA, brand-story chapters, promise values, testimonial/FAQ headings, closing CTA, newsletter, social/WhatsApp/announcement links).
- **Content CMS** (`/admin/cms`): manage carousel items, FAQs, testimonials, and featured product selections.

## Local setup

### Prerequisites
- Node.js 20+
- MongoDB running locally (or a MongoDB URI). Local `mongod` is also used by the self-contained test/E2E stack.

### 1) Backend

```bash
cd backend
cp .env.example .env
npm install
npm run seed
npm run dev
```

Backend runs on `http://localhost:5001`.

### 2) Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Frontend runs on `http://localhost:3000`.

## Development credentials (seeded)

> **Development only. Change before any production deployment.**

- **Admin:** `admin@shishuvanstore.com` / `Admin@12345`
- **Customer:** `customer@shishuvanstore.com` / `Customer@12345`

The seed script is idempotent (safe to re-run; does not reset passwords) and refuses to run in production unless explicitly allowed.

## Homepage CMS editing guide

1. Sign in as admin and open **Admin → Homepage Editor** (`/admin/home`).
2. Pick a section tab (Hero, Marquee, Age stages, Categories, Highlights, Showcase, Featured, Brand story, Values, Testimonials, FAQs, Closing CTA, Newsletter, Links & bar).
3. Edit text, CTAs, links, or images.
   - Images accept a site-relative path (`/images/...` or uploaded `/uploads/...`) or an `https://` URL.
   - Links accept site-relative paths (`/shop?...`), `#anchors`, or `https://` URLs.
   - Use **Upload image** to upload a validated image (jpg/png/webp/gif/avif); the editor stores the returned `/uploads/...` path.
4. For repeatable sections (stages, category tiles, showcase cards, story chapters, value cards, trust badges, marquee phrases) use **Add / Remove / ↑ / ↓**.
5. Click **Save homepage**. The public homepage reads the same content from `GET /api/catalog/landing` (`home` field) and updates on reload.
6. Use **Reset to defaults** to restore the original seeded homepage content.
7. Carousel items, FAQ Q&A rows, testimonial rows, and featured-product selection are managed in **Admin → Content (CMS)** (`/admin/cms`).

Notes:
- The `/api/catalog/landing` contract is additive: existing `carousel`, `featuredProducts`, `testimonials`, and `faqs` fields remain unchanged.
- Homepage content is validated server-side (Zod, strict keys, safe URLs, bounded lengths/counts) and uses optimistic concurrency (`revision`) to prevent accidental overwrites.

## Cashfree note (important)

Cashfree is **not enabled**. Checkout places a pending order and records a clear “payment not yet available / pending KYC approval” note. No live transaction is initiated.

Do not enable `CASHFREE_ENABLED=true` until KYC/merchant approval is complete and server-side order creation + webhook signature verification + amount reconciliation are configured.

## Production preflight

```bash
cd backend
npm run check:prod
# optional live checks:
npm run check:prod -- --url https://your-api.onrender.com
```

The preflight fails on missing/placeholder secrets, insecure cookie config, non-HTTPS client URL, localhost Mongo URI in production, or Cashfree being enabled before approval. Live mode also checks `/api/health/ready` and confirms homepage CMS content is seeded.

## Tests and checks

### Backend

```bash
cd backend
npm run lint      # syntax-check backend/src, tests, scripts
npm run test      # node:test (CMS validation + local MongoDB integration)
npm run check:prod
```

### Frontend

```bash
cd frontend
npm run lint
npm run typecheck
npm run build
```

### Playwright E2E

The Playwright config boots a self-contained local stack (temporary `mongod`, seeded DB, backend API, frontend server) when ports are free.

```bash
cd frontend
npm install
npx playwright install chromium
npm run test:e2e
```

E2E coverage includes:
- core routes (`/`, `/shop`, product detail, `/cart`, `/checkout`, `/login`, `/register`, `/account`)
- console error / broken image / horizontal overflow checks (desktop/tablet/mobile viewports)
- scroll-driven brand story behavior and reduced-motion static equivalents
- admin CMS edit -> homepage reflection
- customer commerce flow (login, add to bag, cart, checkout, pending/Cashfree-disabled confirmation)

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on pushes/PRs: backend lint + tests, frontend typecheck/lint/build, Playwright desktop smoke, production dependency audit (reporting), and a tracked-file secret scan.

## Production deployment (Vercel + Render)

Authentication uses the **same-origin API proxy** pattern (Option A): the browser calls `/api/*` on the Vercel frontend origin, and Next rewrites those requests to the Render backend. This keeps HttpOnly auth cookies first-party with `SameSite=Lax; Secure`, avoiding cross-site cookie blocking.

Do not set `NEXT_PUBLIC_API_URL` to the Render URL in production. That makes browser auth cross-site, so `SameSite=Lax` refresh cookies are not sent and `/api/auth/me` and `/api/auth/refresh` return 401.

### Backend (Render Web Service)
- Root directory: `backend`
- Build command: `npm install`
- Start command: `npm start`
- Required environment variables:
  - `NODE_ENV=production`
  - `MONGODB_URI=<production MongoDB Atlas URI>`
  - `CLIENT_URL=https://<exact-vercel-production-domain>` (used for the CORS allowlist; no trailing slash)
  - `CLIENT_URLS=` optional comma-separated list if additional Vercel preview/custom origins must be allowed
  - `JWT_ACCESS_SECRET=<long random value>` and `JWT_REFRESH_SECRET=<different long random value>`
  - `COOKIE_SECURE=true`, `COOKIE_SAMESITE=lax`
  - `CASHFREE_ENABLED=false` (until KYC approval)
  - override `ADMIN_SEED_PASSWORD` / `CUSTOMER_SEED_PASSWORD` before seeding production

### Frontend (Vercel)
- Framework preset: Next.js
- Build command: `npm run build`
- Required environment variables:
  - `NEXT_PUBLIC_API_URL=/api` (browser uses same-origin API proxy)
  - `BACKEND_ORIGIN=https://shishuvan.onrender.com` (server-side rewrite target; not exposed to the browser)
- Redeploy Vercel after changing `NEXT_PUBLIC_*` variables.

### Local development
- `frontend/.env.local`: `NEXT_PUBLIC_API_URL=/api`, `BACKEND_ORIGIN=http://localhost:5001`. Keep browser requests on `/api`; direct backend URLs bypass the same-origin proxy and do not support the production cookie model.
- `backend/.env`: `CLIENT_URL=http://localhost:3000`, `NODE_ENV=development`, `COOKIE_SECURE=false`, `COOKIE_SAMESITE=lax`.

After deploy:
- run `npm run seed` once against the production DB (with production-safe env values and changed seed passwords),
- run `npm run check:prod -- --url https://shishuvan.onrender.com`,
- verify `/`, `/shop`, `/product/:slug`, `/cart`, `/checkout`, `/admin/home`, `/api/health/ready`, and login -> reload -> `/api/auth/me` 200 -> logout.

## Security notes

- Never commit `.env` files or secrets.
- JWT secrets must be long random values; seed passwords must be changed before production.
- Auth cookies are HttpOnly; production uses secure cookies with SameSite=Lax for the same-origin proxy. Do not use SameSite=None without adding CSRF defenses.
- CORS origins are driven by `CLIENT_URL` / `CLIENT_URLS` (exact allowlist, credentials enabled); never use `*`.
- Uploads are MIME + magic-byte validated and served with nosniff/immutable headers.
- CMS URLs are allowlisted to safe site-relative or `https://` targets.
- Cashfree remains disabled until KYC/merchant approval is complete.
