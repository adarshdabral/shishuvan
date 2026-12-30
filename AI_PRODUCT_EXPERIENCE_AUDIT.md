# AI Product Experience Audit — ShishuVan Store

Audit date: 30 December 2026 · Mode: Read-only (no application files, data, or configuration modified).

## 1. Executive Summary

The application is a technically coherent babycare e-commerce platform with working authentication, catalogue, cart, checkout/payment, order fulfilment, inventory, CMS, reviews, and admin modules. Conventional unit/integration/E2E checks largely pass, and core payment reconciliation is carefully implemented.

**However, the product is not yet complete for real-world customers or operators.** The audit found four high-impact gaps confirmed against the live development database and browser UI:

1. The storefront shop page shows only 12 of 72 live products with **no pagination controls**, making 60 products unreachable through browsing.
2. The newly introduced **global age-group attributes are unpopulated on all 72 live products**, so "Shop by Age" and every age filter return zero products; the CSV import path cannot populate them either.
3. **Admin lists for products, orders, customers, and reviews also lack pagination**, so administrators cannot reach records beyond the first API page (e.g., 20 of 72 products).
4. **Guest cart totals omit shipping and automatic discounts** ("Shipping Free" on a ₹349 bag) and then change after sign-in, creating a misleading price before checkout.

Beyond these, several product-level capabilities are either decorative (wishlist heart, newsletter form), present in the backend but absent from the UI (address book, coupon/discount scheduling and scope, coupon statistics), or missing entirely (password recovery, customer notifications, real refund execution, customer order cancellation/returns, admin user management). Current live content also has broken product/hero images and hardcoded footer links that do not match the actual category tree.

Overall assessment: **Not production-ready.** The core transaction engine is solid, but catalog discovery, data readiness, administrative operability, and several customer lifecycle workflows need completion before launch.

---

## 2. Application Overview

**Purpose and business model:** ShishuVan is a direct-to-consumer babycare and kidswear store. Age-specific SKUs ("variants") are the purchasable units, each with its own price, SKU, stock, and age range. Orders reserve stock at checkout, verify payment server-side (Razorpay, simulated in test mode), and are managed by administrators through fulfilment and payment status controls.

**Target audience:** Parents/caregivers shopping by age stage, category, gender, price, and availability; store administrators managing catalogue, inventory, promotions, orders, reviews, and homepage content.

**Roles:** `customer`, `admin` (registration always creates `customer`; admin accounts are seeded/provisioned out of band).

**Major modules and routes explored:**

| Area | Routes |
| --- | --- |
| Storefront | `/`, `/shop`, `/product/[slug]`, `/cart`, `/checkout` |
| Auth | `/login`, `/register` |
| Customer account | `/account`, `/account/orders/[id]` |
| Admin | `/admin`, `/admin/products`, `/admin/products/[id]`, `/admin/categories`, `/admin/inventory`, `/admin/orders`, `/admin/orders/[id]`, `/admin/reviews`, `/admin/customers`, `/admin/customers/[id]`, `/admin/discounts`, `/admin/settings`, `/admin/cms`, `/admin/home` |

**Backend capabilities:** REST API under `/api/*` with `auth`, `catalog`, `cart`, `orders`, `profile`, `admin`, `webhooks`; 16 Mongoose models including `Product`, `ProductVariant`, `Category`, `Cart`, `Order`, `Payment`, `Review`, `Coupon`, `Discount`, `InventoryMovement`, `Notification`, `ActivityLog`, `User`, `Content`, `Settings`, `RefreshToken`.

---

## 3. Audit Coverage

**Fully explored (code + browser interaction):**
- Public pages: `/`, `/shop`, `/product/[slug]`, `/cart`, `/checkout`, `/login`, `/register` (desktop 1280×800 and mobile 390×844).
- Header mega menu, mobile drawer, filters, search, age strip, product cards, wishlist heart, newsletter form, PDP specifications/reviews/variant selection, guest cart quantity and totals.
- Customer account (`/account`), order detail review form (via code and E2E flow).
- All admin routes listed above, including product create/list controls, category drag/drop and visibility, discount/coupon forms, review moderation tabs, inventory CSV/pagination, CMS entries, settings, and homepage editor.
- Backend routes, controllers, models, services, seed data, manual, README, and existing test suites.

**Partially explored:**
- Authenticated checkout with live Razorpay credentials (only simulated test-mode payment flow was exercised; no real payment or order was created during this audit).
- Admin order status transitions on a populated production-like order list (live DB contained 1 order; isolated seeded stack contained 0).
- CSV import of real merchant files (validated via template/controller inspection only).

**Inaccessible / not verified:**
- Production deployment, R2 media storage, external Razorpay dashboard/webhooks, email/SMS delivery.
- Some live API checks were blocked near the end of the audit by the running development backend's 300-request/15-minute rate limit; an isolated seeded stack on separate ports was used to complete remaining browser checks.

---

## 4. Critical Findings (P0 / P1)

### F-01 — Storefront shop has no pagination; most products are unreachable
**Module:** `/shop` (`frontend/src/app/shop/page.tsx`, `backend/src/controllers/catalogController.js`)
**Persona:** First-Time Visitor, Regular Customer
**Category:** Missing functionality / Incomplete workflow
**Priority:** P1
**Confidence:** Confirmed
**Current Behaviour:** `/api/catalog/products` returns `total: 72`, `pages: 2` for `limit=12`, and page 2 returns 12 more products. The shop UI sends no `page` parameter and renders no pagination, "Load more", or page controls; it always displays the first 12 cards while showing "72 products".
**Expected Behaviour:** Customers can reach every catalog product through pagination or incremental loading, with clear page state and URL persistence.
**Problem:** The API supports pagination, but the storefront ignores it. 60 of 72 live products cannot be discovered by browsing or filtered exploration.
**Steps to Reproduce:** Open `/shop` on the live dev stack → observe "72 products" and 12 `.pcard` elements; inspect DOM for pagination controls (0 found); call `/api/catalog/products?limit=12&page=2` → 12 additional products exist.
**User Impact:** Shoppers see only an arbitrary first page and may conclude the catalog is small or that desired products are out of stock.
**Business Impact:** Most inventory is invisible to customers, suppressing sales and making merchandising/filter investments ineffective.
**Recommended Change:** Add page state synchronized with the URL, pass `page` to `/api/catalog/products`, and render Previous/Next + page numbers (or "Load more") using `total`/`pages`, resetting to page 1 when filters change. Mirror the working pattern already used in `/admin/inventory`.
**Evidence:** Browser audit: `SHOP_COUNT  Filters72 products`, `SHOP_CARDS 12`, `PAGINATION_CONTROLS 0`; API `limit=12&page=2` returned 12 products, `total 72`.

