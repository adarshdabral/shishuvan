# Shishuvan Store Admin User Manual

## Purpose and Audience

This guide explains the administration tools available in the ShishuVan Store website. It is for authorized store administrators who manage the catalogue, stock, orders, promotions, and storefront content.

## Accessing the Admin Panel

1. Open the store website and sign in with the administrator account issued to you.
2. An account with the admin role is routed to the Admin area. If needed, open `/admin` on the same website.
3. Use **View storefront** to preview the customer-facing site.
4. To sign out, open the account menu in the site header and choose **Log out**.

Admin pages require an authenticated admin account. If you are redirected to sign-in or see an access error, sign in again. If it continues, contact the person who manages store accounts. Do not share administrator credentials.

## Admin Navigation and Shared Controls

The Admin sidebar contains:

- **Overview**: sales and catalogue summary, notifications, and low-stock watch.
- **Products**: create products, manage the catalogue, and import products by CSV.
- **Categories**: organize products into storefront categories.
- **Inventory**: adjust stock and review stock movement history.
- **Orders**: find orders and manage fulfilment and payment records.
- **Customers**: search customer profiles and purchase history.
- **Discounts & Coupons**: create and maintain automatic discounts and coupon codes.
- **Settings**: configure gift wrap and custom-message options.
- **Homepage Editor**: edit homepage sections and their presentation.
- **Content (CMS)**: manage carousel entries, FAQs, testimonials, featured products, newsletter subscribers, and uploaded-asset health.
- **Reviews**: approve, reject or remove customer reviews; product ratings update automatically.
- **Users & Access**: provision staff/customer accounts and manage roles and active status.

The breadcrumb at the top shows your location. The current section is highlighted in the sidebar. Most pages show a success or error notice after an action; read it before repeating an operation.

## Dashboard Overview

The Overview page is the starting point for store operations.

- Use the **Period** selector to view today, yesterday, the last 7 days, the last 30 days, this week, or this month.
- Select **Refresh** after changing the period or when you want to reload the figures.
- Headline and operations cards summarize revenue, orders, products, stock, and customers.
- The charts show paid-order revenue trends and sales by category for the selected period.
- **Notifications** shows recent store events. Use **Mark read** on one item or **Mark all read** to clear the unread count. **Open** follows the notification link.
- **Stock watch** lists variants that are low or out of stock. Use **Inventory** to go to stock-management tools.

## Managing Categories

Categories group related products for customers. Create categories before adding products that belong to them.

1. Open **Categories**.
2. Under **Add category**, enter a name (required), and optionally add a description and image URL.
3. To upload an image, choose **Upload image** and select a supported image file. Review its preview; use **Remove image** to clear it.
4. Select **Add category**.
5. To edit an existing category, change its name, description, image, or **Active** setting in its row. Preview the image, remove it if needed, then choose **Save** to publish your changes in the storefront category menu and matching homepage tile.
6. To remove a category, choose **Delete** and confirm. A category that is still assigned to products cannot be deleted; deactivate it instead or first reassign those products.

## Managing Products

Open **Products** to search and manage the catalogue. You can search by text and press Enter or select **Search**.

### Creating a product

1. Complete **Name** and choose a **Category**. These are required.
2. Set **Gender** if needed: **Boys**, **Girls**, or **Unisex** (the default).
3. Add optional short and full descriptions.
4. Add images by selecting multiple files at once or by adding image URLs. Review the previews, choose the primary image, and reorder or remove images as needed.
5. In **Product age groups**, select any existing labels or type a custom label and choose **Add age group**. You can assign multiple labels; duplicates are prevented ignoring case. Labels must be 1–40 characters, and a product can have up to 20. **All Ages** replaces other selections.
6. Choose whether the product is **Active** and/or **Featured**.
7. Select **Create product**. A success message appears, and the product can then be opened from the catalogue.
8. Open the product's **Manage** page to add its age-specific variants. A product needs an active variant to be purchasable.

To edit an existing product, select **Manage** beside it, make changes, and use **Save product**.

### Product Images

Product images can be entered as URLs or uploaded from your device. Select multiple files in one upload; up to 10 images are supported per product. The upload control accepts JPEG, PNG, WebP, GIF, and AVIF images up to 8 MB each. Use **Make primary** to move an image to the front, **Move up/Move down** to reorder, and **Remove** to delete it from the product. The same controls are available when editing a product. Do not set a multipart Content-Type manually; the browser handles the upload format.

