import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const addressSchema = new mongoose.Schema({
  label: { type: String, trim: true, default: 'Home' },
  fullName: { type: String, trim: true },
  phone: { type: String, trim: true },
  line1: { type: String, trim: true, required: true },
  line2: { type: String, trim: true, default: '' },
  city: { type: String, trim: true, required: true },
  state: { type: String, trim: true, required: true },
  pincode: { type: String, trim: true, required: true },
  country: { type: String, trim: true, default: 'India' },
  isDefault: { type: Boolean, default: false },
}, { _id: true, timestamps: true });

const userSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true },
  username: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
  email: { type: String, trim: true, lowercase: true, required: true, unique: true },
  phone: { type: String, trim: true, default: '' },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer', index: true },
  isActive: { type: Boolean, default: true },
  addresses: [addressSchema],
  tokenVersion: { type: Number, default: 0 },
  lastLoginAt: { type: Date },
}, { timestamps: true });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

export const User = mongoose.model('User', userSchema);