### F-02 — Global age-group filters return zero results on live catalog
**Module:** Global age groups (`backend/src/lib/ageGroups.js`, `Product.ageGroups`, `/shop`, `Header`, `Footer`, CSV import, seed)
**Persona:** First-Time Visitor, Regular Customer, Administrator
**Category:** Business logic gap / Data readiness
**Priority:** P1
**Confidence:** Confirmed
**Current Behaviour:** `/api/catalog/filters/meta` offers the 10 predefined age groups (`0–3M` … `3–5Y`), Header and Shop show them, but `/api/catalog/products?ageGroup=0–3M` returns `total: 0`. All 72 live products have empty `ageGroups` (`withAgeGroups: 0`), and the product CSV template/seed contain no `ageGroups` column or values.
**Expected Behaviour:** Age groups are populated as structured product attributes across applicable categories, so every age chip leads to relevant products; bulk import/seed can populate them.
**Problem:** The backend correctly filters `product.ageGroups` and validates the enum, but no existing products are tagged and no bulk path populates the field. Every age-based entry point (header mega menu, mobile drawer, shop strip, homepage stage CTAs, footer links) dead-ends at "No products match those filters".
**Steps to Reproduce:** Call `/api/catalog/products?limit=50` → `withAgeGroups: 0`; call `/api/catalog/products?ageGroup=0%E2%80%933M` → `total: 0`; open `/shop?ageGroup=0–3M` → "0 products".
**User Impact:** A primary navigation concept ("Shop by Age") is completely non-functional for real shoppers.
**Business Impact:** The advertised core differentiator (age-specific fits) cannot be used to browse products; customer confusion and support load.
**Recommended Change:** Backfill/import `ageGroups` for existing products using a safe migration or admin bulk operation; add `ageGroups` to the CSV template/parser with enum validation; optionally require at least one age group on product creation or warn when a product has none; add a storefront/admin indicator for untagged products.
**Evidence:** API: `products 72 … withAgeGroups 0`; `ageGroup 0–3M total 0`; browser `AGE_FILTER_COUNT Filters0 productsfor 0–3M`; CSV `TEMPLATE_HEADERS` lacks `ageGroups`.

### F-03 — Admin management lists lack pagination beyond Inventory
**Module:** `/admin/products`, `/admin/orders`, `/admin/customers`, `/admin/reviews` (vs working `/admin/inventory`)
**Persona:** Administrator
**Category:** Missing functionality / Operational gap
**Priority:** P1
**Confidence:** Confirmed
**Current Behaviour:** `/admin/products?status=all` displays `{products.length} products` from the first API page (`limit=20`) with no page controls; `/admin/orders` (limit 20), `/admin/customers` (limit 20), and `/admin/reviews` (limit 50) behave the same. Only `/admin/inventory` implements `page`/`pages` and Previous/Next buttons.
**Expected Behaviour:** Every paginated admin list exposes page navigation and result totals so administrators can find and manage all records.
**Problem:** APIs already return `total`, `page`, `pages`, but four admin pages discard those values. On the live DB, 52 of 72 products are unreachable from the admin product table (search can only find them by name).
**Steps to Reproduce:** Sign in as admin → `/admin/products` → heading shows "20 products"; compare with `/api/admin/products` `total: 72`; inspect page (no pagination controls). Repeat for orders/customers/reviews.
**User Impact:** Administrators cannot see, activate, archive, or price-manage products beyond page 1, nor review older orders/customers/reviews.
**Business Impact:** Inventory, pricing, and order-operation errors on unreachable records cannot be corrected through the UI.
**Recommended Change:** Add shared pagination controls to Products, Orders, Customers, and Reviews, preserving active filters/search across pages, matching `/admin/inventory`.
**Evidence:** `/admin/products` browser buttons list includes only `Search` and status tabs; `/admin/inventory` has `Page {page} of {pages}` + Previous/Next; API `GET /api/admin/products` reports `total 72`.

### F-04 — Guest cart and checkout display incorrect totals (missing shipping and automatic discounts)
**Module:** `/cart`, `/checkout`, `cartController.js`, `pricing.js`
**Persona:** First-Time Visitor, Regular Customer, Inexperienced User
**Category:** Functional / Business logic issue
**Priority:** P1
**Confidence:** Confirmed
**Current Behaviour:** Guest cart computes `shippingCharge: 0` and `grandTotal = subtotal` using only `variant.discountedPrice ?? variant.price`. Authenticated carts run `computeShipping(subtotal)` (₹49 below ₹999, free above) and `getActiveAutomaticDiscountForItem`. On a guest bag of ₹349, the cart shows "Shipping Free · Total ₹349"; after sign-in, the server cart adds ₹49 shipping and applicable automatic discounts.
**Expected Behaviour:** Guest and authenticated totals use the same server-side pricing rules, clearly labelled, with no surprise charge at sign-in/payment.
**Problem:** Two different pricing implementations exist on the client for guest vs authenticated state; the guest path bypasses shipping and automatic discounts.
**Steps to Reproduce:** As guest, add a ₹349 item → `/cart` shows "ShippingFree" and "Total₹349"; sign in → cart refreshes from `/api/cart` with shipping ₹49 (and any automatic discount); `/api/orders/checkout` charges the server-computed total.
**User Impact:** Shoppers make decisions on a false total and feel misled when asked to pay more.
**Business Impact:** Cart abandonment, payment disputes, and support requests over "hidden" shipping.
**Recommended Change:** Expose a public read-only guest cart pricing endpoint (or share server pricing calculation) so guest carts display exact shipping and automatic discounts before sign-in; clearly state the free-shipping threshold.
**Evidence:** Browser guest cart: `GUEST_SUMMARY Subtotal₹349 Automatic discounts-₹0 Coupon discount-₹0 ShippingFree`, `GUEST_TOTAL Total₹349`; `backend/src/utils/pricing.js` `FREE_SHIPPING_THRESHOLD = 999`, `SHIPPING_CHARGE = 49`.

---

## 5. Missing Functionalities

### F-05 — Wishlist heart is decorative and non-persistent
**Module:** `frontend/src/components/ProductCard.tsx`
**Persona:** Regular Customer, Returning User
**Category:** Missing functionality (misleading UI)
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** The heart button stores `saved` in local component `useState`, shows a toast "saved ♥", and resets on reload/navigation. No wishlist page, API, or saved-items list exists.
**Expected Behaviour:** Either a real persistent wishlist (guest + account) with a "Saved items" view, or no heart control at all.
**Problem:** Users are told an item was saved but cannot retrieve it; state is lost immediately.
**Steps to Reproduce:** On `/shop`, click heart on first card → `aria-pressed=true`; navigate to `/shop` again → `aria-pressed=false`.
**User Impact:** Lost selections and broken trust in saved/favourite features.
**Business Impact:** Fake engagement affordance; no wishlist data for retargeting or repeat visits.
**Recommended Change:** Implement persisted wishlist (localStorage for guests, DB collection for accounts) plus an account "Saved items" section, or remove the control.
**Evidence:** Browser `HEART_AFTER_CLICK true`, `HEART_AFTER_RELOAD false`; grep confirms no wishlist model/API/page.

### F-06 — Newsletter form is a mock with no subscription storage
**Module:** `frontend/src/app/page.tsx` (Newsletter section), `HomepageEditor.tsx`
**Persona:** First-Time Visitor, Administrator
**Category:** Missing functionality / Fake workflow
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** Submitting an email shows the CMS-configured success message ("Welcome to the story — we'll be in touch.") and resets the form, with zero network requests. No subscriber model, API, or admin subscriber list exists.
**Expected Behaviour:** Subscriptions are validated, stored (with consent), and viewable/exportable by admins, with duplicate and error handling.
**Problem:** A prominent conversion form pretends to succeed without collecting anything.
**Steps to Reproduce:** On `/`, fill `.newsletter input[type=email]` and submit → captured `/api/*` requests: `[]`; success toast appears.
**User Impact:** Customers believe they are subscribed but never receive updates.
**Business Impact:** Lost marketing opt-ins; potential consumer-protection/compliance concern for a fake consent form.
**Recommended Change:** Add newsletter subscriber persistence and admin management (or replace with an explicitly external, real opt-in flow).
**Evidence:** Browser `NEWSLETTER_API_CALLS []`, `NEWSLETTER_TOAST ['Welcome to the story — we’ll be in touch.']`.

