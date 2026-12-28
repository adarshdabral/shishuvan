import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { razorpayWebhook } from '../controllers/orderController.js';

const router = Router();
// Raw body is preserved by express.json({ verify }) in server.js for HMAC verification.
router.post('/razorpay', asyncHandler(razorpayWebhook));
export default router;
