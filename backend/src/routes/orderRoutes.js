import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  checkout, getMyOrders, getMyOrderById, verifyPayment, failPayment, retryPayment, cancelMyOrder, requestOrderReturn,
} from '../controllers/orderController.js';

const router = Router();
router.use(requireAuth);
router.post('/checkout', requireRole('customer'), asyncHandler(checkout));
router.post('/verify-payment', requireRole('customer'), asyncHandler(verifyPayment));
router.post('/fail-payment', requireRole('customer'), asyncHandler(failPayment));
router.post('/retry-payment', requireRole('customer'), asyncHandler(retryPayment));
router.get('/my', requireRole('customer'), asyncHandler(getMyOrders));
router.get('/my/:id', requireRole('customer'), asyncHandler(getMyOrderById));
router.post('/my/:id/cancel', requireRole('customer'), asyncHandler(cancelMyOrder));
router.post('/my/:id/return-request', requireRole('customer'), asyncHandler(requestOrderReturn));
export default router;
