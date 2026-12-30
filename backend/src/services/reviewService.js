import { Product } from '../models/Product.js';
import { Review } from '../models/Review.js';

// Product ratings are derived from approved product-specific reviews only.
export async function recomputeProductRating(productId) {
  const agg = await Review.aggregate([
    { $match: { product: productId, isApproved: true } },
    { $group: { _id: '$product', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  await Product.findByIdAndUpdate(productId, {
    averageRating: agg[0] ? Math.round(agg[0].avg * 10) / 10 : 0,
    reviewCount: agg[0] ? agg[0].count : 0,
  });
}