Development/test local storage can return a site-relative path such as `/uploads/...`; production Cloudflare R2 returns the configured absolute public URL. Keep the returned URL intact when editing the product. If an upload succeeds but saving the product fails, check the displayed validation message and confirm that the backend is configured for its selected storage mode.

### Product Variants

Each variant is a separately purchasable SKU. In the product's **Manage** page, complete the **Add variant** form:

- Enter a distinct SKU and an age-group label.
- Set the minimum and maximum age in months.
- Enter the price, stock quantity, and low-stock threshold.
- Optionally set a discounted price and upload or enter a variant image.
- Select **Add variant**.

To update an existing variant, edit its row and choose **Save**. Use **Delete** only when that SKU should no longer be offered. Confirm price, age range, and stock before saving; customer checkout uses server-side prices and stock.

## Inventory and Stock Adjustments

The Inventory page starts with product, total-unit, low-stock, and out-of-stock counts. Use the inventory table to search by product, category, or SKU; filter stock status; and sort by SKU, price, or quantity.

For each SKU, enter a quantity and a reason, then choose **Add**, **Deduct**, or **Set quantity**. The server prevents a deduction larger than available stock. Save a low-stock threshold from the same row. Every stock change is recorded with its timestamp, reason, before/after quantities, and actor in **Recent inventory movements**. Orders reserve stock at checkout; eligible pre-shipment cancellations and refunds release it once. Shipped or delivered orders are not automatically restocked on refund.

### Inventory CSV

Use **Export inventory CSV** to download current SKU, product, category, price, quantity, and low-stock threshold values. For imports, provide `sku` and `stock`; `lowStockThreshold` and `reason` are optional. Select **Preview inventory import** first to validate rows, then import. Unknown SKUs and invalid values are reported by row; duplicate SKUs in one file are skipped. The importer records stock movements for quantity changes.

## Managing Orders

1. Open **Orders** and search by order number, customer name, or email. You may also filter by fulfilment status.
2. Select **View** beside an order to inspect its items, shipping address, totals, payment status, and status history.
3. Under **Update status**, select the next valid fulfilment status and optionally add a note. Choose **Update status**. The application rejects transitions that are not allowed and records successful changes in the status history.
4. Use the **Payment** section only to record a payment state that has been independently verified. Add a reconciliation note or reference and choose **Update payment status**.

Fulfilment statuses include pending payment, confirmed, processing, packed, shipped, out for delivery, delivered, cancelled, and returned. Payment statuses include pending, paid, failed, refund pending, partially refunded, and refunded.

Customer payments are processed through a server-side payment flow that verifies signatures and reconciles the captured amount before confirming an order. Failed payments automatically release reserved stock and can be retried from checkout without creating a duplicate order. Use the **Payment** section only for manual adjustments or reconciliation of independently verified payments (for example, offline transfers); an order status change is not proof of payment.

## Managing Customers

Open **Customers** to search by name, email, or phone. The list shows registration date, order count, spend, and last order. Select **View** to see a customer's contact details, segment, order statistics, and purchase history. Select an order in that history to open its order page.

Customer details are personal information. Use them only for store operations and customer support; do not copy them into public notes or share them outside the authorized team.

## Coupons and Discounts

The **Discounts & Coupons** page has two sections.

### Coupon codes

1. Enter a code, choose **Percentage** or **Fixed amount**, and enter its value.
2. Set an optional minimum order value, maximum discount, total usage limit, per-customer limit, and description.
3. Choose **Create coupon**. New coupons are active by default.
4. Use **Deactivate** or **Activate** to control whether a code can be used. Choose **Delete** only when the code should be removed.

Check the type and value carefully before creating a coupon. A percentage value means a percent; a fixed amount is in rupees.

### Automatic discounts

Enter a name, description, type, value, and priority, then choose **Create discount**. Active automatic discounts are applied when eligible; a discounted price set on a product variant can also act as an automatic discount. Use **Activate/Deactivate** to control an existing discount. Delete only when it should no longer be available.

## Homepage Content

The **Homepage Editor** controls homepage text, imagery, links, and section content. Select a section tab, make edits, then choose **Save homepage**. Changes are published to the storefront after saving.

Sections available in the editor:

