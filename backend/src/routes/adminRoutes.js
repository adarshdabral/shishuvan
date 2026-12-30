import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import os from 'os';
import { randomBytes } from 'crypto';
import { Category } from '../models/Category.js';
import { AGE_GROUPS, AGE_GROUP_LABELS, ALL_AGES_LABEL } from '../lib/ageGroups.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { dashboard } from '../controllers/adminController.js';
import {
  listCategories, createCategory, updateCategory, deleteCategory, reorderCategories,
  listProducts, getProduct, createProduct, updateProduct, deleteProduct,
  archiveProduct, restoreProduct, bulkUpdateProducts, rederiveAgeGroups,
  createVariant, updateVariant, deleteVariant, listInventory, adjustInventory, listInventoryMovements,
  listReviews, moderateReview, removeReview
} from '../controllers/adminProductController.js';
import {
  downloadCsvTemplate, importProductsCsv, exportInventoryCsv, importInventoryCsv
} from '../controllers/adminCsvController.js';
import { uploadImage, uploadImages } from '../controllers/uploadController.js';
import { getMediaHealth } from '../controllers/adminMediaController.js';
import { listNewsletterSubscribers } from '../controllers/newsletterController.js';
import { listUsers, createUser, updateUser, resetUserPassword } from '../controllers/adminUsersController.js';
import { env } from '../config/env.js';
import { ensureMediaDir } from '../services/mediaStorage.js';
import {
  listOrders, getOrder, updateOrderStatus, updatePaymentStatus, getAllowedTransitions, createOrderRefund,
  listCustomers, getCustomer,
  listCoupons, createCoupon, updateCoupon, deleteCoupon, couponStats,
  listDiscounts, createDiscount, updateDiscount, deleteDiscount,
  listCms, createCms, updateCms, deleteCms,
  getAdminHomeContent, updateAdminHomeContent, restoreAdminHomeContent,
  getSettings, updateSettings,
  listNotifications, markNotificationRead, markAllNotificationsRead
} from '../controllers/adminOpsController.js';

const router = Router();

// In R2 mode multer only needs a temporary staging directory; the file is
// streamed to R2 and removed immediately, keeping production independent of
// local disk. Local mode stages directly in the persistent uploads directory.
const uploadTempDir = env.mediaStorage === 'r2' ? path.join(os.tmpdir(), 'shishuvan-upload-tmp') : env.uploadsDir;
await ensureMediaDir(uploadTempDir);

// Derive the extension from the validated MIME type, never from user input.
// Otherwise an attacker could upload e.g. HTML disguised as an image and have
// it served from the public /uploads path.
const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
};
const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadTempDir),
  filename: (_req, file, cb) => {
    const ext = EXT_BY_MIME[file.mimetype];
    const name = `${Date.now()}-${randomBytes(8).toString('hex')}${ext}`;
    cb(null, name);
  }
});
const imageUpload = multer({
  storage: diskStorage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(file.mimetype);
    cb(ok ? null : new Error('Only image files are allowed'), ok);
  }
});

// CSV imports are parsed in-memory (the controller reads req.file.buffer).
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype === 'text/csv' ||
      file.mimetype === 'application/csv' ||
      /\.csv$/i.test(file.originalname);
    cb(ok ? null : new Error('Only CSV files are allowed'), ok);
  }
});

router.use(requireAuth, requireRole('admin'));

router.get('/dashboard', asyncHandler(dashboard));

// Categories
router.get('/categories', asyncHandler(listCategories));
router.get('/age-groups', (_req, res) => res.json({
  success: true,
  ageGroups: AGE_GROUPS,
  allAgesLabel: ALL_AGES_LABEL,
  selectableAgeGroups: AGE_GROUP_LABELS,
}));
router.post('/categories/reorder', asyncHandler(reorderCategories));
router.post('/categories', asyncHandler(createCategory));
router.put('/categories/:id', asyncHandler(updateCategory));
router.delete('/categories/:id', asyncHandler(deleteCategory));

