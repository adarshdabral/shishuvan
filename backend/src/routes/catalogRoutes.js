import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { listProducts, getProductBySlug, listCategories, getLandingContent, getFilterMeta, getPublicSettings } from '../controllers/catalogController.js';
import { quoteCart } from '../controllers/cartController.js';
import { subscribeNewsletter } from '../controllers/newsletterController.js';

const router = Router();
router.get('/landing', asyncHandler(getLandingContent));
router.get('/categories', asyncHandler(listCategories));
router.get('/filters/meta', asyncHandler(getFilterMeta));
router.get('/settings', asyncHandler(getPublicSettings));
router.post('/cart-quote', asyncHandler(quoteCart));
router.post('/newsletter/subscribe', asyncHandler(subscribeNewsletter));
router.get('/products', asyncHandler(listProducts));
router.get('/products/:slug', asyncHandler(getProductBySlug));
export default router;
