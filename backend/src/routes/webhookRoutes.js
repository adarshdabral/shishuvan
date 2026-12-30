import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { cashfreeWebhook } from '../controllers/orderController.js';

const router = Router();
// Raw body is preserved by express.json({ verify }) in server.js for HMAC verification.
router.post('/cashfree', asyncHandler(cashfreeWebhook));
export default router;