// Products & variants
router.get('/products', asyncHandler(listProducts));
router.get('/products/:id', asyncHandler(getProduct));
router.post('/products', asyncHandler(createProduct));
router.put('/products/:id', asyncHandler(updateProduct));
router.delete('/products/:id', asyncHandler(deleteProduct));
router.post('/products/bulk', asyncHandler(bulkUpdateProducts));
router.post('/products/derive-age-groups', asyncHandler(rederiveAgeGroups));
router.post('/products/:id/archive', asyncHandler(archiveProduct));
router.post('/products/:id/restore', asyncHandler(restoreProduct));
router.post('/products/:productId/variants', asyncHandler(createVariant));
router.put('/variants/:variantId', asyncHandler(updateVariant));
router.delete('/variants/:variantId', asyncHandler(deleteVariant));

// Product reviews moderation
router.get('/reviews', asyncHandler(listReviews));
router.put('/reviews/:id/moderate', asyncHandler(moderateReview));
router.delete('/reviews/:id', asyncHandler(removeReview));

// Inventory
router.get('/inventory', asyncHandler(listInventory));
router.post('/inventory/adjust', asyncHandler(adjustInventory));
router.get('/inventory/movements', asyncHandler(listInventoryMovements));
router.get('/inventory/export.csv', asyncHandler(exportInventoryCsv));
router.post('/inventory/import', csvUpload.single('file'), asyncHandler(importInventoryCsv));

// CSV
router.get('/csv/template', asyncHandler(downloadCsvTemplate));
router.post('/csv/import', csvUpload.single('file'), asyncHandler(importProductsCsv));

// Media uploads
router.post('/uploads/image', imageUpload.single('file'), asyncHandler(uploadImage));
router.post('/uploads/images', imageUpload.array('files', 10), asyncHandler(uploadImages));
router.get('/media/health', asyncHandler(getMediaHealth));

// Orders
router.get('/orders', asyncHandler(listOrders));
router.get('/orders/:id', asyncHandler(getOrder));
router.patch('/orders/:id/status', asyncHandler(updateOrderStatus));
router.patch('/orders/:id/payment', asyncHandler(updatePaymentStatus));
router.get('/orders/:id/transitions', asyncHandler(getAllowedTransitions));
router.post('/orders/:id/refunds', asyncHandler(createOrderRefund));

// Customers
router.get('/customers', asyncHandler(listCustomers));
router.get('/customers/:id', asyncHandler(getCustomer));

// Coupons
router.get('/coupons', asyncHandler(listCoupons));
router.post('/coupons', asyncHandler(createCoupon));
router.put('/coupons/:id', asyncHandler(updateCoupon));
router.delete('/coupons/:id', asyncHandler(deleteCoupon));
router.get('/coupons/:id/stats', asyncHandler(couponStats));

// Discounts
router.get('/discounts', asyncHandler(listDiscounts));
router.post('/discounts', asyncHandler(createDiscount));
router.put('/discounts/:id', asyncHandler(updateDiscount));
router.delete('/discounts/:id', asyncHandler(deleteDiscount));

// Homepage content (singleton)
router.get('/home-content', asyncHandler(getAdminHomeContent));
router.put('/home-content', asyncHandler(updateAdminHomeContent));
router.post('/home-content/reset', asyncHandler(restoreAdminHomeContent));

// CMS
router.get('/cms/:type', asyncHandler(listCms));
router.post('/cms/:type', asyncHandler(createCms));
router.put('/cms/:type/:id', asyncHandler(updateCms));
router.delete('/cms/:type/:id', asyncHandler(deleteCms));

// Store settings (gift wrap / custom message pricing)
router.get('/settings', asyncHandler(getSettings));
router.put('/settings', asyncHandler(updateSettings));

// Staff & customer accounts, newsletter, media health
router.get('/users', asyncHandler(listUsers));
router.post('/users', asyncHandler(createUser));
router.put('/users/:id', asyncHandler(updateUser));
router.post('/users/:id/reset-password', asyncHandler(resetUserPassword));
router.get('/newsletter', asyncHandler(listNewsletterSubscribers));

// Notifications
router.get('/notifications', asyncHandler(listNotifications));
router.patch('/notifications/:id/read', asyncHandler(markNotificationRead));
router.patch('/notifications/read-all', asyncHandler(markAllNotificationsRead));

export default router;
