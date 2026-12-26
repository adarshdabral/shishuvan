import mongoose from 'mongoose';

const carouselSchema = new mongoose.Schema({
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  imageUrl: { type: String, required: true },
  ctaText: { type: String, default: 'Shop now' },
  ctaLink: { type: String, default: '/shop' },
  sortOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
export const CarouselItem = mongoose.model('CarouselItem', carouselSchema);

const faqSchema = new mongoose.Schema({
  question: { type: String, required: true },
  answer: { type: String, required: true },
  sortOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
export const FAQ = mongoose.model('FAQ', faqSchema);

const testimonialSchema = new mongoose.Schema({
  customerName: { type: String, required: true },
  title: { type: String, default: '' },
  message: { type: String, required: true },
  rating: { type: Number, min: 1, max: 5, default: 5 },
  avatarUrl: { type: String, default: '' },
  sortOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
export const Testimonial = mongoose.model('Testimonial', testimonialSchema);

const featuredProductSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, unique: true },
  sortOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
export const FeaturedProduct = mongoose.model('FeaturedProduct', featuredProductSchema);

// Singleton document for structured homepage content, validated with Zod in
// services/homeContentService.js before any write.
const homeContentSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'home', enum: ['home'] },
  content: { type: mongoose.Schema.Types.Mixed, required: true },
  revision: { type: Number, default: 1, min: 1 },
}, { timestamps: true });
export const HomeContent = mongoose.model('HomeContent', homeContentSchema);
