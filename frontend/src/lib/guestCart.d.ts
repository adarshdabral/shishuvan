declare module '@/lib/guestCart.mjs' {
  export type GuestCartItem = {
    productId: string;
    variantId: string;
    quantity: number;
    product: { name: string; slug: string; image: string };
    variant: {
      sku: string;
      ageGroupLabel: string;
      attributes?: { key: string; value: string }[];
      stock: number;
      price: number;
      discountedPrice?: number | null;
    };
  };

  export const GUEST_CART_STORAGE_KEY: string;
  export const GUEST_CART_EVENT: string;
  export function mergeGuestCartItems(currentItems: GuestCartItem[], incomingItems: GuestCartItem[]): GuestCartItem[];
  export function readGuestCart(): GuestCartItem[];
  export function writeGuestCart(items: GuestCartItem[]): void;
  export function addGuestCartItem(item: GuestCartItem): GuestCartItem[];
  export function readGuestExtras(): { giftWrap: boolean; customMessage: string };
  export function writeGuestExtras(extras: { giftWrap?: boolean; customMessage?: string }): void;
  export function notifyCartChange(): void;
  export function clearGuestCart(): void;
  export function mergeGuestCartIntoAccount(
    api: (path: string, options?: { method?: string; json?: unknown }) => Promise<{ cart: unknown }>
  ): Promise<unknown | null>;
  export function subscribeToGuestCart(callback: () => void): () => void;
}
