# ShishuVan Store — Project Knowledge Base

Repository-level implementation reference for coding agents. This document describes the checked-in source and configuration; it is not a substitute for deployment access, provider dashboards, or production database inspection.

**Last source inspection:** 2026-12-31
**Project:** ShishuVan babycare and kidswear e-commerce storefront with customer accounts and an admin console.

## Contents

1. [Product and architecture](#product-and-architecture)
2. [Technology and versions](#technology-and-versions)
3. [Repository map](#repository-map)
4. [Data model](#data-model)
5. [API and access control](#api-and-access-control)
6. [Business workflows](#business-workflows)
7. [Integrations, media, and payments](#integrations-media-and-payments)
8. [Configuration and environment](#configuration-and-environment)
9. [UI and design conventions](#ui-and-design-conventions)
10. [Deployment and operations](#deployment-and-operations)
11. [Development, tests, and build](#development-tests-and-build)
12. [Implementation status and constraints](#implementation-status-and-constraints)
13. [Documentation and verification notes](#documentation-and-verification-notes)

## Product and architecture

ShishuVan is a direct-to-consumer babycare/kidswear store. Customers can browse products by category and age, choose a purchasable age/size variant, manage carts and wishlists, place orders, and review eligible products. Store staff manage catalog, inventory, fulfillment, promotions, homepage content, and users through the admin UI.

The application is a two-part JavaScript/TypeScript system:

- `frontend/`: Next.js App Router application. Public storefront, customer account, and admin pages are rendered by the same app.
- `backend/`: Express REST API. Mongoose models persist application data in MongoDB.
- Browser API calls use `/api` on the frontend origin. Next.js rewrites `/api/*` and `/uploads/*` to the backend configured by `BACKEND_ORIGIN`; this keeps browser auth cookies first-party.

The API is the authority for authentication, permissions, inventory, coupons/discounts, checkout calculations, payment confirmation, and order states. Do not duplicate those rules as trusted client-side logic.

## Technology and versions

Versions below are declared in the manifests; `^` denotes a semver range. Lockfiles (`backend/package-lock.json`, `frontend/package-lock.json`) pin resolved packages.

| Area | Stack |
|---|---|
| Runtime | Node.js 20 in CI; repository setup docs specify Node.js 20+. |
| Frontend | Next.js `14.2.25`, React/React DOM `18.3.1`, TypeScript `^5.8.2`, Tailwind CSS `^3.4.17`, Framer Motion `^15.0.3`. |
| Frontend tooling | ESLint `^8.57.1`, `eslint-config-next` `14.2.25`, PostCSS `^8.5.3`, Autoprefixer `^10.4.20`, Playwright Test `^1.52.0`, `@types/node` `^20.17.24`, `@types/react` `^18.3.18`, `@types/react-dom` `^18.3.5`. |
| Backend | Node.js ES modules, Express `^4.21.2`, Mongoose `^8.10.1`, MongoDB. |
| Backend libraries | Zod `^3.24.2`, `jsonwebtoken` `^9.0.2`, `bcryptjs` `^2.4.3`, Multer `^1.4.5-lts.1`, AWS SDK S3 client `^3.1197.0`, `csv-parse` `^5.6.0`, `express-rate-limit` `^7.5.0`, Helmet `^8.0.0`, CORS `^2.8.5`, `dotenv` `^16.4.7`, `cookie-parser` `^1.4.7`, Morgan `^1.10.0`, Nano ID `^5.1.2`. |

`package.json` files are private package roots. There is no root package manifest or shared workspace runner.

## Repository map

### Backend

- `backend/src/server.js` — Express app, middleware, health endpoints, route mounts, startup.
- `backend/src/config/env.js`, `db.js`, `defaultHomeContent.js` — environment validation/defaults, MongoDB connection, homepage defaults.
- `backend/src/routes/` — endpoint declarations and route-level authentication/role gates (`authRoutes.js`, `catalogRoutes.js`, `cartRoutes.js`, `orderRoutes.js`, `profileRoutes.js`, `adminRoutes.js`, `webhookRoutes.js`).
- `backend/src/controllers/` — request parsing, domain operations, and JSON responses. Admin functionality is split across admin controllers.
- `backend/src/models/` — Mongoose schemas and persistence relations.
- `backend/src/services/` — payment gateways, media storage, discounts, homepage validation/cache, settings, reviews, notifications.
- `backend/src/middleware/` — JWT authentication/role checks and centralized HTTP error conversion.
- `backend/src/utils/` — async controller wrapper, typed HTTP error, pricing, token helpers, optional Mongo transaction helper.
- `backend/src/lib/ageGroups.js` — built-in age-group options, custom-label normalization, and variant-range derivation.
- `backend/src/seed/seed.js` — idempotent development data seeder.
- `backend/scripts/` — production preflight, secret scan, E2E stack, age-group backfill, and local-upload-to-R2 migration/sync.
- `backend/tests/` — Node built-in test runner tests, including integration, upgrades, media, and secret scanning.

### Frontend

- `frontend/src/app/` — App Router pages. Public routes include `/`, `/shop`, `/product/[slug]`, `/cart`, `/checkout`, `/policies/[slug]`; account routes include `/account`, `/account/orders/[id]`, `/account/notifications`; auth routes include `/login`, `/register`, `/forgot-password`, `/reset-password`; admin routes are under `/admin`.
- `frontend/src/components/` — shared chrome and features: `Header`, `Footer`, `ProductCard`, `ProductImage`, `AdminShell`, `Protected`, `GiftOptions`, auth frame, homepage scrollytelling, and admin editors.
- `frontend/src/lib/api.ts` — JSON and multipart API client, credentials, refresh-and-retry, upload progress, INR formatter.
- `frontend/src/lib/auth.tsx` — React auth context, role-safe post-login routing, session restoration.
- `frontend/src/lib/cartSync.ts`, `guestCart.mjs`, `wishlistSync.ts` — guest persistence and account merge/sync.
- `frontend/src/lib/siteContent.tsx` — public CMS/site content loading.
- `frontend/src/app/globals.css`, `frontend/tailwind.config.ts` — shared visual tokens, component styles, responsive behavior.
- `frontend/src/fonts/` — self-hosted Jost and Cormorant Garamond font files.
- `frontend/tests/` — API configuration, CMS, and guest cart tests; `tests/e2e/` contains storefront Playwright coverage.
- `frontend/next.config.mjs` — validates API origin settings and rewrites API/upload requests to the backend.

Root `README.md` is local setup and operations guidance; `ADMIN_USER_MANUAL.md` is admin usage documentation; `AI_PRODUCT_EXPERIENCE_AUDIT.md` is a dated product audit, not a live runtime monitor.

## Data model

MongoDB schemas are in `backend/src/models/`. References below are Mongoose `ObjectId` refs unless noted. Timestamps are enabled for most schemas.

| Model(s) | Main fields and relationships |
|---|---|
| `User` | name, unique email/optional username, hashed password (`select: false`), role (`customer`/`admin`), active flag, address subdocuments, token version, last login. Passwords are bcrypt-hashed before save. |
| `Category` | unique slug, name, description/image, active flag, sort order. |
| `Product` | unique slug, category ref, description, gender, product-level `ageGroups` (built-in or admin-defined labels, max 20 labels of at most 40 characters) and `ageGroupSource`, images/specifications/attributes/tags, active/archive/featured flags, rating/count/sales aggregates. Has text and active/archive indexes. |
| `ProductVariant` | product ref, unique SKU, age label and min/max months, INR price/discounted price, stock/low-stock threshold, attributes/images/active flag. Variant is the price/stock-bearing unit; `effectivePrice` is virtual. |
| `Cart` | unique user ref, item subdocuments containing product and variant refs, quantity and display snapshots; coupon code, gift-wrap flag, custom message. Checkout re-reads authoritative variant/pricing data. |
| `Order` | user ref, unique order number and optional unique idempotency key, item snapshots with product/variant refs, shipping-address snapshot, subtotal/discount/coupon/shipping/extras/tax/grand total, currency, payment and fulfillment statuses, inventory reservation status, status history, provider/order identifiers, timestamps and cancellation/return fields. |
| `Payment` | order/user refs, provider, provider order/payment IDs, amount/currency/status, idempotency key, raw provider response and verification timestamp. |
| `InventoryMovement` | product/variant/order/actor refs, SKU, previous/new stock, delta, reason/type/note. Tracks manual adjustments, reservations, releases, and confirmation movements. |
| `Coupon`, `CouponRedemption` | coupon code/type/value, schedule, usage limits/count, min/max discount and product/category scopes; redemption records coupon, user, order, and discount amount. |
| `Discount` | automatic percentage/fixed discount, active date window, min/max discount, product/category/age-group scope, priority. |
| `Review` | product/user/order refs, 1–5 rating, text, verified-purchase and moderation flags; one review per user/product unique index. |
| `Refund` | order/payment/user/actor refs, amount, provider/offline type, pending/processed state, provider refund ID/reference/reason. |
| `Content` exports | `CarouselItem`, `FAQ`, `Testimonial`, `FeaturedProduct`, and singleton `HomeContent`. Home content is structured `Mixed` data with a revision; service-level Zod schema validates it. |
| `Settings` | singleton store settings for gift wrap and custom-message enablement, price, labels, and length limit. |
| `Notification`, `CustomerNotification` | staff and per-customer in-app notices; read flags/timestamps, links and optional metadata. |
| `NewsletterSubscriber` | unique normalized email, consent, source, unsubscribe timestamp. |
| `Wishlist` | user/product refs, unique compound index per user/product. |
| `RefreshToken` | user, hashed token, expiry, revocation/replacement metadata and originating IP; TTL index on expiry. |
| `PasswordResetToken` | user, hashed single-use token, expiry/used timestamp and originating IP. |
| `ActivityLog` | actor, action, entity type/ID, summary and optional metadata. |

Relationships are deliberately snapshot-heavy in `Order`: historical line names, SKUs, selected variant labels, image URLs, address, and monetary totals are retained rather than recalculated from future catalog edits. Product/variant references still support operational links. Schema definitions are the final source for constraints/defaults.

## API and access control

All API routes are mounted at `/api`. Most success responses are JSON with `success: true`; errors use `{ success: false, message, details? }`. Validation uses Zod and responds with 400; not-found, conflict, auth, and unexpected errors are normalized by `backend/src/middleware/errorHandler.js`. Some webhook responses intentionally use `{ received: true, ... }`.

Authentication is cookie-based. Browser requests include credentials. `accessToken` and rotating `refreshToken` cookies are HttpOnly; the separate `shishuvan_session` hint is non-sensitive and not an auth credential.

Checkout accepts a validated `shippingAddress` plus optional `couponCode`, `saveAddress`, and `idempotencyKey`; success returns `{ success, order, payment }`. Image uploads use multipart field `file` or repeated `files`; CSV upload routes use multipart field `file`. Other endpoint-specific validation and response fields are defined in the controller schemas/handlers. The API has a global rate limit, stricter limits for login/register/refresh and coupon application, and standard security headers.

### Public and customer routes

| Prefix | Methods and paths |
|---|---|
| `/api/health` | `GET /` liveness; `GET /ready` reports Mongo readiness. |
| `/api/auth` | `POST /register`, `/login`, `/refresh`, `/logout`, `/logout-all`; `GET /me`; `POST /forgot-password`, `/reset-password`. `GET /me` and `/logout-all` require auth. |
| `/api/catalog` | `GET /landing`, `/categories`, `/filters/meta`, `/settings`, `/products`, `/products/:slug`; `POST /cart-quote`, `/newsletter/subscribe`. Filter metadata combines built-in age presets with custom labels currently used by active products. Product/catalog routes and quote are public. |
| `/api/cart` | `GET /`, `POST /items`, `/merge`, `/coupon`; `PATCH /items/:itemId`; `PUT /extras`; `DELETE /items/:itemId`, `/`, `/coupon`. Requires customer or admin session. |
| `/api/orders` | `POST /checkout`, `/verify-payment`, `/fail-payment`, `/retry-payment`; `GET /my`, `/my/:id`; `POST /my/:id/cancel`, `/my/:id/return-request`. Requires auth; commerce endpoints are customer-role gated. |
| `/api/profile` | `GET /me`, `/my-reviews`, `/wishlist`, `/notifications`; `PUT /me`, `/password`, `/addresses/:addressId`; `POST /addresses`, `/reviews`, `/wishlist`; `PUT /addresses/:addressId`; `DELETE /addresses/:addressId`, `/wishlist/:productId`; `PATCH /notifications/read-all`. All require auth; review submission and some customer operations additionally require customer role in the controller. |
| `/api/webhooks` | `POST /cashfree`, unauthenticated route protected by Cashfree signature/timestamp verification. |

### Admin routes

Every `/api/admin/*` route passes `requireAuth` and `requireRole('admin')`.

- `GET /dashboard`
- Categories: `GET /categories`, `/age-groups`; `POST /categories`, `/categories/reorder`; `PUT /categories/:id`; `DELETE /categories/:id`.
- Products/variants: `GET /products`, `/products/:id`; `POST /products`, `/products/bulk`, `/products/derive-age-groups`, `/products/:id/archive`, `/products/:id/restore`, `/products/:productId/variants`; `PUT /products/:id`, `/variants/:variantId`; `DELETE /products/:id`, `/variants/:variantId`.
- Reviews: `GET /reviews`; `PUT /reviews/:id/moderate`; `DELETE /reviews/:id`.
- Inventory and CSV: `GET /inventory`, `/inventory/movements`, `/inventory/export.csv`, `/csv/template`; `POST /inventory/adjust`, `/inventory/import`, `/csv/import`.
- Media: `POST /uploads/image`, `/uploads/images`; `GET /media/health`.
- Orders/refunds: `GET /orders`, `/orders/:id`, `/orders/:id/transitions`; `PATCH /orders/:id/status`, `/orders/:id/payment`; `POST /orders/:id/refunds`.
- Customers: `GET /customers`, `/customers/:id`.
- Coupons: `GET /coupons`, `/coupons/:id/stats`; `POST /coupons`; `PUT /coupons/:id`; `DELETE /coupons/:id`.
- Discounts: `GET /discounts`; `POST /discounts`; `PUT /discounts/:id`; `DELETE /discounts/:id`.
- Homepage/CMS/settings: `GET /home-content`; `PUT /home-content`; `POST /home-content/reset`; `GET /cms/:type`; `POST /cms/:type`; `PUT /cms/:type/:id`; `DELETE /cms/:type/:id`; `GET /settings`; `PUT /settings`.
- Users/newsletter/admin notifications: `GET /users`, `/newsletter`, `/notifications`; `POST /users`, `/users/:id/reset-password`; `PUT /users/:id`; `PATCH /notifications/:id/read`, `/notifications/read-all`.

The frontend route inventory is visible from `frontend/src/app/`; endpoint request/response field details live in the relevant route, controller, and client call sites. There is no checked-in OpenAPI specification.

## Business workflows

### Authentication and roles

- Public registration always creates a `customer`; admin accounts are seeded/provisioned separately. Seed data can be overridden with environment variables.
- Login accepts username or email plus password. JWT access/refresh tokens are set as cookies; refresh tokens are stored hashed and rotated. `tokenVersion` invalidates sessions on password reset/change or logout-all.
- `requireAuth` verifies the access cookie, active account, and token version; `requireRole` gates admin/customer routes.
- The frontend `Protected` and admin shell improve UX but are not authorization boundaries; enforce all permissions at the API.
- Production cookie secure/same-site settings and exact CORS origins are configured server-side. The current deployment model relies on same-origin Next rewrites and `SameSite=Lax`.

### Cart, pricing, checkout, and order lifecycle

- Guest cart state is browser-persisted and merged by variant after login. Authenticated cart is MongoDB-backed. `POST /api/catalog/cart-quote` lets guests request server pricing.
- Product age groups are admin-managed text labels (up to 20 per product, 40 characters each); case-insensitive duplicates and empty labels are rejected. Built-in presets retain month-range matching, while custom labels filter products by exact label without replacing variant age/price/stock data. `All Ages` remains an exclusive universal label. Existing string arrays need no data migration.
- Product variant prices, automatic discounts, coupons, current store extras, and shipping are recomputed by the server. Shipping is ₹49 for nonzero subtotals at or below ₹999; free above ₹999 (`backend/src/utils/pricing.js`). Tax is currently stored as zero in the checkout-created order.
- Checkout validates address/cart/variant availability, applies pricing and coupon limits, atomically decrements stock and records inventory movements, snapshots the order, reserves coupon usage, clears the cart, then creates the provider payment session outside the DB transaction.
- The request may supply an idempotency key. Repeated checkouts with that user/key return the existing order/payment intent instead of creating another reservation.
- Order states cover pending payment, confirmation, processing, packing, shipping, delivery, cancellation, return request/return; payment states cover pending/paid/failed/refund-pending/partial/full refund. Admin transitions are exposed via `/api/admin/orders/:id/transitions`.
- A payment failure or unsuccessful session setup releases reserved stock and coupon usage. Payment retry re-reserves both and reuses the order. A successful provider verification/webhook marks the order paid and confirmed. Customer cancellations/return requests are supported according to current state; paid cancellation queues refund review rather than silently claiming a refund.
- Reviews from eligible purchased items are immediately approved as verified; other customer reviews await admin moderation. Duplicate reviews per customer/product are blocked.
- Homepage editor data is a singleton with revision-based optimistic concurrency and strict server-side Zod validation. Other CMS collections manage carousel, FAQs, testimonials, and featured-product membership.

## Integrations, media, and payments

| Integration | Implementation and current status |
|---|---|
| MongoDB/Mongoose | Required persistence layer. Local/E2E can use a standalone MongoDB; transactions are attempted where supported. `withOptionalTransaction` falls back to non-transactional work only outside production when Mongo reports unsupported transactions. Production does not silently fall back. |
| Cashfree Payments | **Current provider for new orders.** Hosted checkout order/session creation, backend payment fetch/reconciliation, amount/currency/order matching, signed webhook verification with timestamp tolerance, and provider refunds. `NODE_ENV=test` uses a simulated adapter, not live API calls. Live processing requires correct Cashfree credentials and merchant configuration. |
| Razorpay | Legacy service retained for historical Razorpay payment refunds. New order creation and webhook routing do not use Razorpay; no Razorpay webhook route is mounted. |
| Cloudflare R2 | S3-compatible durable image/media store used when `MEDIA_STORAGE=r2`; required by production preflight/start configuration. AWS SDK S3 client talks to the Cloudflare account endpoint. |
| Notification webhook | Optional `NOTIFICATION_WEBHOOK_URL` POST integration for customer notices/password-reset delivery. The receiver/provider contract is operator-supplied; no concrete email/SMS vendor SDK is present. In-app notices work without it. |

### Image/media uploads

Admin upload endpoints accept one image or a batch of up to 10. The API limits images to 8 MiB each, allows JPEG/PNG/WebP/GIF/AVIF, checks actual magic bytes as well as MIME, derives safe file extensions, and returns a public URL. Uploaded media is referenced by product, variant, category, CMS, or homepage documents.

- Local mode writes under `MEDIA_UPLOADS_DIR` (or `UPLOADS_DIR`, default `backend/uploads`) and serves `/uploads/*`.
- R2 mode stages in the OS temp directory, uploads to `uploads/<generated-name>` with immutable cache headers, removes the staged file, and returns an absolute public-base URL. Production requires HTTPS `R2_PUBLIC_BASE_URL` and all five `R2_*` configuration values.
- Legacy relative `/uploads/<filename>` paths in R2 mode are served from local disk if present, otherwise redirected to the matching R2 object.
- Admin image replacement/removal checks references across products, variants, categories, CMS/home content, carts, and order snapshots before deleting an owned upload. R2 deletion is server-side and idempotent; storage failures return an error before the associated database update is saved. External URLs are never treated as owned uploads.
- `backend/scripts/syncUploadsToR2.js` supports dry-run and sync of a local uploads directory; `migrateUploadsToR2.js` is the older migration path and uses the active backend `MEDIA_STORAGE` configuration. Preserve existing files until migration has been confirmed.

### Payments and refunds

Cashfree is imported directly by `backend/src/controllers/orderController.js`. Checkout returns provider/environment/session metadata, not client-side authority over final order state. In live mode the API fetches payment state from Cashfree and checks provider order ID, amount in paise, INR currency, and success status; the webhook verifies signature/timestamp and reconciles event amount/currency before confirmation. Refunds can be provider-backed or explicitly recorded offline with a settlement reference. Historical Razorpay payments use the legacy Razorpay refund service.

No live provider dashboard, credentials, webhook delivery, or real transaction were verified during this source inspection. Do not treat test-mode success as proof of production payment readiness.

## Configuration and environment

Never put values from `.env` files in this document, logs, commits, screenshots, or sample output. `.gitignore` excludes environment files except `*.env.example`; use examples as templates, not as proof that production has been configured.

### Backend

| Variable(s) | Purpose |
|---|---|
| `NODE_ENV`, `PORT` | Runtime mode and API listen port (defaults to 5001). Production changes required-setting/security behavior. |
| `MONGODB_URI` | MongoDB connection URI. |
| `CLIENT_URL`, `CLIENT_URLS` | Exact browser origins permitted by credentialed CORS; `CLIENT_URLS` accepts comma-separated origins. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Separate signing secrets and cookie/token lifetimes. Production requires secrets; production preflight checks strength/distinctness. |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | Auth-cookie security attributes. Production forces secure cookies; supported SameSite values are `lax`, `strict`, `none`. |
| `ADMIN_SEED_USERNAME`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`; `CUSTOMER_SEED_USERNAME`, `CUSTOMER_SEED_EMAIL`, `CUSTOMER_SEED_PASSWORD` | Seeded account identities/passwords. Change seed passwords before using seeded accounts in production. |
| `MEDIA_STORAGE`, `MEDIA_UPLOADS_DIR`, `UPLOADS_DIR` | `local` or `r2` selection and optional local upload-directory overrides. Production defaults to R2. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | Cloudflare R2 account/bucket identifiers, access credentials, and public HTTPS URL. Keep the access key ID and secret key private; the public base URL is intended to be public. |
| `CASHFREE_APP_ID` (or legacy `CASHFREE_CLIENT_ID`), `CASHFREE_SECRET_KEY` (or legacy `CASHFREE_CLIENT_SECRET`), `CASHFREE_WEBHOOK_SECRET` | Live Cashfree API and webhook credentials. Keep secret credentials backend-only. |
| `CASHFREE_ENV`, `CASHFREE_RETURN_URL`, `CASHFREE_NOTIFY_URL` | Sandbox/production mode and optional provider redirect/notification URLs. Return URL defaults to the frontend checkout URL; webhook may be configured at Cashfree instead. |
| `NOTIFICATION_WEBHOOK_URL` | Optional external customer/password-reset notification receiver. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Legacy Razorpay configuration. Key ID/secret support historical refunds; no Razorpay webhook route is mounted and these are not the new-order checkout provider. |

`ALLOW_SEED`, `PREFLIGHT_URL`, `E2E_DB_PORT`, and `E2E_API_PORT` are script/verification controls, not core app settings. Test mode disables real payment/notification integration as applicable.

### Frontend

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Must be `/api`; browser-side API base is same-origin. |
| `BACKEND_ORIGIN` | Absolute HTTP(S) backend origin used by Next rewrites; HTTPS required when running in Vercel production mode. |

`NEXT_DIST_DIR` supports isolated E2E builds. Playwright also reads `E2E_BASE_URL` and `E2E_BACKEND_PORT`.

## UI and design conventions

- App Router pages use shared `Header`, `Footer`, and `AuthProvider` in `frontend/src/app/layout.tsx`. Admin routes use `AdminShell`; `Protected` is a client-side navigation guard, not a security mechanism.
- Shared CSS/Tailwind tokens are defined in `frontend/src/app/globals.css` and `frontend/tailwind.config.ts`. The palette is lavender/lilac with blush accents; typography is self-hosted Jost for UI/body and Cormorant Garamond for editorial display.
- Use the existing `.wrap`, `.panel`, `.input`, `.button`, `.badge`, loading/empty states, and icon component patterns before introducing a new design primitive.
- Responsive layouts are primarily CSS media queries in `globals.css`, with mobile header/drawer behavior. Existing E2E viewports are desktop 1280×800, tablet 768×1024, and mobile 390×844.
- Mobile product exploration grids use two columns; the hamburger omits “Our Story” while desktop primary navigation retains it.
- Reduced-motion support exists in CSS and the scroll/reveal components. Preserve a static/usable state when `prefers-reduced-motion` is enabled.
- Next image remote patterns allow HTTPS hostnames and localhost HTTP; CMS homepage URLs are more tightly constrained server-side to site-relative or HTTPS links.

## Deployment and operations

The checked-in workflow is `.github/workflows/ci.yml`. The README describes a Vercel frontend + Render backend deployment, but there are no checked-in Vercel, Render, Docker, or infrastructure-as-code manifests. Treat hosting/provider settings as externally managed.

For the documented deployment pattern:

- Frontend uses Next.js rewrites to route browser `/api/*` and `/uploads/*` calls to the API. Configure `NEXT_PUBLIC_API_URL=/api` and `BACKEND_ORIGIN` on the frontend host.
- Backend requires production `NODE_ENV`, MongoDB URI, exact frontend CORS origin, strong distinct JWT secrets, secure cookie settings, and R2 media credentials/configuration. Configure Cashfree credentials/webhook separately if enabling live checkout.
- The backend exposes `/api/health` and DB-aware `/api/health/ready`.
- Run `npm run check:prod` from `backend/` before deployment; `--url <api-origin>` performs live readiness and landing/CMS checks.
- Seed refuses to run in production unless explicitly permitted by `ALLOW_SEED=true`; seed is idempotent and does not reset existing-user passwords.
- Do not configure production browser API calls directly to a cross-origin API URL; the intended cookie model relies on same-origin proxying.

For full operational steps and R2/provider setup, see `README.md`; avoid duplicating its deployment checklist here.

## Development, tests, and build

Install dependencies independently in each package using `npm ci` (lockfiles are present).

```sh
# Backend
cd backend
npm run dev
npm run lint
npm test
npm run check:secrets
npm run check:prod

# Frontend (separate terminal)
cd frontend
npm run dev
npm run lint
npm run typecheck
npm run test:config
npm run build
npm run start
```

`npm run test:e2e` launches Playwright via `frontend/playwright.config.ts`. Its backend stack uses `backend/scripts/startE2EStack.js`, which starts a temporary local `mongod` unless `MONGODB_URI` is supplied, seeds test data, and runs the API. Install Playwright Chromium when the local browser is unavailable (`npx playwright install chromium`). E2E has desktop/tablet/mobile projects; CI runs desktop smoke.

CI uses Node 20 and MongoDB 7. It runs backend syntax checks/tests, frontend typecheck/lint/build, desktop E2E, a production dependency audit (configured to report without failing the job), and tracked-file secret scanning.

Utility scripts:

- `node backend/scripts/backfillAgeGroups.js --dry-run` previews derivation from active variant age ranges; default applies derived values without overwriting manual tags; `--revert` clears derived tags.
- `node backend/scripts/syncUploadsToR2.js --dry-run` previews local media sync. Check operational instructions before applying a migration.

## Implementation status and constraints

### Present in source

- Storefront catalog/search/filter/product detail, guest and account carts, cart quote, coupon/automatic discount pricing, gift options, persistent wishlist, newsletter subscription.
- Product age groups accept built-in presets and admin-defined custom labels, support multiple labels, and flow through API validation, persistence, CSV import, admin editing, and storefront filters. Existing product documents remain valid without migration. The former age-stage storefront widget has been removed.
- Customer auth/session refresh, profile/address book, password reset/change, account order history/details/notifications, reviews, cancellation and return requests.
- Admin catalog/variant/category CRUD, inventory adjustments/movement history and CSV import/export, order/payment status and refunds, customers/users, coupon/discount management, CMS/homepage editor, settings, media health.
- Cashfree new-order checkout flow, R2 storage adapter, test payment simulation, and operational preflight/migration scripts.

### Requires external setup or operational verification

- Live Cashfree checkout, webhooks, and provider refunds require valid merchant configuration; no real charge/refund was verified here.
- Durable production media requires R2 setup and any needed legacy upload migration; source presence alone does not prove all stored image URLs resolve.
- External email/SMS delivery requires an operator-managed notification webhook; otherwise notices remain in-app. The webhook receiver and delivery semantics are not implemented in this repository.
- Actual deployment host settings, production MongoDB data, seeded content, production admin accounts, and current live age-group coverage cannot be established from the checked-in source.

### Known drift, limitations, and maintenance risks

- `README.md` and `backend/.env.example` now identify Cashfree as the provider for new checkout and retain Razorpay configuration only for historical refunds. Read `backend/src/config/env.js`, `cashfreeService.js`, `orderController.js`, and `adminOpsController.js` as the implementation source if provider behavior changes.
- Mongo transactions are not supported by a standalone MongoDB. Development/test code can fall back to non-transactional operations for unsupported-transaction errors; production rethrows instead. Use a replica set-capable production MongoDB and retain idempotency/consistency tests.
- Tax is currently persisted as zero by checkout; no tax calculation/service is implemented in the inspected checkout flow.
- The historical audit (`AI_PRODUCT_EXPERIENCE_AUDIT.md`, dated 2026-12-30) reports 21 of 93 development products had no derivable age range at that time. That is database-state evidence, not a current repository guarantee; check the target DB and use the reversible backfill utility carefully.
- The same audit records two reduced-motion Playwright failures in its environment. The responsive navigation E2E was rerun during the latest update, but reduced-motion coverage was not; its current status remains unverified.
- `frontend/src/lib/api.ts` uses a few loose `any` payload types; prefer typed endpoint payloads when changing those call sites, without broad unrelated refactoring.
- Product deletion/archive behavior and order snapshots intentionally protect historical order records; do not assume that deleting a catalog record removes references from prior orders.

## Documentation and verification notes

This file was assembled by inspecting repository source/configuration, route declarations, model schemas, environment-variable names, and existing project documentation. Actual `.env` files and secret values were not opened or included. It describes checked-in implementation and does not claim that external production services or data were verified.

To keep this reference current, update it when route declarations, schemas, environment configuration, primary payment/storage integrations, deployment topology, or test commands change. Keep operational walkthroughs in `README.md` and `ADMIN_USER_MANUAL.md`; keep audit findings in `AI_PRODUCT_EXPERIENCE_AUDIT.md` rather than duplicating their full detail here.