- **Hero**: main headline, copy, calls to action, trust badges, images, and inset details.
- **Marquee**: scrolling phrases.
- **Age stages**: age-stage heading, descriptions, images, and shop links.
- **Categories**: category tiles, descriptions, images, tone, and size.
- **Highlights**: section heading.
- **Showcase**: featured showcase pieces, display prices, images, and optional product links.
- **Featured**: section heading and CTA. Which products appear is managed in **Content (CMS) → Top featured products**.
- **Brand story**: story chapters, images, and CTA.
- **Values**: store promises, text, and icons.
- **Testimonials**: section heading; testimonial entries are managed in Content (CMS).
- **FAQs**: section heading and CTA; questions and answers are managed in Content (CMS).
- **Closing CTA**: final headline, copy, images, and calls to action.
- **Newsletter**: heading, description, button label, and success message.
- **Links & bar**: upload, preview, replace, or remove the site logo; edit support links, social links, announcement-bar copy, and chat label. The logo is used in the storefront header/footer and admin header. If removed, the ShishuVan text mark is shown.

Use the **Add**, **Remove**, and move-up/move-down controls to manage repeated entries where shown. Choose **Reload** to reload the saved version and discard unsaved edits. **Reset to defaults** resets the homepage content after a confirmation; use it carefully.

For links, use a site-relative path such as `/shop`, a valid in-page anchor, or an HTTPS URL. Social links must use HTTPS. Images should be a site-relative path or an HTTPS URL. Logo uploads accept raster images only; SVG files are not accepted. If another administrator has saved changes, reload the latest revision, review your edits, and save again.

## Store Settings

Open **Settings** to configure checkout options:

- **Gift wrap**: enable or disable it; set the storefront label, description, and price.
- **Custom message**: enable or disable it; set the label, description, price, and maximum message length.

Choose **Save settings** to publish changes. The settings page confirms that changes are live immediately. A price of zero makes the option free; checkout enforces the saved server-side settings.

## Notifications

Notifications appear in the Overview page's **Inbox**. They can report order updates, payment changes, customer registrations, and stock events. Choose **Open** to go to the related page, **Mark read** for one item, or **Mark all read** to clear all unread items.

## Bulk Product Import

The Products and Inventory pages provide separate CSV import controls. Use the downloaded product template rather than creating its column names from memory.

1. Download the CSV template.
2. Fill in one row per variant. Required columns are `productName`, `categorySlug`, `variantSku`, `ageGroupLabel`, `minAgeMonths`, `maxAgeMonths`, `price`, and `stock`.
3. Keep the SKU stable when updating an existing variant. `categorySlug` accepts either an existing category slug or its display name; capitalization and extra whitespace are normalized. Categories are never created by import.
4. Choose the CSV file and select **Preview (dry run)** or **Validate (dry run)**. A dry run checks rows without importing them.
5. Review the preview and every row error. Correct the CSV and validate again before importing.
6. Select **Import now** or **Import CSV** only after reviewing the preview.

The importer reports ready, imported, skipped, and failed row counts, with row-level details. Duplicate SKUs within one file are skipped. Valid rows can import while invalid rows are reported, so review the final result rather than assuming the whole file succeeded or failed as one transaction. CSV files are limited to 5 MB.

The template's columns are:

```text
productName,productSlug,categorySlug,gender,description,shortDescription,productImageUrl,isActive,isFeatured,variantSku,ageGroupLabel,minAgeMonths,maxAgeMonths,price,discountedPrice,stock,lowStockThreshold,variantImageUrl,tags
```

## Image Uploads and Image URLs

Use the upload control next to the relevant image field. Wait for the success message, then save the category, product, variant, CMS entry, or homepage content that references that image. Uploading a file and saving the record are separate actions.

Supported formats are JPEG, PNG, WebP, GIF, and AVIF; the upload limit is 8 MB per image. If an upload is rejected, check the file type and size. If uploaded files are stored on an ephemeral server filesystem, they may not survive a redeploy or restart; ask the hosting administrator whether persistent storage is configured before relying on uploads as permanent assets.

## Troubleshooting

- **Can't open Admin pages**: sign in with an admin-role account. A customer account cannot use the Admin area.
- **Product cannot be purchased**: verify that the product is active and has an active variant with a valid SKU, age range, price, and stock.
- **Product or variant save fails**: read the error notice, confirm a category is selected, and check required fields and numeric values.
- **Image upload fails**: use a supported image format under 8 MB and wait for the upload result before saving the associated record.
- **CSV shows row errors**: use the template, verify category slugs and required fields, and check that ages, price, and stock are valid numbers.
- **Order status is rejected**: choose a status transition allowed from the order's current status.
- **Dashboard or list does not load**: refresh once. If an authentication error persists, sign in again and contact the system administrator with the page and time of the failure.
- **Homepage save reports another update**: reload the latest version, review your changes, and save again.

When reporting a problem, include the page, the action you took, and the visible error message. Never include a password, token, or payment-card details.

