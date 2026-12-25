import mongoose from 'mongoose';

const inventoryMovementSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  variant: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductVariant', required: true, index: true },
  sku: { type: String, required: true },
  previousQuantity: { type: Number, required: true },
  newQuantity: { type: Number, required: true },
  delta: { type: Number, required: true },
  reason: { type: String, required: true },
  type: { type: String, enum: ['manual_adjustment', 'order_reserve', 'order_release', 'order_confirmed', 'stock_in', 'stock_out', 'correction'], default: 'manual_adjustment' },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
  note: { type: String, default: '' },
}, { timestamps: true });

export const InventoryMovement = mongoose.model('InventoryMovement', inventoryMovementSchema);