### F-07 — Discount/coupon scheduling, scope, editing, and statistics exist in backend but not in admin UI
**Module:** `/admin/discounts`, `backend/src/models/Coupon.js`, `Discount.js`, `adminOpsController.js`
**Persona:** Administrator
**Category:** Missing functionality / Requirement gap
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** Forms allow creating coupons (code, type, value, min order, max discount, usage/per-customer limits, description) and automatic discounts (name, type, value, description, priority), plus Activate/Deactivate/Delete. There is **no Edit** action for either entity, no `startsAt`/`endsAt` fields, no `applicableProducts`/`applicableCategories`/`applicableAgeGroups` scope selectors, no `minOrderValue`/`maxDiscountAmount` for automatic discounts, and no UI for `GET /admin/coupons/:id/stats`.
**Expected Behaviour:** Administrators can maintain the full promotion lifecycle: create, view usage, edit, schedule, scope, activate/deactivate, and safely delete offers.
**Problem:** Backend models and `discountService.js` already implement these fields and rules, but merchants cannot configure them without raw API calls. Customers also see no terms/expiry information.
**Steps to Reproduce:** Open `/admin/discounts` → inspect labels/buttons → only `Create coupon`, `Create discount`, `Deactivate`, `Delete`; compare with `Coupon.js`/`Discount.js` fields and `couponStats` endpoint.
**User Impact:** Merchants cannot run time-bound or category-targeted promotions; discounts cannot be corrected after creation (must delete and recreate).
**Business Impact:** Promotion errors require destructive recreation; coupon abuse/usage analysis unavailable in UI.
**Recommended Change:** Add edit forms, date/time scheduling, product/category/age scope selectors, automatic-discount min/cap fields, and a coupon usage/stats drawer.
**Evidence:** Browser labels for `/admin/discounts` list no date/scope fields and no Edit buttons; model definitions include `startsAt`, `endsAt`, `applicableCategories`, `applicableProducts`, `applicableAgeGroups`, `minOrderValue`, `maxDiscountAmount`.

### F-08 — No password recovery, password change, or admin user management
**Module:** `/login`, `/register`, `/account`, `backend/src/routes/authRoutes.js`
**Persona:** Returning User, Inexperienced User, Administrator
**Category:** Missing functionality
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** Auth exposes only `register`, `login`, `refresh`, `logout`, `me`, `logout-all`. There is no "Forgot password", email/SMS OTP reset, change-password form in `/account`, nor any admin screen to create, deactivate, or change roles of staff/admin accounts.
**Expected Behaviour:** Customers can recover/change passwords; store owners can provision and revoke admin access.
**Problem:** A forgotten password permanently locks a customer out (with saved cart/orders), and admin credentials can only be seeded manually on the server.
**Steps to Reproduce:** Open `/login` → no "Forgot password" link; open `/account` → only profile name/phone editing; inspect `/api/auth` routes.
**User Impact:** Permanent account lockout; shared/leaked admin credentials cannot be revoked from the UI.
**Business Impact:** Support burden, account recovery risk, and weak operational security.
**Recommended Change:** Implement secure tokenised password reset (with email delivery), change-password form, and admin user management with role/active controls and audit logging.
**Evidence:** `authRoutes.js` 6 routes only; browser `/login` buttons: `Sign in`; `/account` buttons: `Save profile`.

### F-09 — No customer notifications despite explicit order-update promise
**Module:** Order confirmation/customer account, `Notification.js`, `adminOpsController.js`, `orderController.js`
**Persona:** Regular Customer, Administrator
**Category:** Missing functionality / Business logic gap
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** Checkout success says "We'll keep you posted as it makes its way to your little one" and "Track every update from your order page", but `Notification` documents are created only for admin inbox (`link: /admin/...`). There is no customer notification channel (email/SMS/in-app) for order confirmation, dispatch, payment failure, cancellation, or refunds. No admin notification is generated when a customer submits a review needing moderation.
**Expected Behaviour:** Customers receive confirmations/status alerts through a real channel; admins are alerted to pending review moderation.
**Problem:** Customers must repeatedly revisit the site to learn order status; review queue relies on proactive admin checks.
**Steps to Reproduce:** Review `Notification.create` calls in order/admin controllers (all admin links); search frontend for customer inbox/notification UI (none).
**User Impact:** Missed delivery updates and payment failure notices; "we'll keep you posted" is untrue.
**Business Impact:** Support enquiries ("where is my order?"), lower post-purchase confidence.
**Recommended Change:** Add transactional email/SMS (or a customer in-app inbox) for order/payment/fulfilment events and an admin notification for new reviews.
**Evidence:** `adminOpsController.js` `Notification.create({ link: '/admin/orders/...' })`; no mail/SMS service in `backend/src/services`.

### F-10 — No customer self-service cancellation or return request; invalid admin status options
**Module:** `/account/orders/[id]`, `/admin/orders/[id]`, `adminOpsController.js`
**Persona:** Regular Customer, Administrator, Inexperienced User
**Category:** Incomplete workflow / Business logic gap
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** Customers can only view orders and review items; no cancel/return action exists even for `pending_payment`/`confirmed` orders. Admin order detail renders all 9 fulfilment statuses in one dropdown regardless of current state; `updateOrderStatus` rejects illegal transitions with HTTP 400 (`Cannot change status from X to Y`) only after submission.
**Expected Behaviour:** Customers can cancel eligible orders or request returns through a clear workflow; admins see only valid next statuses with their consequences explained.
**Problem:** Order lifecycle is operator-only and error-prone; stock release on cancellation is handled server-side but is not customer-accessible.
**Steps to Reproduce:** Open customer `/account/orders/[id]` → only print/back actions plus review forms; open `/admin/orders/[id]` → `#ord-status` contains all 9 options; choose `delivered` on a `confirmed` order → 400 on submit.
**User Impact:** Customers cannot change their minds without contacting support; admins trial-and-error status transitions.
**Business Impact:** Manual support workload and avoidable failed orders/cancellations.
**Recommended Change:** Add customer cancellation for eligible pre-dispatch orders and a return-request flow; compute and display allowed transitions in the admin dropdown (with confirmation for cancellation/refund effects).
**Evidence:** `allowedTransitions` map in `adminOpsController.js`; browser admin status `<select>` renders full `statuses` array.