## Security and Good Operating Practices

- Use only your own authorized administrator account; never share credentials.
- Sign out when finished on a shared device.
- Verify prices, stock, category, and product status before publishing a product.
- Confirm payment independently before recording a payment as paid.
- Review a CSV dry run before importing; keep a copy of the source file for operational records.
- Treat customer information and order addresses as confidential.
- Avoid deleting products or content unless you are certain they are no longer needed.

## Global Age Groups, Specifications & Product Lifecycle

- **Global age groups** are store-wide product attributes, not categories. Only these ten values are allowed: `0–3M`, `3–6M`, `6–9M`, `6–12M`, `9–12M`, `12–18M`, `18–24M`, `1–2Y`, `2–3Y`, `3–5Y`. Select multiple values when creating or editing a product; they drive customer age filters across the shop.
- Use **Derive age groups from variants** on the Products page to populate tags from verified variant age ranges without arbitrary assignments. Derived tags are marked as `derived`; manual edits are never overwritten.
- Select products with the row checkboxes to **Set age groups**, **Activate**, **Deactivate**, **Archive** or **Restore** in bulk. Filter by age group or choose **Untagged products** to find gaps.
- **Specifications** are dynamic key–value entries added in the product create/edit forms and displayed on the product detail page.
- **Archive/Restore** hides or restores a product without deleting it. **Delete** is permanent and blocked while an active order references the product; historical settled orders keep their full snapshots.
- CSV imports support `ageGroups` (pipe-separated, e.g. `0–3M|3–6M`) and `specifications` (`Key:Value|Key:Value`). Download the updated CSV template for the exact column names.

## Category Display Order & Visibility

Drag category rows or use the ↑/↓ buttons to set global display order; a confirmation and **Undo** option are provided. Category position is reflected on the homepage, header menu, footer, and shop filters. Use **Visible on storefront** to hide/show a category without deleting it. New categories are appended at the end.

## Promotions

Coupons and automatic discounts support editing, activation/deactivation, start/end schedules, minimum order value, maximum discount, and product/category/age applicability. Use **Usage** beside a coupon to view redemptions and total discount. Deleting a promotion always asks for confirmation. Discount rules are validated and enforced server-side.

## Orders, Returns & Refunds

- Customers can cancel eligible orders until the packed stage and request returns after dispatch/delivery from their order page.
- The admin status dropdown shows only valid next transitions.
- Refunds are issued from the order page through the payment provider or as a documented offline settlement with a reference. Provider refunds require gateway confirmation; offline refunds require a settlement reference. Refund history is recorded on both customer and admin order pages.

## Customer Accounts & Notifications

- Customers have a persistent wishlist, saved address book, password change, in-app notification inbox, and consent-based newsletter opt-in.
- Forgotten passwords can be reset with single-use, 30-minute tokens delivered through the configured notification webhook (or shown as a local development link when no email provider is configured).
- Customer notifications cover order placement, payment confirmation/failure, status changes, cancellations, returns and refunds. No external email/SMS is sent unless `NOTIFICATION_WEBHOOK_URL` is configured in a non-test environment.
- Storefront policy pages: `/policies/shipping`, `/policies/returns`, `/policies/privacy`.

## Media Storage

Uploaded images are validated (JPEG/PNG/WebP/GIF/AVIF up to 8 MB). In production, media is stored in **Cloudflare R2** and every uploaded asset receives a public HTTPS URL that is saved with the product, category, CMS entry, homepage section or logo. Because all visitors and server instances read the same R2 bucket, an image uploaded by an administrator appears across the whole website for all users immediately after saving.
- **Required production configuration:** `MEDIA_STORAGE=r2`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`. The server refuses to start if any are missing.
- **Migrating old local uploads:** run `node backend/scripts/syncUploadsToR2.js` to copy existing local `/uploads` files into R2; existing `/uploads/<file>` URLs continue to resolve.
- Local disk storage is used only in development and tests.

**Content (CMS) → Asset health** reports referenced uploads that are missing from the active storage backend; storefront images use a safe fallback until repaired.

**Payments:** new orders use Cashfree Hosted Web Checkout. If Cashfree credentials are not configured, checkout displays "Payments temporarily unavailable" and returns HTTP 503 before reserving stock. Payment confirmation is verified server-side and through the signed Cashfree webhook. Historical Razorpay orders remain available; their refunds use the legacy Razorpay path. If an external notification webhook is not configured, customer updates stay in the in-app Notifications inbox, and staff can issue a secure password reset (revoking all active sessions) from **Users & Access → Reset password**.
