import { test, expect, type Page } from '@playwright/test';
import { rm } from 'node:fs/promises';
import path from 'node:path';

const ADMIN = { identifier: process.env.E2E_ADMIN_EMAIL || 'admin@shishuvanstore.com', password: process.env.E2E_ADMIN_PASSWORD || 'Admin@12345' };
const CUSTOMER = { identifier: process.env.E2E_CUSTOMER_EMAIL || 'customer@shishuvanstore.com', password: process.env.E2E_CUSTOMER_PASSWORD || 'Customer@12345' };

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const el = document.documentElement;
    return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, diff: el.scrollWidth - el.clientWidth };
  });
  expect(overflow.diff, `horizontal overflow ${JSON.stringify(overflow)}`).toBeLessThanOrEqual(2);
}

async function expectNoBrokenImages(page: Page) {
  // give lazy images near viewport a moment
  await page.waitForTimeout(300);
  const broken = await page.evaluate(() =>
    Array.from(document.images)
      .filter(img => !img.closest('[aria-hidden="true"]'))
      .filter(img => {
        const rect = img.getBoundingClientRect();
        const visible = rect.width > 0 && rect.height > 0;
        return visible && img.complete && img.naturalWidth === 0;
      })
      .map(img => img.getAttribute('src') || img.currentSrc || '(no-src)')
  );
  expect(broken, `broken images: ${broken.join(', ')}`).toEqual([]);
}

function trackConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(String(err)));
  page.on('console', msg => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    const text = msg.text();
    // Ignore noisy non-app errors.
    if (/favicon|Failed to load resource.*favicon|third-party|chrome-extension/i.test(text)) return;
    if (msg.type() === 'warning') return;
    errors.push(text);
  });
  return errors;
}

