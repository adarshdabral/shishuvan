'use client';
import Link from 'next/link';
import { useWishlist } from '@/lib/wishlistSync';
import { EmptyState, Icon, LoadingState, PageHero } from '@/components/ui';
import { ProductImage } from '@/components/ProductImage';

export default function WishlistPage() {
  const { items, ids } = useWishlist();
  return (
    <div>
      <PageHero
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Saved items' }]}
        eyebrow="Your little one’s favourites"
        title="Saved for later."
        lead="Products you heart are kept here — on this device for guests, or in your account when signed in."
      />
      <div className="wrap" style={{ paddingTop: 32, paddingBottom: 80 }}>
        {!ids ? <LoadingState label="Loading saved items…" /> : items.length === 0 ? (
          <div className="card"><EmptyState icon="heart" title="Nothing saved yet" description="Tap the heart on any product to keep it close while you browse." action={<Link href="/shop" className="btn btn-primary">Explore the shop</Link>} /></div>
        ) : (
          <div className="product-grid wishlist-product-grid">
            {items.map((item: any) => (
              <article key={item.productId} className="card" style={{ overflow: 'hidden' }}>
                <Link href={item.slug ? `/product/${item.slug}` : '/shop'}>
                  <ProductImage src={item.image} alt={item.name || 'Saved product'} style={{ width: '100%', aspectRatio: '4/4.2', objectFit: 'cover', display: 'block' }} />
                </Link>
                <div className="panel-pad">
                  <Link href={item.slug ? `/product/${item.slug}` : '/shop'} style={{ fontWeight: 700 }}>{item.name || 'Saved product'}</Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <style jsx>{`
        .wishlist-product-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 18px; }
        @media (max-width: 520px) { .wishlist-product-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; } }
      `}</style>
    </div>
  );
}
