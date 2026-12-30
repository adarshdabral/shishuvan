# Shishuvan Store — Babycare E-commerce Platform

Production-ready babycare e-commerce platform for **Shishuvan Store** with a Next.js storefront/admin UI, an Express API, MongoDB/Mongoose data layer, JWT auth, and server-side Razorpay payment integration.

## Stack

- **Frontend:** Next.js 14 (App Router), React, TypeScript, Tailwind CSS, Framer Motion
- **Backend:** Node.js, Express.js
- **Database:** MongoDB + Mongoose
- **Auth:** JWT (access + refresh tokens in HttpOnly cookies), bcrypt password hashing
- **API:** REST (`/api/*`)
- **Payments:** Razorpay (server-side order creation, HMAC signature verification, amount reconciliation, signed webhooks)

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
- Public catalog, product/review, search, and guest-cart access; sign-in is required only to place an order.
- Guest carts persist in the browser and merge by variant into the account cart after sign-in; checkout address details survive the redirect.
- Authenticated cart (DB-persisted), coupon application, gift wrap/custom message extras, checkout.
- Checkout creates a server-side payment order for the exact validated total and opens a ShishuVan-branded payment flow; stock is reserved at checkout, failed payments release the reservation and support retry without duplicate orders.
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
   - Use **Upload image** to upload a validated image (jpg/png/webp/gif/avif); local development keeps `/uploads/...` paths, while production returns immutable Cloudflare R2 URLs.
4. For repeatable sections (stages, category tiles, showcase cards, story chapters, value cards, trust badges, marquee phrases) use **Add / Remove / ↑ / ↓**.
5. Click **Save homepage**. The public homepage reads the same content from `GET /api/catalog/landing` (`home` field) and updates on reload.
6. Use **Reset to defaults** to restore the original seeded homepage content.
7. Carousel items, FAQ Q&A rows, testimonial rows, and featured-product selection are managed in **Admin → Content (CMS)** (`/admin/cms`).

Notes:
- The `/api/catalog/landing` contract is additive: existing `carousel`, `featuredProducts`, `testimonials`, and `faqs` fields remain unchanged.
- Homepage content is validated server-side (Zod, strict keys, safe URLs, bounded lengths/counts) and uses optimistic concurrency (`revision`) to prevent accidental overwrites.

## Payments (Razorpay)

Checkout uses a server-side payment flow:

1. `POST /api/orders/checkout` validates cart, stock, and totals, reserves stock, creates a provider order for the exact amount, and returns the public key ID plus order/payment metadata (`idempotencyKey` prevents duplicate checkouts).
2. The browser completes payment, then `POST /api/orders/:id/verify-payment` verifies the HMAC-SHA256 signature on `order_id|payment_id`, fetches the payment server-side, and reconciles order ID, amount, currency, and captured status before marking the order paid/confirmed.
3. `POST /api/orders/:id/fail-payment` releases reserved stock and coupon usage; `POST /api/orders/:id/retry-payment` re-reserves stock and creates a fresh provider order on the same order record.
4. `POST /api/webhooks/razorpay` verifies the `X-Razorpay-Signature` HMAC-SHA256 against the raw request body using `RAZORPAY_WEBHOOK_SECRET` and reconciles payment events asynchronously.

Operational environment variables:
- **Persistent media (Cloudflare R2 required in production):** set `MEDIA_STORAGE=r2` (default when `NODE_ENV=production`) plus `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`. Every admin upload is stored in R2 and returns an absolute public URL that is saved in the database, so the asset appears across the whole website for all users and survives restarts/redeploys. Production startup fails fast if R2 variables are missing. Run `node backend/scripts/syncUploadsToR2.js` to copy existing local `/uploads` files into R2. Local disk storage (`MEDIA_STORAGE=local` or development/test default) is only for development and tests.
- **Payments (optional until configured):** live Razorpay requires `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. When unset, checkout fails cleanly with HTTP 503 before reserving stock and the storefront shows "Payments temporarily unavailable".
- **Notifications (optional until configured):** `NOTIFICATION_WEBHOOK_URL` enables external customer email/SMS and password-reset delivery. When unset, notifications stay in the in-app inbox and staff can reset passwords from **Admin → Users & Access**.
- `node backend/scripts/backfillAgeGroups.js --dry-run` / `--apply` / `--revert`: derive or revert global age-group tags from verified variant age ranges.

Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` on the backend only. The public key ID is returned by the checkout endpoint; **never expose the key secret or webhook secret to the frontend**. In the payment provider dashboard, configure the webhook URL `https://<your-api-host>/api/webhooks/razorpay` and subscribe to `payment.captured`, `payment.failed`, and relevant order events. Customer-facing checkout copy is ShishuVan-branded and does not mention the gateway name.