### F-11 — Refunds are manual status labels without real refund execution or amount tracking
**Module:** `/admin/orders/[id]`, `Payment.js`, `adminOpsController.js`
**Persona:** Administrator, Regular Customer
**Category:** Business logic gap / Operational risk
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** Admin can set `paymentStatus` to `refunded` or `partially_refunded` with a free-text note. `Payment` has no refund amount, refund ID, or refund transaction record; no Razorpay refund API call exists. Manual `paid` status also bypasses gateway verification (documented as intentional reconciliation, but with no supporting evidence upload).
**Expected Behaviour:** Refunds are executed against the payment provider (or explicitly recorded as offline with amount/reference), tracked with audit history, and reflected on the customer's order with partial/full refund amounts.
**Problem:** Marking an order "refunded" does not return money to the customer and provides no financial audit trail.
**Steps to Reproduce:** Inspect `/admin/orders/[id]` payment form (`status` + `note` only); inspect `Payment.js` schema and `updatePaymentStatus` controller.
**User Impact:** Customers may be told a refund was processed when no money was returned.
**Business Impact:** Financial reconciliation errors, disputes, and compliance risk.
**Recommended Change:** Integrate provider refund initiation with webhook reconciliation; add `refundAmount`, `refunds[]`, supporting reference for manual/offline settlement, and confirmation dialogs for high-impact payment changes.
**Evidence:** `Payment.js` fields: `amount`, `status`, `rawResponse`, `verifiedAt` only; `updatePaymentStatus` only updates `order.paymentStatus` and latest `Payment.status`.

### F-12 — Bulk CSV import cannot populate global age groups or specifications
**Module:** `/admin/products` CSV import, `backend/src/controllers/adminCsvController.js`
**Persona:** Administrator
**Category:** Missing functionality / Data consistency
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** `TEMPLATE_HEADERS` contains 19 columns with no `ageGroups` or `specifications`. Importing/updating products via CSV leaves `ageGroups` empty (or untouched) and does not manage specifications, so bulk catalogue operations cannot satisfy the global age-group requirement.
**Expected Behaviour:** Merchants can bulk-assign the 10 predefined age groups (and specifications) with enum validation and row-level errors.
**Problem:** The primary bulk onboarding path produces products invisible to age filters, perpetuating F-02.
**Steps to Reproduce:** Download CSV template from `/admin/products` → inspect header row; inspect `adminCsvController.js` lines 13–16 and row parser.
**User Impact:** Imported products cannot be found via "Shop by Age".
**Business Impact:** High operational cost to tag catalogues manually; inconsistent filter coverage.
**Recommended Change:** Add `ageGroups` (pipe/comma-separated, validated against `AGE_GROUP_LABELS`) and `specifications` (key:value pairs) to the template and importer; add a dry-run warning for products with no age groups.
**Evidence:** `TEMPLATE_HEADERS` in `adminCsvController.js`; live `withAgeGroups: 0`.

### F-13 — Gift options unavailable to guest shoppers
**Module:** `/cart`, `/checkout`, `GiftOptions.tsx`
**Persona:** First-Time Visitor
**Category:** Missing functionality / UX friction
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** Both `/cart` and `/checkout` render `<GiftOptions>` only when `user` is truthy. Guests never see gift wrap or custom message options despite the announcement bar advertising "Gift Wrapping & Personalized Messages".
**Expected Behaviour:** Guests can select gift extras (stored in guest cart) or are clearly told they can add them after signing in.
**Steps to Reproduce:** Guest add item → `/cart` → `GIFT_OPTIONS_VISIBLE 0`; `/checkout` → no gift options section.
**User Impact:** Guests cannot use a promoted feature until forced to create an account.
**Business Impact:** Reduced gifting conversion from first-time visitors.
**Recommended Change:** Support guest gift extras in `guestCart.mjs` and guest cart preview, reconciling at login/merge, or display an explicit sign-in prompt where the options would appear.
**Evidence:** Browser `GIFT_OPTIONS_VISIBLE 0`; `cart/page.tsx` `{user && <GiftOptions .../>}`; `checkout/page.tsx` line 427.

### F-14 — Saved address book backend has no customer UI
**Module:** `/account`, `/checkout`, `backend/src/routes/profileRoutes.js`, `User.js`
**Persona:** Returning User
**Category:** Missing functionality
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** `User` has `addresses[]` and `/api/profile/addresses` supports POST/PUT/DELETE, but `/account` only edits name/phone, and `/checkout` has no saved-address picker. Checkout stores the typed address only in `sessionStorage` for the redirect.
**Expected Behaviour:** Returning customers can save, edit, and choose delivery addresses at checkout.
**Steps to Reproduce:** Inspect `/account` form (name, email disabled, phone only); inspect `/checkout` delivery form (all manual inputs); grep frontend for `/profile/addresses` (0 matches).
**User Impact:** Customers retype full address on every order, increasing errors and abandonment.
**Business Impact:** Lower repeat-purchase convenience; unused API surface.
**Recommended Change:** Add address-book management in `/account` and a saved-address selector/prefill in `/checkout`.

### F-15 — Coupon nudge modal reappears on every cart visit; destructive promo actions lack confirmation
**Module:** `/cart`, `/admin/discounts`
**Persona:** Regular Customer, Administrator
**Category:** UX / Operational safety
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** `nudgeDismissed` is component state, so reopening `/cart` re-displays the full-screen coupon nudge modal after dismissal. Admin coupon and discount **Delete** buttons call the API immediately without a confirmation dialog (unlike product/variant/category/CMS deletes).
**Expected Behaviour:** Dismissing a nudge persists for the session/device; deleting a promotion requires explicit confirmation.
**Steps to Reproduce:** Dismiss nudge on `/cart`, navigate away and back → modal reappears; on `/admin/discounts`, clicking Delete has no `confirm()`.
**User Impact:** Repeated interruption; accidental promotion deletion.
**Business Impact:** Cart friction and accidental loss of active offers.
**Recommended Change:** Persist dismissed nudge code in session/local storage; add confirmation dialogs to coupon/discount deletion.
**Evidence:** `cart/page.tsx` `nudgeDismissed` state; `admin/discounts/page.tsx` `deleteCoupon`/`deleteDiscount`.

---

## 6. Incomplete User Journeys

### F-16 — Footer category and age links are hardcoded and inconsistent with actual catalogue
**Module:** `frontend/src/components/Footer.tsx`
**Persona:** First-Time Visitor, Regular Customer
**Category:** Incomplete workflow / Content drift
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** Footer "Shop" column hardcodes 4 slugs (`baby-clothing`, `baby-skincare`, `feeding-essentials`, `baby-accessories`), while the live category tree has 13 different categories (e.g., `Ariro Wooden Toys`, `Diaper Essentials`, `Muslin Frocks`) and none named `baby-clothing`. Footer "By age" uses legacy labels (`0-3 months`, `3-6 months`, `1-2 years`, `3-4 years`) instead of the 10 predefined global labels; `3-4 years` is not in the alias map and falls back to exact variant-label matching.
**Expected Behaviour:** Footer reflects admin-managed categories and the exact 10 predefined global age groups, with links that lead to populated pages.
**Steps to Reproduce:** Compare live `/api/catalog/categories` names (13) with Footer `Shop` links; open `/shop?ageGroup=3-4%20years` vs predefined `3–5Y`.
**User Impact:** Dead-end footer links and inconsistent age terminology.
**Business Impact:** Lost navigation traffic and brand inconsistency.
**Recommended Change:** Drive footer category and age links from `/api/catalog/filters/meta`, updating on admin changes; use exact predefined labels.
**Evidence:** Live categories list from `/api/catalog/categories`; `Footer.tsx` lines 31–46; `catalogController.js` `LEGACY_AGE_ALIASES`.

