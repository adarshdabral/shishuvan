import assert from 'node:assert/strict';
import { test } from 'node:test';

const guestCart = await import('../src/lib/guestCart.mjs').catch(() => ({}));

test('guest cart combines the same variant without creating duplicate rows', () => {
  assert.equal(typeof guestCart.mergeGuestCartItems, 'function');
  const first = {
    productId: 'product-1',
    variantId: 'variant-1',
    quantity: 2,
    product: { name: 'Romper', slug: 'romper' },
    variant: { sku: 'ROM-1', stock: 8, price: 500 },
  };
  const merged = guestCart.mergeGuestCartItems([first], [
    { ...first, quantity: 3 },
    {
      productId: 'product-2',
      variantId: 'variant-2',
      quantity: 1,
      product: { name: 'Blanket', slug: 'blanket' },
      variant: { sku: 'BLN-1', stock: 4, price: 900 },
    },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].quantity, 5);
  assert.equal(merged[1].quantity, 1);
});

test('guest cart rejects quantity that exceeds a variant stock or cart limit', () => {
  const item = {
    productId: 'product-1',
    variantId: 'variant-1',
    quantity: 2,
    product: { name: 'Romper', slug: 'romper' },
    variant: { sku: 'ROM-1', stock: 4, price: 500 },
  };
  assert.throws(() => guestCart.mergeGuestCartItems([item], [{ ...item, quantity: 3 }]), /available in stock/);
  assert.throws(() => guestCart.mergeGuestCartItems([], [{ ...item, quantity: 21 }]), /20/);
});
