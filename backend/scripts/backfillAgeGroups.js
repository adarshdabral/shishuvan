#!/usr/bin/env node
/**
 * Derive store-wide global age groups for existing products from their active
 * variants' verified min/max age ranges. Idempotent and reversible:
 *   node scripts/backfillAgeGroups.js --dry-run   # preview only
 *   node scripts/backfillAgeGroups.js             # apply derived tags (never overwrites manual tags)
 *   node scripts/backfillAgeGroups.js --revert    # clear only derived tags
 */
import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { Product } from '../src/models/Product.js';
import { ProductVariant } from '../src/models/ProductVariant.js';
import { deriveAgeGroupsFromVariants } from '../src/lib/ageGroups.js';

async function run() {
  const dryRun = process.argv.includes('--dry-run');
  const revert = process.argv.includes('--revert');
  await connectDb();
  try {
    const products = await Product.find().select('name ageGroups ageGroupSource');
    const variants = await ProductVariant.find({ isActive: true }).select('product minAgeMonths maxAgeMonths isActive');
    const byProduct = new Map();
    for (const v of variants) {
      const key = String(v.product);
      if (!byProduct.has(key)) byProduct.set(key, []);
      byProduct.get(key).push(v);
    }
    let changed = 0;
    let skippedManual = 0;
    let derivedEmpty = 0;
    for (const product of products) {
      if (revert) {
        if (product.ageGroupSource === 'derived') {
          changed++;
          if (!dryRun) await Product.updateOne({ _id: product._id }, { $set: { ageGroups: [], ageGroupSource: null } });
        }
        continue;
      }
      if (product.ageGroupSource === 'manual' || (product.ageGroups?.length && product.ageGroupSource !== 'derived')) {
        skippedManual++;
        continue;
      }
      const labels = deriveAgeGroupsFromVariants(byProduct.get(String(product._id)) || []);
      if (!labels.length) derivedEmpty++;
      const current = (product.ageGroups || []).slice().sort().join(',');
      const next = labels.slice().sort().join(',');
      if (current === next && product.ageGroupSource === 'derived') continue;
      changed++;
      if (!dryRun) {
        await Product.updateOne({ _id: product._id }, {
          $set: { ageGroups: labels, ageGroupSource: labels.length ? 'derived' : null },
        });
      }
    }
    console.log(JSON.stringify({ mode: revert ? 'revert' : 'apply', dryRun, products: products.length, changed, skippedManual, derivedEmpty }));
  } finally {
    await mongoose.disconnect();
  }
}

run().catch(err => { console.error(err); process.exit(1); });
