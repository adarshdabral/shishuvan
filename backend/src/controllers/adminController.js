import { User } from '../models/User.js';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { Order } from '../models/Order.js';
import { roundMoney } from '../utils/pricing.js';

function dateRange(query) {
  const { period, from, to } = query;
  const now = new Date();
  let start = null; let end = null;
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
  const endOfDay = (d) => { const x = new Date(d); x.setHours(23,59,59,999); return x; };
  if (period === 'today') { start = startOfDay(now); end = endOfDay(now); }
  else if (period === 'yesterday') { const y = new Date(now); y.setDate(y.getDate()-1); start = startOfDay(y); end = endOfDay(y); }
  else if (period === 'last7') { start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate()-6)); end = endOfDay(now); }
  else if (period === 'last30') { start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate()-29)); end = endOfDay(now); }
  else if (period === 'month') { start = new Date(now.getFullYear(), now.getMonth(), 1); end = endOfDay(now); }
  else if (period === 'week') { const day = now.getDay(); const diff = (day === 0 ? 6 : day - 1); start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate()-diff)); end = endOfDay(now); }
  else if (from || to) { start = from ? startOfDay(new Date(from)) : null; end = to ? endOfDay(new Date(to)) : null; }
  return { start, end };
}

export async function dashboard(req, res) {
  const { start, end } = dateRange(req.query);
  const match = {};
  if (start || end) { match.createdAt = {}; if (start) match.createdAt.$gte = start; if (end) match.createdAt.$lte = end; }
  // Realised revenue = paid orders (not pending/failed). Also exclude cancelled for revenue.
  const allOrders = await Order.find(match);
  const paidOrders = allOrders.filter(o => o.paymentStatus === 'paid' && o.fulfillmentStatus !== 'cancelled');
  const totalRevenue = roundMoney(paidOrders.reduce((s,o)=>s+o.grandTotal,0));
  const totalOrders = allOrders.length;
  const avgOrderValue = paidOrders.length ? roundMoney(totalRevenue / paidOrders.length) : 0;
  const productsSold = paidOrders.reduce((s,o)=>s + o.items.reduce((a,i)=>a+i.quantity,0), 0);
  const pendingOrders = allOrders.filter(o => ['pending_payment','confirmed','processing','packed','shipped','out_for_delivery'].includes(o.fulfillmentStatus)).length;
  const deliveredOrders = allOrders.filter(o => o.fulfillmentStatus === 'delivered').length;
  const cancelledOrders = allOrders.filter(o => o.fulfillmentStatus === 'cancelled').length;
  const refundedAmount = roundMoney(allOrders.filter(o => ['refunded','partially_refunded'].includes(o.paymentStatus)).reduce((s,o)=>s+o.grandTotal,0));

  const [totalActiveProducts, inactiveProducts, variants, lowStockVariants, outOfStockVariants, totalCustomers, recentCustomers] = await Promise.all([
    Product.countDocuments({ isActive: true }),
    Product.countDocuments({ isActive: false }),
    ProductVariant.find({}),
    ProductVariant.countDocuments({ isActive: true, $expr: { $lte: ['$stock', '$lowStockThreshold'] }, stock: { $gt: 0 } }),
    ProductVariant.countDocuments({ isActive: true, stock: { $lte: 0 } }),
    User.countDocuments({ role: 'customer' }),
    User.countDocuments({ role: 'customer', createdAt: { $gte: new Date(Date.now() - 30*24*3600*1000) } }),
  ]);

  // returning customers (>=2 orders all time)
  const orderCounts = await Order.aggregate([
    { $match: { paymentStatus: { $in: ['paid','pending'] }, fulfillmentStatus: { $ne: 'cancelled' } } },
    { $group: { _id: '$user', count: { $sum: 1 }, spend: { $sum: { $cond: [{ $eq: ['$paymentStatus','paid'] }, '$grandTotal', 0] } } } }
  ]);
  const customersWithOrders = orderCounts.length;
  const returningCustomers = orderCounts.filter(c => c.count >= 2).length;
  const repeatPurchaseRate = customersWithOrders ? roundMoney((returningCustomers / customersWithOrders) * 100) : 0;
  const avgCustomerOrderValue = paidOrders.length ? roundMoney(totalRevenue / new Set(paidOrders.map(o=>String(o.user))).size) : 0;

  // revenue trend (by day) for selected range or last 30 days
  const trendStart = start || new Date(Date.now() - 29*24*3600*1000);
  const trendEnd = end || new Date();
  const revenueTrend = await Order.aggregate([
    { $match: { createdAt: { $gte: trendStart, $lte: trendEnd }, paymentStatus: 'paid', fulfillmentStatus: { $ne: 'cancelled' } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, revenue: { $sum: '$grandTotal' }, orders: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]);

  // orders over time
  const ordersOverTime = await Order.aggregate([
    { $match: { createdAt: { $gte: trendStart, $lte: trendEnd } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]);

  // sales by category (paid orders)
  const salesByCategory = await Order.aggregate([
    { $match: { createdAt: { $gte: trendStart, $lte: trendEnd }, paymentStatus: 'paid', fulfillmentStatus: { $ne: 'cancelled' } } },
    { $unwind: '$items' },
    { $lookup: { from: 'products', localField: 'items.product', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $lookup: { from: 'categories', localField: 'product.category', foreignField: '_id', as: 'category' } },
    { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
    { $group: { _id: '$category.name', revenue: { $sum: '$items.lineTotal' }, quantity: { $sum: '$items.quantity' } } },
    { $sort: { revenue: -1 } }
  ]);

  const bestSellers = await Product.find({ isActive: true }).sort({ totalSold: -1 }).limit(5).select('name totalSold');

  // new vs returning (based on whether customer had order before range)
  const newCustomersInRange = await User.countDocuments({ role: 'customer', ...(match.createdAt ? { createdAt: match.createdAt } : {}) });

  const lowStockList = await ProductVariant.find({ isActive: true, $expr: { $lte: ['$stock', '$lowStockThreshold'] } })
    .populate('product', 'name slug')
    .sort({ stock: 1 })
    .limit(10);
  const totalStock = variants.filter(variant => variant.isActive).reduce((sum, variant) => sum + variant.stock, 0);

  res.json({
    success: true,
    kpis: {
      totalRevenue, totalOrders, avgOrderValue, productsSold, pendingOrders, deliveredOrders, cancelledOrders, refundedAmount,
      totalActiveProducts, inactiveProducts, totalVariants: variants.length, lowStockVariants, outOfStockVariants,
      totalStock, lowStockCount: lowStockVariants, outOfStockCount: outOfStockVariants,
      totalCustomers, newCustomers: recentCustomers, returningCustomers, repeatPurchaseRate, avgCustomerOrderValue,
      newCustomersInRange
    },
    charts: { revenueTrend, ordersOverTime, salesByCategory, bestSellers },
    lowStockList,
  });
}