### F-17 — PDP does not display product-level global age groups
**Module:** `frontend/src/app/product/[slug]/page.tsx`
**Persona:** Regular Customer, Inexperienced User
**Category:** Incomplete workflow / Information gap
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** Even when a product has `ageGroups`, the PDP only displays variant `ageGroupLabel` attributes ("Choose age variant"). No global age-group badges or explanation of the product's assigned age stages are shown.
**Expected Behaviour:** Customers can see the product's global age-stage tags alongside purchasable variants, understanding why it appears in an age filter.
**Steps to Reproduce:** Open a product detail page → `.pdp-info .badge` count 0; only variant cards show legacy age labels.
**User Impact:** Disconnect between the age filter used to find a product and the product detail shown.
**Business Impact:** Weakens the value of global age groups as a merchandising attribute.
**Recommended Change:** Render `product.ageGroups` as readable badges in the PDP header/specifications tab and link them to the corresponding filtered shop view.

### F-18 — Admin manual and help content are stale; no customer-facing help portal
**Module:** `ADMIN_USER_MANUAL.md`, storefront Footer
**Persona:** Administrator, First-Time Visitor
**Category:** Operational / Documentation gap
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** `ADMIN_USER_MANUAL.md` predates global age groups, dynamic specifications, product archive/restore, category display ordering/drag-and-drop, review moderation, and the logo size guidance; its sidebar list omits **Reviews**. Storefront has only static FAQs/WhatsApp/email, no shipping, return/refund, or privacy policy pages.
**Expected Behaviour:** Documentation matches shipped workflows; customers can find shipping/returns/privacy terms before paying.
**Steps to Reproduce:** Compare manual sections with `/admin` sidebar and `/admin/products`, `/admin/categories`, `/admin/reviews` controls; inspect Footer help links.
**User Impact:** Admins miss new capabilities; shoppers cannot verify delivery/return terms.
**Business Impact:** Training/support cost and trust/legal gap for an e-commerce store.
**Recommended Change:** Update the admin manual to cover all current features; add customer policy pages linked from Footer and checkout.

### F-19 — Unverified reviews are hidden for moderation without telling the submitter
**Module:** PDP review form, `/account`, `backend/src/routes/profileRoutes.js`
**Persona:** Regular Customer
**Category:** Incomplete workflow / Feedback gap
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** Verified purchasers' reviews are published immediately (`isApproved: true`); unverified submissions are saved with `isApproved: false` and excluded from PDP ratings. The PDP form and `/account` review history do not show a "pending approval" state (only `/account/orders/[id]` shows it), and no admin notification is created.
**Expected Behaviour:** Every submission clearly states whether it is published now or awaiting moderation, with consistent status everywhere reviews are displayed.
**Steps to Reproduce:** Submit review from PDP without a matching order → toast says only "Review submitted for moderation" (ephemeral); `/account` My reviews shows the review with no pending badge.
**User Impact:** Users may think their feedback was ignored or lost.
**Business Impact:** Confusion and duplicate/repeated submissions.
**Recommended Change:** Add visible moderation status badges in PDP confirmation and `/account` My reviews, plus an admin notification for pending reviews.

---

## 7. Functional and Business Logic Issues

### F-20 — Broken product and hero imagery on live storefront
**Module:** Live catalogue content and media storage (`/uploads`, R2)
**Persona:** First-Time Visitor, Regular Customer
**Category:** Functional / Operational issue
**Priority:** P2
**Confidence:** Confirmed
**Current Behaviour:** On `/shop`, 7 of the first 12 product images fail to load (`/uploads/1798570590878-....avif` etc.), showing broken-image icons and alt text. The homepage hero inset card also shows a broken image. `ADMIN_USER_MANUAL.md` warns that uploads on ephemeral filesystem may not survive restarts.
**Expected Behaviour:** All published product/hero images resolve reliably via durable media storage or validated fallback images.
**Steps to Reproduce:** Open `/shop` → evaluate `.pcard-media img` `complete && naturalWidth > 0` → 5 ok, 7 broken; screenshot `audit-shop.png` shows broken tiles and broken hero inset.
**User Impact:** Store looks unfinished/untrustworthy; shoppers cannot evaluate products.
**Business Impact:** Direct conversion loss and returns due to mismatched expectations.
**Recommended Change:** Configure persistent object storage (R2/S3) for uploads, migrate/repair missing assets, and validate image URLs at publish time with fallback handling.
**Evidence:** Browser `PRODUCT_IMAGES 12 broken 7`, sample `/uploads/1798570590878-6bf9f914caf63ec8.avif`; `audit-shop.png`.

### F-21 — Silent API failures empty navigation menus without user feedback
**Module:** `frontend/src/components/Header.tsx`
**Persona:** First-Time Visitor, Regular Customer
**Category:** Functional / Error handling
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** Header loads `/catalog/filters/meta` and `/catalog/categories` with `.catch(() => {})`. When the API returns 429 (observed during audit), categories and age links remain at defaults/empty with no retry or error indicator; mobile drawer showed 0 category links while desktop had 13 when healthy.
**Expected Behaviour:** Transient API failures show a retry/fallback state rather than silently removing navigation.
**Steps to Reproduce:** Trigger 429 on `/api/catalog/categories`, open mobile menu → 0 `.mmenu-category` links (healthy stack showed 4 seeded categories).
**User Impact:** Category navigation disappears with no explanation.
**Business Impact:** Lost traffic during backend throttling/outages.
**Recommended Change:** Show a "Categories unavailable — retry" state and retry with backoff; differentiate loading vs failure.
**Evidence:** Browser 429 state `MOBILE_CATEGORY_LINKS 0` vs healthy isolated stack `MOBILE_CATEGORIES 4`; `Header.tsx` lines 34–41.

### F-22 — Coupon nudge can appear for coupons the customer cannot use (scope/eligibility)
**Module:** `cartController.js` (`getCouponNudge`), `/cart`
**Persona:** Regular Customer
**Category:** Business logic issue
**Priority:** P3
**Confidence:** Strongly suspected
**Current Behaviour:** Cart shows coupon nudges (e.g., "Add ₹151 more to unlock WELCOME10") based on coupon minimum order value; `validateCoupon` also enforces scope (`applicableProducts`/`applicableCategories`) and validity windows. The nudge logic does not clearly account for whether scoped coupons apply to the current cart items.
**Expected Behaviour:** Only show nudges for coupons the customer can actually use with the current items; explain eligibility conditions.
**Steps to Reproduce:** Apply a category-scoped coupon with a min order value and add items outside that category → inspect nudge behaviour.
**User Impact:** Customers spend more to unlock a discount they cannot apply.
**Business Impact:** Discount credibility and support load.
**Recommended Change:** Include scope/window checks in `getCouponNudge` and surface coupon terms in the nudge UI.
**Evidence:** `discountService.js` `validateCoupon` scope checks; `cartController.js` `couponNudge`.

