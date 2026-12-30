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
  await page.getByLabel('Password', { exact: true }).fill(creds.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(url => !url.pathname.includes('/login'), { timeout: 15000 });
}

test.describe('storefront routes and quality', () => {
  test('closing CTA uses a soft brand surface and readable button labels', async ({ page }) => {
    await page.goto('/');
    const panel = page.locator('.st-close-panel');
    await expect(panel).toBeAttached();
    await expect.poll(() => panel.evaluate(element => getComputedStyle(element).backgroundColor))
      .toBe('rgb(248, 245, 255)');
    const primary = panel.locator('.st-close-actions .btn-blush');
    const secondary = panel.locator('.st-close-actions .btn-outline');
    await expect.poll(() => primary.evaluate(element => getComputedStyle(element).color))
      .toBe('rgb(41, 35, 59)');
    await expect.poll(() => secondary.evaluate(element => getComputedStyle(element).color))
      .toBe('rgb(91, 33, 182)');
  });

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

  test('homepage category tiles recover when CMS slugs no longer match active categories', async ({ page }) => {
    await page.route('**/api/catalog/landing', route => route.fulfill({
      json: {
        success: true,
        home: {
          categories: {
            eyebrow: 'Browse',
            headingBefore: 'Shop ',
            headingAccent: 'categories',
            headingAfter: '',
            ctaLabel: 'View all',
            ctaLink: '/shop',
            items: [{
              name: 'Stale CMS category',
              slug: 'renamed-category-old-slug',
              desc: 'This category has been renamed.',
              img: '',
              tone: 'lilac',
              size: 'small',
            }],
          },
        },
        carousel: [],
        featuredProducts: [],
        testimonials: [],
        faqs: [],
      },
    }));
    await page.route('**/api/catalog/categories', route => route.fulfill({
      json: {
        success: true,
        categories: [
          { _id: 'category-a', name: 'Current category A', slug: 'current-category-a', description: 'First active category', image: '', sortOrder: 0 },
          { _id: 'category-b', name: 'Current category B', slug: 'current-category-b', description: 'Second active category', image: '', sortOrder: 1 },
        ],
      },
    }));

    await page.goto('/');
    const tiles = page.locator('.bento-grid .bento-tile');
    await expect(tiles).toHaveCount(2);
    await expect(tiles.first().locator('h3')).toHaveText('Current category A');
    await expect(tiles.first()).toHaveAttribute('href', '/shop?category=current-category-a');
    await tiles.first().click();
    await expect(page).toHaveURL(/\/shop\?category=current-category-a$/);
  });

  test('core routes respond and render', async ({ page }) => {
    const routes = ['/', '/shop', '/cart', '/checkout', '/login', '/register', '/account'];
    for (const route of routes) {
      const resp = await page.goto(route);
      expect(resp?.status(), `${route} status`).toBeLessThan(500);
      await expect(page.locator('body')).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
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

  test('admin product list shows its total alongside the synchronized shop total', async ({ page }) => {
    await page.route(/\/api\/admin\/products\?/, route => route.fulfill({
      json: { success: true, products: [], total: 93, page: 1, pages: 5 },
    }));
    await page.route('**/api/admin/categories', route => route.fulfill({
      json: { success: true, categories: [] },
    }));
    await page.route('**/api/catalog/products?limit=1', route => route.fulfill({
      json: { success: true, products: [], total: 73, page: 1, pages: 73 },
    }));

    await login(page, ADMIN, '/admin/products');
    await expect(page.getByRole('heading', { name: '93 products' })).toBeVisible();
    await expect(page.getByText('73 currently visible on /shop')).toBeVisible();
  });

  test('admin can permanently delete all selected products with confirmation', async ({ page }) => {
    let deleted = false;
    let bulkRequest: { ids: string[]; action: string } | null = null;
    const products = [
      { _id: '64b000000000000000000001', name: 'Bulk Delete One', category: { name: 'Babycare' }, ageGroups: [], variantSummary: { count: 1, totalStock: 2 }, isActive: true, isArchived: false },
      { _id: '64b000000000000000000002', name: 'Bulk Delete Two', category: { name: 'Babycare' }, ageGroups: [], variantSummary: { count: 1, totalStock: 3 }, isActive: true, isArchived: false },
    ];
    await page.route(/\/api\/admin\/products\?/, route => route.fulfill({
      json: { success: true, products: deleted ? [] : products, total: deleted ? 0 : products.length, page: 1, pages: 1 },
    }));
    await page.route('**/api/admin/categories', route => route.fulfill({
      json: { success: true, categories: [] },
    }));
    await page.route('**/api/catalog/products?limit=1', route => route.fulfill({
      json: { success: true, products: [], total: deleted ? 0 : products.length, page: 1, pages: 1 },
    }));
    await page.route('**/api/admin/products/bulk', async route => {
      bulkRequest = route.request().postDataJSON();
      deleted = true;
      await route.fulfill({
        json: { success: true, deleted: products.length, deletedProducts: products.map(({ _id, name }) => ({ id: _id, name })), failures: [], notAttempted: 0 },
      });
    });
    page.on('dialog', dialog => dialog.accept());

    await login(page, ADMIN, '/admin/products');
    await page.getByRole('checkbox', { name: 'Select all products on this page' }).check();
    await expect(page.getByText('2 selected')).toBeVisible();
    await page.getByRole('button', { name: 'Delete selected' }).click();
    await expect(page.getByText('Permanently deleted 2 product(s).')).toBeVisible();
    await expect(page.getByText('No products found')).toBeVisible();
    expect(bulkRequest).toEqual({ ids: products.map(product => product._id), action: 'delete' });
  });

  test('product gallery thumbnails, controls, keyboard and mobile swipe stay synchronized', async ({ page }) => {
    let galleryUrls: string[] = [];
    await page.route('**/api/catalog/products/abc-babycare-product', async route => {
      const response = await route.fetch();
      const payload = await response.json();
      const firstImage = payload.product.images?.[0] || payload.variants?.[0]?.images?.[0];
      if (!firstImage?.url) throw new Error('Gallery fixture needs an admin-uploaded product image');
      const imageUrl = (suffix: string | number) => `${firstImage.url}${firstImage.url.includes('?') ? '&' : '?'}gallery-image=${suffix}`;
      galleryUrls = Array.from({ length: 4 }, (_, index) => imageUrl(index + 1));
      payload.product.images = galleryUrls.map((url, index) => ({ ...firstImage, url, alt: `Product image ${index + 1}` }));
      payload.variants = payload.variants.map((variant: any) => ({
        ...variant,
        images: [{ ...firstImage, url: imageUrl('variant'), alt: 'Variant image' }],
      }));
      await route.fulfill({ response, json: payload });
    });
    await page.route(/gallery-image=/, route => route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><rect width="12" height="12" fill="#8b5cf6"/></svg>',
    }));
    await page.goto('/product/abc-babycare-product');
    const mainImage = page.locator('.gallery-main > img');
    const thumbnails = page.locator('.gallery-thumbs .thumb');
    await expect(mainImage).toBeVisible();
    await expect(mainImage).toHaveCSS('object-fit', 'contain');
    const desktopFrameRatio = await page.locator('.gallery-main').evaluate(element => {
      const { width, height } = element.getBoundingClientRect();
      return width / height;
    });
    expect(desktopFrameRatio).toBeCloseTo(1, 2);
    await expect(thumbnails).toHaveCount(5);
    await expect(mainImage).toHaveAttribute('src', galleryUrls[0]);
    await expect(thumbnails.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(thumbnails.nth(0)).toHaveCSS('border-top-color', 'rgb(139, 92, 246)');
    for (let index = 0; index < galleryUrls.length; index += 1) {
      await expect(thumbnails.nth(index).locator('img')).toHaveAttribute('src', galleryUrls[index]);
      await expect(thumbnails.nth(index).locator('img')).toHaveCSS('object-fit', 'contain');
    }

    await thumbnails.nth(2).click();
    await expect(mainImage).toHaveAttribute('src', galleryUrls[2]);
    await expect(thumbnails.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.gallery-counter')).toHaveText('3/5');
    await page.getByRole('button', { name: 'Previous product image' }).click();
    await expect(mainImage).toHaveAttribute('src', galleryUrls[1]);
    await expect(thumbnails.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Next product image' }).click();
    await expect(mainImage).toHaveAttribute('src', galleryUrls[2]);

    await page.locator('.gallery-main').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(mainImage).toHaveAttribute('src', galleryUrls[1]);
    await expect(page.locator('.gallery-counter')).toHaveText('2/5');

    await page.setViewportSize({ width: 390, height: 844 });
    const gallery = page.locator('.gallery-main');
    const mobileFrameRatio = await gallery.evaluate(element => {
      const { width, height } = element.getBoundingClientRect();
      return width / height;
    });
    expect(mobileFrameRatio).toBeCloseTo(1, 2);
    await thumbnails.nth(0).click();
    await expect(page.locator('.gallery-counter')).toHaveText('1/5');
    await gallery.dispatchEvent('pointerdown', {
      pointerId: 1, pointerType: 'touch', clientX: 260, clientY: 120, buttons: 1,
    });
    await gallery.dispatchEvent('pointerup', {
      pointerId: 1, pointerType: 'touch', clientX: 70, clientY: 122, buttons: 0,
    });
    await expect(page.locator('.gallery-counter')).toHaveText('2/5');
    await expect(mainImage).toHaveAttribute('src', galleryUrls[1]);
    await expect(thumbnails.nth(1)).toHaveAttribute('aria-pressed', 'true');
  });

  test('single, missing and invalid product images hide navigation without inserting a hardcoded image', async ({ page }) => {
    await page.goto('/product/gentle-baby-lotion');
    await expect(page.locator('.gallery-main > img')).toBeVisible();
    await expect(page.locator('.gallery-thumbs')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /product image/i })).toHaveCount(0);

    let imageScenario: 'missing' | 'invalid' = 'missing';
    await page.route('**/api/catalog/products/gentle-baby-lotion', async route => {
      const response = await route.fetch();
      const payload = await response.json();
      payload.product.images = imageScenario === 'missing'
        ? []
        : [{ url: 'https://invalid.invalid/missing-product-image.png', alt: 'Unavailable image' }];
      payload.variants = payload.variants.map((variant: any) => ({ ...variant, images: [] }));
      await route.fulfill({ response, json: payload });
    });
    await page.reload();
    await expect(page.locator('.gallery-unavailable')).toHaveText('No product images available');
    await expect(page.locator('.gallery-main > img')).toHaveCount(0);
    await expect(page.locator('.gallery-thumbs')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /product image/i })).toHaveCount(0);

    imageScenario = 'invalid';
    await page.route('https://invalid.invalid/**', route => route.abort());
    await page.reload();
    await expect(page.locator('.gallery-unavailable')).toHaveText('Image unavailable');
    await expect(page.locator('.gallery-main > img')).toHaveCount(0);
    await expect(page.locator('.gallery-thumbs')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /product image/i })).toHaveCount(0);
  });

  test('guest can follow the homepage shop CTA without signing in', async ({ page }) => {
    await page.goto('/');
    const shopLink = page.locator('.hero-actions a.btn-primary');
    await expect(shopLink).toHaveAttribute('href', '/shop');
    await shopLink.click();
    await expect(page).toHaveURL(/\/shop$/);
    await expect(page.getByText('Authentication required')).toHaveCount(0);
  });

  test('guest cart survives checkout sign-in and returns with delivery details', async ({ page }) => {
    await page.goto('/shop');
    const firstProduct = page.locator('a[href^="/product/"]').first();
    await expect(firstProduct).toBeVisible();
    await firstProduct.click();
    const productName = await page.locator('.pdp-info h1').innerText();
    await page.getByRole('button', { name: /Add to bag/ }).click();
    await expect(page.getByRole('status')).toContainText(/added to your bag/i);

    await page.goto('/cart');
    await expect(page.locator('.cart-item')).toHaveCount(1);
    await page.getByRole('link', { name: /Continue to checkout/ }).click();
    await page.getByLabel('Full name').fill('Test Shopper');
    await page.getByLabel('Email', { exact: true }).fill('shopper@example.test');
    await page.getByLabel('Mobile number').fill('9876543210');
    await page.getByLabel('Address line 1').fill('12 Test Street');
    await page.getByLabel('City').fill('Mumbai');
    await page.getByLabel('State').fill('Maharashtra');
    await page.getByLabel('PIN code').fill('400001');
    await page.getByRole('button', { name: /Sign in to continue/ }).click();

    await login(page, CUSTOMER, '/checkout');
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByLabel('Full name')).toHaveValue('Test Shopper');
    await expect(page.getByText(productName).first()).toBeVisible();
  });

  test('review summary links to reviews and rating stars support keyboard selection', async ({ page }) => {
    await page.goto('/shop');
    const firstProduct = page.locator('a[href^="/product/"]').first();
    await expect(firstProduct).toBeVisible();
    await firstProduct.click();
    const reviewLink = page.locator('.pdp-rating');
    await expect(reviewLink).toHaveAttribute('href', '#reviews');
    await reviewLink.click();
    await expect(page).toHaveURL(/#reviews$/);
    await expect(page.locator('#reviews')).toBeInViewport();

    const productUrl = page.url();
    await login(page, CUSTOMER, '/account');
    await page.goto(productUrl);
    const rating = page.getByRole('radiogroup', { name: 'Rating' });
    await expect(rating).toBeVisible();
    const threeStars = rating.getByRole('radio', { name: '3 out of 5 stars' });
    await threeStars.click();
    await expect(threeStars).toBeChecked();
    await expect(page.getByText('3/5', { exact: true })).toBeVisible();
    await threeStars.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(rating.getByRole('radio', { name: '2 out of 5 stars' })).toBeChecked();
    await expect(page.getByText('2/5', { exact: true })).toBeVisible();
  });

  test('desktop and mobile navigation expose the same active destination', async ({ page }) => {
    await page.goto('/shop');
    const mainNav = page.locator('.main-nav');
    const desktopLinks = await mainNav.locator('a, button')
      .evaluateAll(elements => elements.map(element => element.textContent?.trim()));
    expect(desktopLinks).toEqual(['Our Story', 'All Products', 'Shop by Category', 'Collections']);
    const navStyles = await mainNav.evaluate(nav => {
      const style = getComputedStyle(nav);
      const items = Array.from(nav.querySelectorAll('a, button')).map(element => {
        const itemStyle = getComputedStyle(element);
        return {
          borderColor: itemStyle.borderTopColor,
          borderRadius: itemStyle.borderRadius,
          minHeight: itemStyle.minHeight,
          padding: itemStyle.padding,
        };
      });
      return { gap: parseFloat(style.columnGap), items };
    });
    expect(navStyles.gap).toBeGreaterThanOrEqual(8);
    expect(navStyles.items.every(item => item.borderColor !== 'rgba(0, 0, 0, 0)')).toBe(true);
    expect(new Set(navStyles.items.map(({ borderColor: _borderColor, ...geometry }) => JSON.stringify(geometry))).size).toBe(1);
    const desktopShopLink = mainNav.locator('a[href="/shop"]');
    await expect(desktopShopLink).toHaveAttribute('aria-current', 'page');
    const categoryTrigger = mainNav.getByRole('button', { name: /Shop by Category/ });
    await categoryTrigger.click();
    await expect(categoryTrigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.mega')).toBeVisible();
    await categoryTrigger.click();
    await expect(categoryTrigger).toHaveAttribute('aria-expanded', 'false');
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(mainNav).toBeVisible();
    const navAndActions = await Promise.all([
      mainNav.boundingBox(),
      page.locator('.hactions').boundingBox(),
    ]);
    expect(navAndActions[0]!.x + navAndActions[0]!.width).toBeLessThan(navAndActions[1]!.x);
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.locator('.mmenu a[href="/shop"]').first()).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.mmenu a[href="/#campaign"]')).toHaveCount(0);
    await expect(page.locator('.main-nav a[href="/#campaign"]')).toContainText('Our Story');
  });

  test('age-stage shop widget is absent and mobile drawer links stay aligned across widths', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Shop by Age', { exact: true })).toHaveCount(0);
    await expect(page.locator('.age-strip, .mega-age-grid, .mmenu-chips')).toHaveCount(0);

    for (const width of [320, 360, 390, 430]) {
      await page.goto('/shop');
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole('button', { name: 'Open menu' }).click();
      const drawer = page.locator('.mmenu.open');
      await expect(drawer).toBeVisible();
      const links = drawer.locator('a.mmenu-link');
      await expect(drawer.locator('a[href="/#campaign"]')).toHaveCount(0);
      await expect(links.first()).toContainText('All Products');
      await expect(drawer.locator('a.mmenu-category').first()).toBeVisible();

      const geometry = await links.evaluateAll(elements => elements.map(element => {
        const rect = element.getBoundingClientRect();
        return {
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          pointerEvents: getComputedStyle(element).pointerEvents,
        };
      }));
      expect(geometry.length).toBeGreaterThan(1);
      expect(geometry.every(link => link.left === geometry[0].left
        && link.width === geometry[0].width
        && link.height >= 48
        && link.right <= width
        && link.pointerEvents !== 'none'), `Drawer link geometry at ${width}px: ${JSON.stringify(geometry)}`).toBe(true);
      await expectNoHorizontalOverflow(page);

      await drawer.locator('a[href="/shop"]').click();
      await expect(page.locator('.mmenu.open')).toHaveCount(0);
    }
  });

  test('shop, category, search, and homepage product cards stay two-column on mobile', async ({ page }) => {
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/shop', '/shop?category=baby-clothing', '/shop?q=cotton']) {
        await page.goto(route);
        const grid = page.locator('.product-grid').first();
        await expect(grid.locator('.pcard').first()).toBeVisible();
        const columns = await grid.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
        expect(columns, `${route} should have two columns at ${width}px`).toBe(2);
        const cardImageStyles = await grid.locator('.pcard').first().evaluate(card => {
          const media = card.querySelector('.pcard-media')!;
          const image = media.querySelector('img')!;
          const title = card.querySelector('.pcard-name')!;
          const mediaRect = media.getBoundingClientRect();
          const titleStyle = getComputedStyle(title);
          return {
            imageRatio: mediaRect.height / mediaRect.width,
            objectFit: getComputedStyle(image).objectFit,
            titleLines: titleStyle.getPropertyValue('-webkit-line-clamp'),
            titleDisplay: titleStyle.display,
            titleClass: title.className,
          };
        });
        expect(cardImageStyles.imageRatio, `${route} image ratio at ${width}px`).toBeCloseTo(1, 2);
        expect(cardImageStyles.objectFit).toBe('cover');
        expect(cardImageStyles.titleLines, JSON.stringify(cardImageStyles)).toBe('2');
        await expectNoHorizontalOverflow(page);
      }

      await page.goto('/');
      const homeGrid = page.locator('.home-product-grid');
      await expect(homeGrid.locator('.pcard').first()).toBeVisible();
      const homeColumns = await homeGrid.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
      expect(homeColumns, `homepage should have two columns at ${width}px`).toBe(2);
      await expectNoHorizontalOverflow(page);
    }
  });

  test('compact product cards preserve price, wishlist, cart and product navigation', async ({ page }) => {
    await page.goto('/shop?q=cotton');
    const card = page.locator('.pcard').first();
    await expect(card).toBeVisible();
    const name = await card.locator('.pcard-name').innerText();
    const productHref = await card.locator('.pcard-name').getAttribute('href');
    expect(productHref).toMatch(/^\/product\//);
    await expect(card.locator('.pcard-price')).toBeVisible();
    await expect(card.locator('.pcard-price s')).toBeVisible();

    await card.getByRole('button', { name: `Save ${name} to wishlist` }).click();
    await expect(card.getByRole('button', { name: `Remove ${name} from wishlist` })).toHaveAttribute('aria-pressed', 'true');
    await card.getByRole('button', { name: `Add ${name} to bag` }).click();
    await expect(card.locator('.pcard-stepper')).toBeVisible();

    await card.locator('.pcard-name').click();
    await page.waitForURL(url => `${url.pathname}${url.search}` === productHref);
  });

  test('login password visibility can be toggled', async ({ page }) => {
    await page.goto('/login');
    const password = page.locator('#login-pw');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(password).toHaveAttribute('type', 'password');
  });

  test('registration password visibility can be toggled', async ({ page }) => {
    await page.goto('/register');
    const password = page.locator('#reg-pw');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
  });

  test('footer social links use matching brand icons', async ({ page }) => {
    await page.goto('/');
    const whatsapp = page.locator('.footer-social a[aria-label="Chat with us on WhatsApp"]');
    await expect(whatsapp.locator('svg')).toHaveAttribute('data-icon', 'whatsapp');
    await expect(whatsapp.locator('svg')).toHaveAttribute('fill', 'currentColor');
    await expect(whatsapp.locator('svg')).toHaveAttribute('stroke', 'none');
    const whatsappHref = await whatsapp.getAttribute('href');
    expect(whatsappHref).toBeTruthy();
    const whatsappUrl = new URL(whatsappHref!);
    const whatsappNumber = whatsappUrl.hostname === 'wa.me'
      ? whatsappUrl.pathname.split('/')[1]
      : whatsappUrl.searchParams.get('phone');
    expect(whatsappNumber?.replace(/\D/g, '')).toBe('919187702983');
    await expect(page.locator('.footer-social a[aria-label="Email us at shishuvanstore@gmail.com"]'))
      .toHaveAttribute('href', 'mailto:shishuvanstore@gmail.com');
    await expect(page.locator('.footer-social a[aria-label="Email us at shishuvanstore@gmail.com"] svg'))
      .toHaveAttribute('data-icon', 'mail');
    await expect(page.locator('.footer-social a[aria-label="My account"] svg'))
      .toHaveAttribute('data-icon', 'user');
    const footerIconStyles = await page.locator('.footer-social a').evaluateAll(elements => elements.map(element => {
      const linkStyle = getComputedStyle(element);
      const icon = element.querySelector('svg')!;
      return {
        linkSize: [linkStyle.width, linkStyle.height],
        display: linkStyle.display,
        placeItems: linkStyle.placeItems,
        iconSize: [icon.getAttribute('width'), icon.getAttribute('height')],
        strokeWidth: icon.getAttribute('stroke-width'),
      };
    }));
    expect(new Set(footerIconStyles.map(style => JSON.stringify(style))).size, JSON.stringify(footerIconStyles)).toBe(1);
    const instagram = page.locator('.footer-social a[aria-label="Instagram"] svg');
    if (await instagram.count()) await expect(instagram).toHaveAttribute('data-icon', 'instagram');
    const facebook = page.locator('.footer-social a[aria-label="Facebook"] svg');
    if (await facebook.count()) {
      await expect(facebook).toHaveAttribute('data-icon', 'facebook');
      await expect(facebook).toHaveAttribute('fill', 'currentColor');
      await expect(facebook).toHaveAttribute('stroke', 'none');
    }
  });

  test('profile dropdown keeps core actions and omits secondary links on desktop and mobile', async ({ page }) => {
    await login(page, CUSTOMER, '/shop');
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.locator('.account-btn').click();
      const menu = page.locator('.account-menu');
      await expect(menu).toBeVisible();
      await expect(menu.getByText('Saved items', { exact: true })).toHaveCount(0);
      await expect(menu.getByText('Notifications', { exact: true })).toHaveCount(0);
      const actions = menu.locator('.account-menu-action');
      await expect(actions).toHaveCount(3);
      await expect(actions.filter({ hasText: 'My account & orders' })).toHaveAttribute('href', '/account');
      await expect(actions.filter({ hasText: 'My bag' })).toHaveAttribute('href', '/cart');
      await expect(actions.filter({ hasText: 'Log out' })).toBeVisible();
      const styles = await actions.evaluateAll(elements => elements.map(element => {
        const style = getComputedStyle(element);
        return [style.display, style.alignItems, style.minHeight, style.padding, style.gap];
      }));
      expect(new Set(styles.map(style => JSON.stringify(style))).size, JSON.stringify(styles)).toBe(1);
      await page.locator('.account-btn').click();
    }
  });

  test('customer account menu shows account and orders as a shared action', async ({ page }) => {
    await login(page, CUSTOMER, '/shop');
    await page.locator('.account-btn').click();
    const menu = page.locator('.account-menu');
    await expect(menu.locator('.account-menu-action')).toHaveCount(3);
    await expect(menu.locator('.account-menu-action').filter({ hasText: 'My account & orders' })).toBeVisible();
    await expect(menu.getByText('Saved items', { exact: true })).toHaveCount(0);
    await expect(menu.getByText('Notifications', { exact: true })).toHaveCount(0);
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

  test('brand story pins all three states cleanly on desktop and mobile', async ({ browser }) => {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.goto('/');
      const story = page.locator('#campaign.st-story');
      const sticky = story.locator('.st-story-sticky');
      const tabs = story.locator('.st-story-progress-steps [role="tab"]');
      await expect(tabs).toHaveCount(3);
      const scrollRange = await story.evaluate(element => element.clientHeight - window.innerHeight);
      expect(scrollRange).toBeGreaterThanOrEqual(viewport.height * 3 - 2);

      let initialStage: { width: number; height: number } | undefined;
      for (let index = 0; index < 3; index += 1) {
        await tabs.nth(index).click();
        await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true');
        await expect.poll(async () => page.evaluate((activeIndex) => {
          const shots = Array.from(document.querySelectorAll('.st-story-shot'));
          return Number(getComputedStyle(shots[activeIndex]).opacity);
        }, index)).toBeGreaterThan(0.95);
        await expect.poll(() => page.evaluate(() => {
          const sticky = document.querySelector('.st-story-sticky')!.getBoundingClientRect();
          const headerHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h'));
          return Math.abs(sticky.top - headerHeight);
        })).toBeLessThanOrEqual(2);

        const geometry = await page.evaluate((activeIndex) => {
          const stickyRect = document.querySelector('.st-story-sticky')!.getBoundingClientRect();
          const stageRect = document.querySelector('.st-story-stage')!.getBoundingClientRect();
          const headerHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h'));
          const shots = Array.from(document.querySelectorAll('.st-story-shot')).map(shot => Number(getComputedStyle(shot).opacity));
          return {
            stickyTop: stickyRect.top,
            headerHeight,
            stage: { top: stageRect.top, bottom: stageRect.bottom, width: stageRect.width, height: stageRect.height },
            shots,
            copyVisible: getComputedStyle(document.querySelectorAll('.st-story-copy')[activeIndex]).visibility === 'visible',
          };
        }, index);
        expect(Math.abs(geometry.stickyTop - geometry.headerHeight)).toBeLessThanOrEqual(2);
        expect(geometry.stage.top).toBeGreaterThanOrEqual(geometry.headerHeight);
        expect(geometry.stage.bottom).toBeLessThanOrEqual(viewport.height);
        expect(geometry.shots[index]).toBeGreaterThan(0.95);
        expect(geometry.shots.filter((_, shotIndex) => shotIndex !== index).every(opacity => opacity < 0.1)).toBe(true);
        expect(geometry.copyVisible).toBe(true);
        if (!initialStage) initialStage = geometry.stage;
        else {
          expect(Math.abs(geometry.stage.width - initialStage.width)).toBeLessThanOrEqual(1);
          expect(Math.abs(geometry.stage.height - initialStage.height)).toBeLessThanOrEqual(1);
        }
      }

      const release = await page.evaluate(() => {
        const section = document.querySelector('#campaign.st-story')!;
        window.scrollTo({
          top: section.getBoundingClientRect().top + window.scrollY + section.clientHeight + 20,
          behavior: 'instant',
        });
        return document.querySelector('.st-story-sticky')!.getBoundingClientRect().bottom;
      });
      expect(release).toBeLessThan(0);
      await context.close();
    }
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
    let createdProductId = '';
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
      await page.locator('#ap-v0-sku').fill(`E2E-IMG-${Date.now()}-A`);
      await page.locator('#ap-v0-age').fill('1-2 years');
      await page.locator('#ap-v0-min').fill('12');
      await page.locator('#ap-v0-max').fill('24');
      await page.locator('#ap-v0-price').fill('1200');
      await page.getByRole('button', { name: 'Add attribute' }).nth(0).click();
      await page.getByLabel('Attribute 1 name').nth(0).fill('Color');
      await page.getByLabel('Attribute 1 value').nth(0).fill('Lavender');
      await page.getByRole('button', { name: 'Add variant', exact: true }).click();
      await page.locator('#ap-v1-sku').fill(`E2E-IMG-${Date.now()}-B`);
      await page.locator('#ap-v1-age').fill('2-3 years');
      await page.locator('#ap-v1-min').fill('24');
      await page.locator('#ap-v1-max').fill('36');
      await page.locator('#ap-v1-price').fill('1400');
      await page.locator('#ap-v1-stock').fill('4');
      await page.getByRole('button', { name: 'Add attribute' }).nth(1).click();
      await page.getByLabel('Attribute 1 name').nth(1).fill('Size');
      await page.getByLabel('Attribute 1 value').nth(1).fill('3Y');
      const ageLabel = page.getByLabel('Custom age group label');
      await ageLabel.fill('Preemie');
      await page.getByRole('button', { name: 'Add age group' }).click();
      await ageLabel.fill('preemie');
      await page.getByRole('button', { name: 'Add age group' }).click();
      await expect(page.locator('.age-error')).toContainText('already selected');
      await ageLabel.fill('Toddler 2+');
      await page.getByRole('button', { name: 'Add age group' }).click();
      const createResponsePromise = page.waitForResponse(response => (
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/admin/products'
      ));
      await page.getByRole('button', { name: 'Create product' }).click();
      const createResponse = await createResponsePromise;
      const createPayload = await createResponse.json();
      expect(createResponse.status(), JSON.stringify(createPayload)).toBe(201);
      createdProductId = createPayload.product._id;
      expect(createPayload.product.images).toHaveLength(2);
      expect(createPayload.product.ageGroups).toEqual(['Preemie', 'Toddler 2+']);
      expect(createPayload.product.images[0].url).toBe(uploadPayload.files[1].url);
      expect(createPayload.product.images[0].isPrimary).toBe(true);
      expect(createPayload.variants).toHaveLength(2);
      expect(createPayload.variants[0].attributes[0]).toMatchObject({ key: 'Color', value: 'Lavender' });
      expect(createPayload.variants[1].attributes[0]).toMatchObject({ key: 'Size', value: '3Y' });
      await expect(page.getByText('Product and variants created.')).toBeVisible();

      await page.goto('/admin/products');
      const quickUploadResponsePromise = page.waitForResponse(response => (
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/admin/uploads/images'
      ));
      const quickUpdatePromise = page.waitForResponse(response => (
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === `/api/admin/products/${createdProductId}`
      ));
      await page.getByLabel('Quick upload images for E2E Product With Uploaded Image').setInputFiles({
        name: 'quick-upload-local.png',
        mimeType: 'image/png',
        buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64'),
      });
      const quickUploadResponse = await quickUploadResponsePromise;
      expect(quickUploadResponse.status()).toBe(201);
      const quickUploadPayload = await quickUploadResponse.json();
      uploadedFilenames.push(...quickUploadPayload.files.map((file: any) => file.filename));
      expect(quickUploadPayload.files[0].url).toMatch(/^\/uploads\/[^/]+$/);
      const quickUpdate = await quickUpdatePromise;
      const quickUpdatePayload = await quickUpdate.json();
      expect(quickUpdate.status(), JSON.stringify(quickUpdatePayload)).toBe(200);
      expect(quickUpdatePayload.product.images).toHaveLength(3);
      expect(quickUpdatePayload.product.images[0].url).toBe(uploadPayload.files[1].url);
      expect(quickUpdatePayload.product.images[2].url).toBe(quickUploadPayload.files[0].url);
      await expect(page.locator('.admin-table tr').filter({ hasText: 'E2E Product With Uploaded Image' }).locator('img'))
        .toHaveAttribute('src', uploadPayload.files[1].url);

      await page.goto(`/admin/products/${createPayload.product._id}`);
      await expect(page.locator('.product-image-grid img')).toHaveCount(3);
      await expect(page.getByRole('button', { name: 'Remove age group Preemie' })).toBeVisible();
      await expect(page.getByText('2 variants')).toBeVisible();
      await page.getByLabel('Attribute 1 value').nth(0).fill('Mauve');
      const variantUpdatePromise = page.waitForResponse(response => (
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname.startsWith('/api/admin/variants/')
      ));
      await page.getByRole('button', { name: 'Save', exact: true }).first().click();
      const variantUpdate = await variantUpdatePromise;
      expect(variantUpdate.status()).toBe(200);
      await expect(page.getByLabel('Attribute 1 value').nth(0)).toHaveValue('Mauve');
      await page.getByRole('button', { name: 'Remove age group Preemie' }).click();
      await page.getByLabel('Custom age group label').fill('Special care');
      await page.getByRole('button', { name: 'Add age group' }).click();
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
      expect(updatePayload.product.ageGroups).toEqual(['Toddler 2+', 'Special care']);
    } finally {
      if (createdProductId) {
        await page.evaluate(async productId => {
          await fetch(`/api/admin/products/${productId}`, { method: 'DELETE', credentials: 'include' });
        }, createdProductId);
      }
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
  test('hero inset card follows the configured inset link', async ({ page }) => {
    await page.goto('/');
    const insetCard = page.locator('.hero-float-card');
    await expect(insetCard).toBeVisible();
    await expect(insetCard).toHaveAttribute('href', '/shop');
  });

  test('admin logo changes are saved in CMS and applied to the header and footer', async ({ page }) => {
    await login(page, ADMIN, '/admin/cms');
    await page.goto('/admin/cms');
    await page.getByRole('tab', { name: 'Logo Management' }).click();
    const logoField = page.getByLabel('Logo image');
    const originalLogo = await logoField.inputValue();
    const testLogo = '/images/ref/col-newborn.webp';
    await logoField.fill(testLogo);
    const saveResponsePromise = page.waitForResponse(response => response.url().endsWith('/api/admin/home-content') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Save logo' }).click();
    const saveResponse = await saveResponsePromise;
    expect(saveResponse.status(), JSON.stringify(await saveResponse.json())).toBe(200);
    await expect(page.getByText('Logo uploaded and saved.')).toBeVisible();
    await expect(page.locator('.admin-logo img')).toHaveAttribute('src', testLogo);
    await page.goto('/');
    await expect(page.locator('header .logo img')).toHaveAttribute('src', testLogo);
    await expect(page.locator('footer .logo img')).toHaveAttribute('src', testLogo);

    await page.goto('/admin/cms');
    await page.getByRole('tab', { name: 'Logo Management' }).click();
    await page.getByLabel('Logo image').fill(originalLogo);
    await page.getByRole('button', { name: 'Save logo' }).click();
    if (!originalLogo) {
      await page.goto('/');
      await expect(page.locator('header .logo img')).toHaveCount(0);
    }
  });

  test('category image preview and saved image appear in the storefront category menu', async ({ page }) => {
    await login(page, ADMIN, '/admin/categories');
    await page.goto('/admin/categories');
    const categoryRow = page.locator('.form-grid.cols-3').first();
    await expect(categoryRow).toBeVisible();
    const name = await categoryRow.locator('input').nth(0).inputValue();
    const imageField = categoryRow.locator('input[placeholder="Image URL"]');
    const originalImage = await imageField.inputValue();
    const testImage = '/images/ref/col-newborn.webp';
    await imageField.fill(testImage);
    await expect(categoryRow.locator('img[alt="Category image"]')).toHaveAttribute('src', testImage);
    await categoryRow.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saved.')).toBeVisible();

    await page.goto('/shop');
    await page.getByRole('button', { name: /Shop by Category/ }).click();
    const categoryLink = page.locator('.mega-links a').filter({ hasText: name });
    await expect(categoryLink.locator('img')).toHaveAttribute('src', testImage);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.locator('.mmenu-category img').first()).toHaveAttribute('src', testImage);

    await page.goto('/admin/categories');
    const restoreRow = page.locator('.form-grid.cols-3').filter({ has: page.locator(`input[value="${name}"]`) }).first();
    await restoreRow.locator('input[placeholder="Image URL"]').fill(originalImage);
    await restoreRow.getByRole('button', { name: 'Save' }).click();
  });

  test('admin can edit hero content and homepage reflects it', async ({ page }) => {
    test.slow();
    await login(page, ADMIN, '/admin/cms');
    await page.goto('/admin/cms');
    await page.getByRole('tab', { name: 'Homepage Sections' }).click();
    await expect(page.getByRole('heading', { name: 'Hero' })).toBeVisible();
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
    await page.goto('/admin/cms');
    await page.getByRole('tab', { name: 'Homepage Sections' }).click();
    await page.getByRole('tab', { name: 'Hero' }).click();
    await page.getByLabel('Headline (italic accent)').fill(original || 'Big love.');
    await page.getByRole('button', { name: 'Save homepage' }).click();
    await expect(page.getByText('Homepage content saved')).toBeVisible({ timeout: 15000 });
  });
});

test.describe('commerce flow', () => {
  test('customer can add to cart, pay securely and confirm the order', async ({ page }) => {
    test.slow();
    await login(page, CUSTOMER, '/shop');
    // Start from an empty bag even if an earlier test left a merged cart item.
    await page.request.delete('/api/cart');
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
    await expect(page.getByText(/Cashfree/i)).toHaveCount(0);
    await page.getByRole('button', { name: /Pay ₹/i }).click();

    await expect(page.getByRole('dialog', { name: 'Complete your payment' })).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: /Complete payment/i }).click();

    await expect(page.getByText('Payment confirmed').first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Your order is confirmed.')).toBeVisible();
    await expect(page.getByText('Payment received.')).toBeVisible();

    // Review an item directly from the order opened in order history.
    await page.goto('/account');
    await page.getByRole('link', { name: /View \/ review order/ }).first().click();
    await page.getByRole('button', { name: /Rate & review/ }).first().click();
    await page.getByRole('radio', { name: '4 out of 5 stars' }).click();
    await page.getByLabel('Your review').fill('Lovely quality and soft fabric.');
    await page.getByRole('button', { name: /Submit review/ }).click();
    await expect(page.getByText('Reviewed').first()).toBeVisible();
  });
});
