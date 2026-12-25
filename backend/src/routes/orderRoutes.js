import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { checkout, getMyOrders, getMyOrderById } from '../controllers/orderController.js';

const router = Router();
router.use(requireAuth);
router.post('/checkout', requireRole('customer'), asyncHandler(checkout));
router.get('/my', requireRole('customer'), asyncHandler(getMyOrders));
router.get('/my/:id', requireRole('customer'), asyncHandler(getMyOrderById));
export default router;