In `NODE_ENV=test`, a simulated adapter runs with no external calls or secrets sent to the browser so automated tests can cover checkout, verification, failure, retry, and webhooks.

## Production preflight

```bash
cd backend
npm run check:prod
# optional live checks:
npm run check:prod -- --url https://your-api.onrender.com
```

The preflight fails on missing/placeholder or reused JWT secrets, insecure cookie config, non-HTTPS client URL, localhost Mongo URI in production, missing `MEDIA_STORAGE=r2`/R2 credentials, or the legacy Cashfree flag being enabled. It warns (without failing) when live payments or external notifications are not configured yet. Live mode (`--url`) also checks `/api/health/ready` and confirms homepage CMS content is seeded.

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
- scroll-driven brand story and product showcase behavior and reduced-motion static equivalents
- admin CMS edit -> homepage reflection
- customer commerce flow (login, add to bag, cart, checkout, payment confirmation, no gateway branding)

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
  - `MEDIA_STORAGE=r2`
  - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`
  - `R2_PUBLIC_BASE_URL=https://<public-media-domain>` (HTTPS custom domain attached to the R2 bucket)
  - `RAZORPAY_KEY_ID=<provider public key ID>`
  - `RAZORPAY_KEY_SECRET=<provider key secret>` (backend only)
  - `RAZORPAY_WEBHOOK_SECRET=<webhook secret set in the provider dashboard>`
  - In the provider dashboard, set the webhook URL to `https://shishuvan.onrender.com/api/webhooks/razorpay` and subscribe to `payment.captured` and `payment.failed` events
  - override `ADMIN_SEED_PASSWORD` / `CUSTOMER_SEED_PASSWORD` before seeding production

#### Cloudflare R2 media setup
1. Create an R2 bucket for public storefront media.
2. Create an R2 API token restricted to that bucket with object read/write permissions; set its account ID, access key ID, and secret on Render.
3. Attach a Cloudflare-managed custom domain to the bucket and set that HTTPS origin as `R2_PUBLIC_BASE_URL`. Keep bucket administration private; serve only intended public image assets through the custom domain.
4. Set `MEDIA_STORAGE=r2` and all five `R2_*` values on Render, then deploy the backend. The backend refuses to start in production if R2 configuration is incomplete.
5. Before retiring any existing Render upload disk/files, run `node scripts/migrateUploadsToR2.js` from the backend directory on the existing service. It copies old files under the same `/uploads/<filename>` keys without deleting local copies or changing MongoDB references. The backend continues serving local legacy files and redirects migrated legacy paths to R2.

Uploads use unique timestamp/random filenames and immutable cache headers. Replacing an image stores a new URL, so browser/CDN caches cannot keep showing the previous asset.

### Frontend (Vercel)
- Framework preset: Next.js
- Build command: `npm run build`
- Required environment variables:
  - `NEXT_PUBLIC_API_URL=/api` (browser uses same-origin API proxy)
  - `BACKEND_ORIGIN=https://shishuvan.onrender.com` (server-side rewrite target; not exposed to the browser)
- Redeploy Vercel after changing `NEXT_PUBLIC_*` variables.

### Local development
- `frontend/.env.local`: `NEXT_PUBLIC_API_URL=/api`, `BACKEND_ORIGIN=http://localhost:5001`. Keep browser requests on `/api`; direct backend URLs bypass the same-origin proxy and do not support the production cookie model.
- `backend/.env`: `CLIENT_URL=http://localhost:3000`, `NODE_ENV=development`, `MEDIA_STORAGE=local`, `COOKIE_SECURE=false`, `COOKIE_SAMESITE=lax`.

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
- Razorpay secrets stay on the backend; browser requests carry only the public key ID and a short-lived server-created order reference. Signatures are validated with constant-time comparison and payment amounts are reconciled against the order total.