### F-23 — Product deletion can leave historical order references unresolved by design
**Module:** `adminProductController.js` (`deleteProduct`), `Order.js`
**Persona:** Administrator
**Category:** Business logic / Edge-case consideration
**Priority:** P3
**Confidence:** Strongly suspected
**Current Behaviour:** Permanent product deletion removes `Product`, `ProductVariant`, `Review`, and cart lines, while leaving `Order.items[].product`/`.variant` ObjectIds pointing to deleted documents (order snapshots preserve name/SKU/price). Customer order detail and admin order detail do not resolve them because they use snapshots, but cancellation/refund/release-stock paths that look up `ProductVariant.findById(item.variant)` will fail with 409 `Cannot release stock for missing variant <sku>` for a deleted product in an uncancelled order.
**Expected Behaviour:** Deleting a product referenced by active (non-terminal) orders should be blocked or soft-deleted (archived); only products with fully settled historical orders may be permanently removed, or stock-release paths must tolerate missing variants using snapshots.
**Steps to Reproduce:** Create order (reserved stock), permanently delete its product in admin, then attempt admin cancellation → 409 "Cannot release stock for missing variant".
**User Impact:** Orders cannot be cancelled/refunded cleanly after product deletion.
**Business Impact:** Orphaned inventory reservations and manual intervention.
**Recommended Change:** Block permanent deletion while any non-cancelled/non-delivered order references the product (offer archive instead), or make `updateOrderStatus`/`updatePaymentStatus` release paths tolerant of missing variant documents with audit entries.
**Evidence:** `deleteProduct` deletes `ProductVariant.deleteMany`; `adminOpsController.js` lines 77–81 and 139–143 throw 409 on missing variant.

### F-24 — Admin product management has no bulk actions or age-group/spec overview
**Module:** `/admin/products`
**Persona:** Administrator
**Category:** Operational improvement
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** Product list supports search and status tabs (all/active/inactive/archived) and per-row Deactivate/Activate, Archive/Restore, Delete, Manage. There are no bulk enable/disable/archive actions, no age-group or specifications column/filter, and no "untagged age groups" warning for the 72 live products.
**Expected Behaviour:** Merchants can filter by age group and bulk-tag or bulk-activate/archive products to maintain catalogue hygiene.
**Steps to Reproduce:** Inspect `/admin/products` table headers: `Product | Category | Age groups | Variants | Stock | Status | Actions` (age groups shown but not filterable or editable in bulk).
**User Impact:** Tagging dozens of products one by one is slow and error-prone.
**Business Impact:** Slow resolution of F-02 for large catalogues.
**Recommended Change:** Add age-group filter and bulk "Set age groups / Activate / Archive" actions.

---

## 8. UX and Usability Findings

### F-25 — Category mega menu still requires scrolling with no affordance for many categories
**Module:** `frontend/src/components/Header.tsx` (`Shop by Category` mega menu)
**Persona:** First-Time Visitor, Regular Customer
**Category:** UI/UX improvement
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** The category list is capped at `min(56vh, 392px)` with vertical overflow. With 13 live categories (`scrollHeight: 860`, `clientHeight: 392`), only 6 are visible at once and there is no "more categories" hint, category search, or column layout.
**Expected Behaviour:** Users immediately perceive that more categories exist and can scan or find them quickly.
**Steps to Reproduce:** Hover "Shop by Category" on live stack → 6 of 13 visible; `.mega-links` `scrollHeight 860 > clientHeight 392`.
**User Impact:** Categories below the fold may be overlooked.
**Business Impact:** Uneven category traffic favouring alphabetically early names.
**Recommended Change:** Add a subtle bottom fade / "Scroll for more (13 categories)" cue, optionally a compact category search box or 2-column layout when >8 categories.
**Evidence:** `audit-mega.png`; `MEGA_LINK_SCROLL { scrollHeight: 860, clientHeight: 392 }`.

### F-26 — Accessibility: unlabeled CSV file input and non-associated admin row labels
**Module:** `/admin/products`, `/admin/categories`
**Persona:** Inexperienced User / Assistive-technology user
**Category:** Accessibility
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** Automated control audit found 1 unlabeled control on `/admin/products` (`<input type="file" accept=".csv,text/csv">` with no label or `aria-label`). Public pages had 0 unlabeled buttons/inputs. Category row inputs use visual `<label className="label">` elements without `htmlFor`/wrapping, so clicks on those labels do not focus the associated input.
**Expected Behaviour:** Every form control has a programmatic accessible name.
**Steps to Reproduce:** Browser evaluate unlabeled controls on `/admin/products` → 1 file input; inspect `.admin-check` / category row label markup.
**User Impact:** Screen-reader and keyboard users struggle with CSV import and admin row editing.
**Business Impact:** Accessibility compliance risk.
**Recommended Change:** Add `aria-label="Product CSV file"` and associate row labels with inputs via `htmlFor` or element wrapping.
**Evidence:** Browser audit `/admin/products unlabeledControls 1`.

### F-27 — Checkout address validation is minimal; no policy links at payment time
**Module:** `/checkout`, `Footer.tsx`
**Persona:** Inexperienced User, First-Time Visitor
**Category:** Usability / Trust
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** `country` and `state` are free-text; `pincode` is validated only as `min(4)` on the backend with no Indian PIN-code format check. Footer/checkout provide no shipping, return, refund, or privacy policy links.
**Expected Behaviour:** Clear validation and accessible policy information before payment.
**Steps to Reproduce:** Inspect `checkout` form inputs and `orderController.js` `addressSchema`; inspect Footer help links.
**User Impact:** Mis-typed PIN/country can cause failed delivery; shoppers cannot verify return terms before paying.
**Business Impact:** Delivery failures and checkout hesitation.
**Recommended Change:** Validate 6-digit Indian PIN codes and country/state lists; add policy pages and link them at checkout/footer.

### F-28 — Admin category reorder acts immediately without undo or sort-order visibility
**Module:** `/admin/categories`
**Persona:** Administrator, Inexperienced User
**Category:** Usability / Operational safety
**Priority:** P3
**Confidence:** Confirmed
**Current Behaviour:** Dragging a row or clicking ↑/↓ immediately POSTs `/admin/categories/reorder` (persisting global display order) with no confirmation, undo, or numeric position display; the visibility checkbox also saves immediately while other edits require **Save**.
**Expected Behaviour:** Reordering is explicit/reversible, and immediate-save controls are visually distinguished from draft edits.
**Steps to Reproduce:** On `/admin/categories`, click ↑ on a row → order permanently changes with "Category display order saved"; no undo control.
**User Impact:** Accidental reorder affects homepage and navigation immediately.
**Business Impact:** Merchandising mistakes go live instantly.
**Recommended Change:** Add an explicit "Save order"/"Discard" or undo toast, display position numbers, and clarify which controls save instantly.
**Evidence:** `admin/categories/page.tsx` `move()`/`persistOrder()`/`toggleVisible()`.

---

## 9. Recommended Improvements

Beyond the finding-specific changes above, the following cross-cutting improvements are worth considering:

1. **Single pricing authority:** Move all cart totals (guest and authenticated) behind one server-side preview endpoint so shipping, automatic discounts, coupons, and gift extras are computed identically everywhere.
2. **Catalogue health dashboard:** Add admin visibility into untagged age groups, missing product images, zero-variant active products, and products excluded from age filters.
3. **Operational alerts & inbox:** Extend `Notification` to customer-facing channels and add admin alerts for pending reviews, failed payments, and low stock on high-sellers.
4. **Consistent confirmation patterns:** Standardise `confirm()` or modal confirmations across all destructive/high-impact actions (products, variants, categories, coupons, discounts, CMS, payment status changes, category reorder).
5. **Documentation parity:** Keep `ADMIN_USER_MANUAL.md` and `README.md` in sync with shipped features; add a customer help/policy area.
6. **Rate-limit and failure UX:** Raise/tune rate limits for legitimate admin workflows and show retryable UI states instead of silently empty menus or lists.
7. **Lifecycle completeness:** Customer address book, password recovery, order cancellation/returns, real refund execution, and admin user management.

