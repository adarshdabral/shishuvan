import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getCart, addToCart, mergeGuestCart, updateCartItem, removeCartItem, clearCart, applyCoupon, removeCoupon, updateExtras } from '../controllers/cartController.js';

const router = Router();
router.use(requireAuth, requireRole('customer', 'admin')); // admin can also test cart if needed; storefront enforces customer
router.get('/', asyncHandler(getCart));
router.post('/items', asyncHandler(addToCart));
router.post('/merge', asyncHandler(mergeGuestCart));
router.patch('/items/:itemId', asyncHandler(updateCartItem));
router.delete('/items/:itemId', asyncHandler(removeCartItem));
router.delete('/', asyncHandler(clearCart));
router.put('/extras', asyncHandler(updateExtras));
router.post('/coupon', asyncHandler(applyCoupon));
router.delete('/coupon', asyncHandler(removeCoupon));
export default router;