async function login(page: Page, creds: { identifier: string; password: string }, next = '/shop') {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email or username').fill(creds.identifier);
  await page.getByLabel('Password').fill(creds.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(url => !url.pathname.includes('/login'), { timeout: 15000 });
}

test.describe('storefront routes and quality', () => {
  test('home renders key sections with no console errors, broken images, or overflow', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Little things');
    await expect(page.getByRole('heading', { name: /Growing up, beautifully/i })).toBeVisible();
    await expect(page.getByText('Seasonal highlights')).toBeVisible();
    await expect(page.getByText('Small things, big favourites')).toBeVisible();
    await expectNoBrokenImages(page);
    await expectNoHorizontalOverflow(page);
    const realErrors = errors.filter(e => !/hydration/i.test(e) && !/Download the React DevTools/i.test(e));
    expect(realErrors, realErrors.join('\n')).toEqual([]);
  });

  test('core routes respond and render', async ({ page }) => {
    const routes = ['/', '/shop', '/cart', '/checkout', '/login', '/register', '/account'];
    for (const route of routes) {
      const resp = await page.goto(route);
      expect(resp?.status(), `${route} status`).toBeLessThan(500);
      await expect(page.locator('body')).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
    // shop is gated to signed-in shoppers; authenticate before checking product links
    await login(page, CUSTOMER, '/shop');
    await page.goto('/shop');
    const firstProduct = page.locator('a[href^="/product/"]').first();
    await expect(firstProduct).toBeVisible();
    const href = await firstProduct.getAttribute('href');
    if (href) {
      const resp = await page.goto(href);
      expect(resp?.status(), `product ${href} status`).toBeLessThan(500);
      await expect(page.locator('h1')).toBeVisible();
      await expectNoBrokenImages(page);
    }
  });

  test('scrollytelling story changes active chapter on scroll and has static reduced-motion equivalent', async ({ browser }) => {
    // Motion-enabled context
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto('/');
    const story = page.locator('#campaign');
    await expect(story).toBeVisible();
    // scroll into story and then through it
    await story.scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(400);
    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(400);
    const active = await page.locator('.st-story-progress-steps button[aria-selected="true"] strong').first().textContent();
    // after scrolling deep into the 320vh section, we should not still be on chapter 01
    expect(active?.trim()).not.toBe('01');
    await context.close();

    // Reduced motion context
    const reduced = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const rp = await reduced.newPage();
    await rp.goto('/');
    await expect(rp.locator('.st-story-static')).toBeVisible();
    await expect(rp.locator('.st-showcase-static')).toBeVisible();
    await expect(rp.locator('.st-close-static')).toBeVisible();
    // no sticky motion sections
    await expect(rp.locator('.st-story-sticky')).toHaveCount(0);
    await reduced.close();
  });
});

test.describe('authentication routing', () => {
  test('admin login enters the Admin Shell even when next points to the shop', async ({ page }) => {
    const adminApiStatuses: Record<string, number[]> = {};
    const refreshStatuses: number[] = [];
    page.on('response', response => {
      const pathname = new URL(response.url()).pathname;
      if (pathname === '/api/admin/dashboard' || pathname === '/api/admin/notifications') {
        adminApiStatuses[pathname] ||= [];
        adminApiStatuses[pathname].push(response.status());
      }
      if (pathname === '/api/auth/refresh') refreshStatuses.push(response.status());
    });

    await login(page, ADMIN, '/shop');

    await expect(page).toHaveURL(/\/admin(?:\/)?$/);
    await expect(page.getByRole('navigation', { name: 'Admin navigation' })).toBeVisible();
    await expect(page.getByText('Total revenue (paid)')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Notifications/ })).toBeVisible();
    expect(adminApiStatuses['/api/admin/dashboard']).toContain(200);
    expect(adminApiStatuses['/api/admin/notifications']).toContain(200);

    const frontendOrigin = new URL(page.url()).origin;
    const sessionCookies = await page.context().cookies(frontendOrigin);
    for (const cookieName of ['accessToken', 'refreshToken']) {
      const cookie = sessionCookies.find(({ name }) => name === cookieName);
      expect(cookie, `${cookieName} should be set through the same-origin proxy`).toBeDefined();
      expect(cookie?.httpOnly).toBe(true);
    }
    expect(sessionCookies.find(({ name }) => name === 'shishuvan_session')?.value).toBe('1');

    await page.context().addCookies([{
      name: 'accessToken',
      value: 'invalid.access.token',
      url: frontendOrigin,
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    }]);
    await page.reload();

    await expect(page.getByRole('navigation', { name: 'Admin navigation' })).toBeVisible();
    const meStatus = await page.evaluate(async () => (
      await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
    ).status);
    expect(meStatus).toBe(200);
    expect(refreshStatuses).toContain(200);
    const refreshedCookies = await page.context().cookies(frontendOrigin);
    expect(refreshedCookies.find(({ name }) => name === 'accessToken')?.value).not.toBe('invalid.access.token');

    const logoutStatus = await page.evaluate(async () => (
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    ).status);
    expect(logoutStatus).toBe(200);
    const meAfterLogout = await page.evaluate(async () => (
      await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
    ).status);
    expect(meAfterLogout).toBe(401);
    const cookiesAfterLogout = await page.context().cookies(frontendOrigin);
    expect(cookiesAfterLogout.some(({ name }) => ['accessToken', 'refreshToken', 'shishuvan_session'].includes(name))).toBe(false);
    await page.reload();
    await expect(page).toHaveURL(/\/login/);
  });

  test('admin image upload uses the same-origin proxy and returns a usable image path', async ({ page }) => {
    await login(page, ADMIN, '/admin/categories');
    await page.goto('/admin/categories');
    await page.waitForLoadState('networkidle');
    const frontendOrigin = new URL(page.url()).origin;
    await page.context().addCookies([{
      name: 'accessToken',
      value: 'invalid.access.token',
      url: frontendOrigin,
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    }]);
    const invalidSessionMeStatus = await page.evaluate(async () => (
      await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
    ).status);
    expect(invalidSessionMeStatus).toBe(401);

    const uploadStatuses: number[] = [];
    const refreshStatuses: number[] = [];
    const uploadOrigins: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (request.method() === 'POST' && url.pathname === '/api/admin/uploads/image') {
        uploadOrigins.push(url.origin);
      }
    });
    page.on('response', response => {
      const pathname = new URL(response.url()).pathname;
      if (pathname === '/api/admin/uploads/image') uploadStatuses.push(response.status());
      if (pathname === '/api/auth/refresh') refreshStatuses.push(response.status());
    });

    const uploadResponsePromise = page.waitForResponse(response => (
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/admin/uploads/image' &&
      response.status() === 201
    ), { timeout: 10_000 });
    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'proxy-upload.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
        'base64'
      ),
    });

    const response = await uploadResponsePromise;
    expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin);
    expect(response.request().headers()['content-type']).toMatch(/^multipart\/form-data; boundary=/);

    const responseText = await response.text();
    expect(response.status(), responseText).toBe(201);
    expect(uploadStatuses).toEqual([401, 201]);
    expect(refreshStatuses).toEqual([200]);
    expect(uploadOrigins).toEqual([frontendOrigin, frontendOrigin]);
    const payload = JSON.parse(responseText);
    const filename = payload.file.filename as string;
    try {
      expect(payload.url).toBe(payload.file.path);
      expect(payload.url).toMatch(/^\/uploads\/[^/]+$/);
      await expect(page.getByText('Image uploaded.')).toBeVisible();
      const imageStatus = await page.evaluate(async imagePath => (
        await fetch(imagePath, { credentials: 'include' })
      ).status, payload.url as string);
      expect(imageStatus).toBe(200);
    } finally {
      await Promise.all([
        rm(path.resolve(process.cwd(), 'uploads', filename), { force: true }),
        rm(path.resolve(process.cwd(), '../backend/uploads', filename), { force: true }),
      ]);
    }
  });

  test('admin can upload, reorder, set primary, and edit multiple product images', async ({ page }) => {
    await login(page, ADMIN, '/admin/products');
    await page.goto('/admin/products');
    await page.waitForLoadState('networkidle');

    const uploadedFilenames: string[] = [];
    try {
      const uploadResponsePromise = page.waitForResponse(response => (
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/admin/uploads/images'
      ));
      await page.getByLabel('Upload product images').setInputFiles([
        {
          name: 'product-image-one.png',
          mimeType: 'image/png',
          buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64'),
        },
        {
          name: 'product-image-two.png',
          mimeType: 'image/png',
          buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64'),
        },
      ]);
      const uploadResponse = await uploadResponsePromise;
      expect(uploadResponse.status()).toBe(201);
      const uploadPayload = await uploadResponse.json();
      uploadedFilenames.push(...uploadPayload.files.map((file: any) => file.filename));
      await expect(page.locator('.product-image-grid img')).toHaveCount(2);
      await page.getByRole('button', { name: 'Set image 2 as primary' }).click();
      await expect(page.locator('.product-image-grid img').first()).toHaveAttribute('src', uploadPayload.files[1].url);

      await page.locator('#ap-name').fill('E2E Product With Uploaded Image');
      await page.locator('#ap-cat').selectOption({ label: 'Baby Clothing' });
      const createResponsePromise = page.waitForResponse(response => (
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/admin/products'
      ));
      await page.getByRole('button', { name: 'Create product' }).click();
      const createResponse = await createResponsePromise;
      const createPayload = await createResponse.json();
      expect(createResponse.status(), JSON.stringify(createPayload)).toBe(201);
      expect(createPayload.product.images).toHaveLength(2);
      expect(createPayload.product.images[0].url).toBe(uploadPayload.files[1].url);
      expect(createPayload.product.images[0].isPrimary).toBe(true);
      await expect(page.getByText('Product created. Open it to add age variants.')).toBeVisible();

      await page.goto(`/admin/products/${createPayload.product._id}`);
      await expect(page.locator('.product-image-grid img')).toHaveCount(2);
      await page.getByRole('button', { name: 'Move image 2 up' }).click();
      const updateResponsePromise = page.waitForResponse(response => (
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === `/api/admin/products/${createPayload.product._id}`
      ));
      await page.getByRole('button', { name: /Save product/ }).click();
      const updateResponse = await updateResponsePromise;
      const updatePayload = await updateResponse.json();
      expect(updateResponse.status(), JSON.stringify(updatePayload)).toBe(200);
      expect(updatePayload.product.images[0].url).toBe(uploadPayload.files[0].url);
      expect(updatePayload.product.images[0].isPrimary).toBe(true);
    } finally {
      await Promise.all(uploadedFilenames.flatMap(filename => [
        rm(path.resolve(process.cwd(), 'uploads', filename), { force: true }),
        rm(path.resolve(process.cwd(), '../backend/uploads', filename), { force: true }),
      ]));
    }
  });

  test('admin can search inventory and record a reasoned stock adjustment', async ({ page }) => {
    await login(page, ADMIN, '/admin/inventory');
    await page.goto('/admin/inventory');
    await expect(page.getByRole('heading', { name: 'Stock by SKU' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Inventory summary' })).toBeVisible();

    const inventoryPanel = page.locator('section.panel').filter({ has: page.getByRole('heading', { name: 'Stock by SKU' }) });
    const inventoryRows = inventoryPanel.locator('.admin-table tbody tr');
    const firstRow = inventoryRows.first();
    await expect(firstRow).toBeVisible();
    const skuLines = (await firstRow.locator('td').first().innerText()).split('\n');
    const sku = skuLines[skuLines.length - 1]?.split('·')[0].trim() || '';
    await firstRow.getByLabel('Reason for stock operation').fill('E2E inventory audit');
    await firstRow.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Stock updated and movement recorded.');

    await page.getByLabel('Search inventory').fill(sku);
    await expect(inventoryRows).toHaveCount(1);
    await expect(inventoryRows.first()).toContainText(sku);
  });
});

test.describe('CMS edit reflects on homepage', () => {
  test('admin can edit hero content and homepage reflects it', async ({ page }) => {
    test.slow();
    await login(page, ADMIN, '/admin/home');
    await expect(page.getByRole('heading', { name: 'Homepage Editor' })).toBeVisible();
    const heroTab = page.getByRole('tab', { name: 'Hero' });
    await heroTab.click();

    const accentInput = page.getByLabel('Headline (italic accent)');
    await expect(accentInput).toBeVisible();
    const original = await accentInput.inputValue();
    const updated = original.includes('Playwright') ? 'Big love.' : 'Playwright love.';

    await accentInput.fill(updated);
    await page.getByRole('button', { name: 'Save homepage' }).click();
    await expect(page.getByText('Homepage content saved')).toBeVisible({ timeout: 15000 });

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(updated);

    // restore
    await page.goto('/admin/home');
    await page.getByRole('tab', { name: 'Hero' }).click();
    await page.getByLabel('Headline (italic accent)').fill(original || 'Big love.');
    await page.getByRole('button', { name: 'Save homepage' }).click();
    await expect(page.getByText('Homepage content saved')).toBeVisible({ timeout: 15000 });
  });
});

test.describe('commerce flow', () => {
  test('customer can add to cart and place a pending order (Cashfree disabled)', async ({ page }) => {
    test.slow();
    await login(page, CUSTOMER, '/shop');
    await page.goto('/shop');
    const productLink = page.locator('a[href^="/product/"]').first();
    await expect(productLink).toBeVisible();
    await productLink.click();
    await expect(page.locator('h1')).toBeVisible();

    // select a variant if options exist
    const variantBtn = page.locator('.variant-opt:not(.out)').first();
    if (await variantBtn.isVisible().catch(() => false)) await variantBtn.click();
    const addToBag = page.getByRole('button', { name: /Add to bag|Adding/i }).first();
    await expect(addToBag).toBeEnabled();
    await addToBag.click();
    await expect(page.getByText(/Added to (your )?bag|Added/i).first()).toBeVisible({ timeout: 15000 });

    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: /Your bag|bag/i }).first()).toBeVisible();
    await expect(page.locator('.cart-item').first()).toBeVisible();

    await page.goto('/checkout');
    await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
    await page.getByLabel('Full name').fill('Test Parent');
    await page.getByLabel('Mobile number').fill('9876543210');
    await page.getByLabel('Email', { exact: true }).fill('customer@shishuvanstore.com');
    await page.getByLabel('Address line 1').fill('12 Test Street');
    await page.getByLabel('City').fill('Mumbai');
    await page.getByLabel('State').fill('MH');
    await page.getByLabel('PIN code').fill('400001');
    await page.getByRole('button', { name: /Place order/i }).click();

    await expect(page.getByText('Order placed')).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/KYC|not yet available|pending/i).first()).toBeVisible();
  });
});