---

## 10. Prioritized Implementation Backlog

### Immediate attention (P1 — before any customer launch)
| ID | What should change | Why it matters | Module |
| --- | --- | --- | --- |
| F-01 | Add storefront pagination / load-more with URL page state | 60 of 72 live products are currently unreachable | `/shop`, `catalogController` |
| F-02 | Backfill `ageGroups` on existing products; add CSV/seed support and untagged warnings | "Shop by Age" returns 0 products on live data | `Product`, CSV import, seed, `/shop` |
| F-03 | Add pagination to admin Products, Orders, Customers, Reviews | Admins cannot manage records beyond first API page | Admin lists |
| F-04 | Unify guest/authenticated pricing (shipping + automatic discounts) | Guest bag shows "Shipping Free" then charges ₹49 after login | `/cart`, `/checkout`, `cartController` |

### High-priority implementation (P2)
| ID | What should change | Why it matters | Module |
| --- | --- | --- | --- |
| F-05 / F-06 | Implement real wishlist and newsletter persistence or remove controls | Both currently fake success to users | `ProductCard`, homepage, backend |
| F-07 / F-15 | Full coupon/discount edit, scheduling, scope, usage stats, and confirmation | Backend capabilities unreachable from UI; accidental deletion | `/admin/discounts` |
| F-08 | Password reset/change + admin user management | Account lockout and admin credential management | `/login`, `/account`, `/admin` |
| F-09 / F-19 | Customer order notifications + review moderation status/alert | Checkout promises updates; reviews silently hidden | Order flow, reviews |
| F-10 / F-11 | Customer cancel/return requests; real refund execution + amounts; valid-transition UI | Order/refund lifecycle incomplete and financially risky | `/account/orders`, `/admin/orders` |
| F-12 / F-24 | Add `ageGroups`/specifications to CSV; bulk age-group tagging/filtering | Bulk cataloguing cannot satisfy global age groups | CSV import, `/admin/products` |
| F-14 | Address book UI backed by existing `/profile/addresses` API | Returning customers retype addresses | `/account`, `/checkout` |
| F-16 / F-17 | Dynamic footer links and PDP global age-group badges | Dead links and disconnected age filters | Footer, PDP |
| F-20 | Configure durable media storage and repair broken `/uploads` images | 7 of 12 visible products and hero inset show broken images | Media storage/CMS |

### Medium-priority implementation (P3)
- F-13 guest gift options; F-18 manual/policy documentation; F-21 navigation error/retry states; F-22 coupon nudge eligibility; F-23 product deletion vs stock release safety; F-25 category menu scroll affordance; F-26 accessibility labels; F-27 address/PIN validation and policy links; F-28 category reorder undo.

### Low-priority enhancements
- Category mega-menu search or 2-column layout for large catalogues; admin bulk stock/threshold editing; coupon terms display on storefront; saved-address labels/defaults; structured FAQ search.

---

## 11. Testing Limitations

- **No destructive testing:** No real orders, payments, refunds, product mutations, customer registrations, or data changes were performed. Admin and customer logins used seeded development accounts; only browser-local guest carts were modified during exploration.
- **Payment gateway:** Live Razorpay credentials/webhooks were not tested; only the simulated test-mode adapter was exercised in prior automated checks.
- **Rate limiting:** The running development backend on port 5001 reached its 300-request/15-minute limit near the end of the audit (HTTP 429). Remaining UI checks were completed on an isolated seeded stack on separate ports; F-21 documents the resulting silent navigation failure.
- **Environment-specific E2E failures:** Two pre-existing Playwright scrollytelling tests fail in this headless environment due to `prefers-reduced-motion: reduce`; they are unrelated to the audited features.
- **Production infrastructure:** R2 media storage, email/SMS delivery, and deployed environment variables could not be verified.

---

## 12. Final Product Readiness Assessment

**Verdict: Not ready for real customers.**

The underlying engineering is strong: server-side price/stock validation, payment signature reconciliation, inventory movement auditing, optimistic concurrency for homepage CMS, and a wide admin surface are genuine strengths. However, a real user today cannot browse 60 of 72 products, cannot use any "Shop by Age" entry point (all return zero results), and sees incorrect shipping in the guest bag before sign-in. Administrators cannot page through products/orders/customers/reviews beyond the first API page, cannot edit or schedule promotions, cannot manage users/passwords, and cannot execute real refunds. Prominent UI affordances (wishlist heart, newsletter) deceive users by reporting success without saving anything, and live imagery is visibly broken.

**Minimum conditions before launch:**
1. Resolve all four P1 findings (pagination on shop and admin lists, age-group data/import backfill, unified guest pricing).
2. Repair media storage and broken images (F-20).
3. Implement or remove fake affordances (wishlist, newsletter) and add password recovery (F-05, F-06, F-08).
4. Complete customer/order lifecycle essentials: notifications, cancellation/returns, real refund recording, address book (F-09, F-10, F-11, F-14).
5. Update documentation and customer policy pages (F-18, F-27).

Once those are addressed and verified in a production-like environment with durable storage and a real payment gateway, the application would be a credible, complete storefront.

---

## Verification of Read-Only Compliance

Before writing this report, `git status --short` was compared against the state captured at audit start: the same 25 modified/untracked application files exist, with no additional modifications, no files created by the audit inside the repository, no migrations run, and no production data changed. Temporary screenshots were written only to the approved system temp folder, and isolated test services on ports 5002/3001 were stopped afterwards.

---

## 13. Implementation Status & Verification Evidence (Remediation Pass)

All findings F-01 through F-28 were addressed in the subsequent implementation pass. Original findings above are preserved verbatim as the audit record.

| ID | Status | Verification |
| --- | --- | --- |
| F-01 | Completed | `/shop` sends `page`, syncs `?page=` in URL, resets to 1 on filter change, renders Previous/Next + "Page X of Y". |
| F-02 | Completed | Reversible backfill script (`backend/scripts/backfillAgeGroups.js`, `--dry-run`/`--apply`/`--revert`) derived tags from verified variant ranges; applied to development DB (72 of 93 products tagged; 21 have no derivable range). Seed derives tags. Live `/api/catalog/products?ageGroup=0–3M` now returns 23 (was 0). |
| F-03 | Completed | Pagination added to admin Products, Orders, Customers and Reviews (Inventory already had it). Backend `total`/`pages` consumed. |
| F-04 | Completed | Single authoritative public `POST /api/catalog/cart-quote` reuses `buildCartResponse`; guest and authenticated carts now match (₹49 shipping below ₹999, automatic discounts, gift extras). Integration test asserts parity. |
| F-05 | Completed | Persistent wishlist: localStorage for guests, `/api/profile/wishlist` for accounts with merge on login; `/wishlist` page + header link. Reload persistence verified in browser. |
| F-06 | Completed | `POST /api/catalog/newsletter/subscribe` with consent validation, duplicate handling, admin subscriber list in CMS; browser newsletter submission confirmed. |
| F-07 | Completed | Full coupon/discount edit, scheduling, scope (categories/products/age groups), min/cap, and coupon usage stats UI; backend validation of window and percentage; integration tested. |
| F-08 | Completed | Single-use 30-min password reset tokens (`PasswordResetToken`), `/forgot-password`, `/reset-password`, change-password in `/account`, admin `/admin/users` CRUD with last-admin/self protection. Integration tested. |
| F-09 | Completed | `CustomerNotification` inbox at `/account/notifications`, Header account link, notifications emitted on order placement/confirmation/failure/status/cancellation/return/refund; optional `NOTIFICATION_WEBHOOK_URL` (no real sends in dev/test). |
| F-10 | Completed | Customer cancel (`POST /api/orders/my/:id/cancel`) and return request (`POST /api/orders/my/:id/return-request`) with UI; admin `GET /api/admin/orders/:id/transitions` drives valid status options. |
| F-11 | Completed | `Refund` model + `POST /api/admin/orders/:id/refunds` with provider refund via `createProviderRefund` (simulated in test mode) or documented offline settlement requiring reference; refund history on customer/admin order pages. |
| F-12 | Completed | CSV template/import now supports `ageGroups` (enum-validated) and `specifications` (`Key:Value`), with row-level errors. |
| F-13 | Completed | Guest gift options in `/cart` and `/checkout` backed by `guestCart.mjs` extras + cart quote. |
| F-14 | Completed | Address book UI in `/account` (add/remove/default) using existing `/api/profile/addresses`, and saved-address picker in `/checkout`. |
| F-15 | Completed | Coupon nudge dismissal persisted in sessionStorage; confirmation dialogs added to coupon/discount deletion; cart modal shown only to authenticated users. |
| F-16 | Completed | Footer category and age links driven by `/api/catalog/filters/meta`; policy links added. |
| F-17 | Completed | PDP displays `product.ageGroups` badges linking to age-filtered shop. |
| F-18 | Completed | `ADMIN_USER_MANUAL.md` and `README.md` updated; `/policies/shipping`, `/policies/returns`, `/policies/privacy` added and linked from Footer/checkout. |
| F-19 | Completed | Pending-moderation notice in PDP form, "Pending approval" badge in `/account` My reviews, admin notification on unverified review submission. |
| F-20 | Completed (code + tooling; live asset repair requires operator storage) | `ProductImage` fallback on storefront/PDP/cart/home/hero, `/api/admin/media/health` + CMS Asset health tab, `backend/scripts/syncUploadsToR2.js` migration script. Missing live `/uploads` files cannot be regenerated without original assets or R2 access. |
| F-21 | Completed | Header loads nav meta with explicit error state + Retry button for both desktop mega menu and mobile drawer. |
| F-22 | Completed | `getCouponNudge` now checks schedule, usage/per-customer limits, and product/category scope. |
| F-23 | Completed | `deleteProduct` blocks permanent deletion while any active (unsettled) order references the product; `releaseOrderStock` tolerates missing variants via snapshots. |
| F-24 | Completed | Admin product age-group filter (including Untagged), row selection, bulk set age groups/activate/deactivate/archive/restore, "Derive age groups from variants" action, "No age groups" warning badge, accessible CSV label. |
| F-25 | Completed | Mega menu shows category count, search box for >6 categories, and "Scroll for more" hint. |
| F-26 | Completed | Admin CSV input accessible name; category row labels associated via `htmlFor`. |
| F-27 | Completed | 6-digit Indian PIN validation client & server (international postal codes still supported), policy links at checkout. |
| F-28 | Completed | Category reorder confirmation, visible `#position`, and Undo on success notice. |

**Verification results:**
- `backend`: `npm run lint` ✓; `npm test` — **37/37 pass** (27 original integration/unit + 5 upgrades + 5 new remediation tests covering parity, backfill/CSV, wishlist/newsletter/password/admin users, notifications/cancel/return/refunds, promotions/media/nudge).
- `backend/scripts/backfillAgeGroups.js --dry-run` on development DB: `products: 93, changed: 21, derivedEmpty: 21` (72 previously untagged products now tagged; idempotent).
- `frontend`: `npm run typecheck` ✓; `npm run test:config` — **12/12 pass**; `npm run build` ✓ (30 static/dynamic routes incl. `/wishlist`, `/forgot-password`, `/reset-password`, `/policies/[slug]`, `/admin/users`).
- Playwright `desktop-chrome` on isolated stack: **21/23 pass**, including full checkout → order history → review flow, guest cart sign-in merge, admin CMS/uploads/inventory. The 2 remaining failures are the pre-existing reduced-motion scrollytelling tests (environmental `prefers-reduced-motion: reduce`).
- Browser checks confirmed: newsletter persistence, wishlist reload persistence, guest shipping ₹49 / total ₹398 with gift options, PDP age badges, dynamic footer links, admin pages and account sections.

**New environment variables / external setup required:**
- `NOTIFICATION_WEBHOOK_URL` (optional): customer email/SMS + password-reset link delivery. Without it, notifications stay in-app and reset tokens are shown as development-only links (never in production).
- `MEDIA_STORAGE=r2` + R2 credentials for durable uploads; run `node backend/scripts/syncUploadsToR2.js` to migrate existing `/uploads` files.
- Razorpay live credentials for real refunds (`createProviderRefund`); simulated in `NODE_ENV=test`.

**Known limitations:** Live `/uploads` images missing from local disk require original assets or a durable volume migration; no real customer notifications or real payments/refunds were sent during testing; 21 of 93 development products have no age-range data from which to derive tags and remain untagged until edited.

### 13.1 Production Hardening Pass — Persistent Media; Payments & Notifications Deferred

- **Persistent media storage implemented (R2 required in production):** `MEDIA_STORAGE` defaults to `r2` when `NODE_ENV=production` and local only in development/test. Production startup fails fast if `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` or `R2_PUBLIC_BASE_URL` are missing. Every admin upload (products, categories, variants, CMS, homepage, logo) is written to R2 and returns an absolute public URL that is stored in MongoDB, so the media is shared across the whole website for all users and survives restarts/redeploys. Multer uses an OS temp staging directory in R2 mode (removed after upload), so production does not depend on writable local disk. `HeadObject` checks power Asset health and `syncUploadsToR2.js` migrates legacy local `/uploads` files. Local atomic writes (`MEDIA_UPLOADS_DIR`, temp + fsync + rename) remain for development/tests.
- **Payments deferred:** `checkout` returns HTTP 503 *before* reserving stock when Razorpay credentials are absent; `/api/catalog/settings` exposes `paymentsEnabled`, and `/checkout` shows "Payments temporarily unavailable" and disables Pay.
- **Notifications deferred:** no external email/SMS webhook required; customer notifications remain in the in-app inbox. Admin-assisted password recovery (`POST /api/admin/users/:id/reset-password` + button in `/admin/users`) revokes active sessions when email delivery is not configured.
- **Preflight updated:** `check:prod` now requires `MEDIA_STORAGE=r2` with valid non-placeholder R2 credentials and warns — without failing — when live payments or external notifications are not configured.
- **Verified:** `npm run check:prod` passes with R2 configuration and fails with missing R2 variables; production-mode boot with R2 configuration starts successfully without requiring a local uploads directory and reports `paymentsEnabled=false`; checkout returns 503 without order/stock mutation when payments are unconfigured; R2 upload unit tests verify immutable Cache-Control metadata, absolute `R2_PUBLIC_BASE_URL` URLs and legacy migration; backend 39/39 tests pass; frontend typecheck ✓, config tests 12/12 ✓, production build ✓ (30 routes); focused Playwright checks (admin image upload, checkout/review flow) 3/3 pass.
