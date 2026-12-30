'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { ProductCard } from '@/components/ProductCard';
import { EmptyState, Icon, LoadingState, PageHero, Toast } from '@/components/ui';

function ShopInner() {
  const search = useSearchParams();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [meta, setMeta] = useState<any>(null);
  const [data, setData] = useState<any>({ products: [], total: 0, pages: 0 });
  const [loading, setLoading] = useState(true);
  const [fetchErr, setFetchErr] = useState('');
  const [msg, setMsg] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [q, setQ] = useState(search.get('q') || '');
  const [category, setCategory] = useState(search.get('category') || '');
  const [ageGroups, setAgeGroups] = useState<string[]>(() => (search.get('ageGroup') || '').split(',').filter(Boolean));
  const [gender, setGender] = useState(search.get('gender') || '');
  const [minPrice, setMinPrice] = useState(search.get('minPrice') || '');
  const [maxPrice, setMaxPrice] = useState(search.get('maxPrice') || '');
  const [inStock, setInStock] = useState(search.get('inStock') === 'true');
  const [sort, setSort] = useState(search.get('sort') || 'featured');
  const [page, setPage] = useState(Math.max(1, parseInt(search.get('page') || '1', 10) || 1));

  const qs = search.toString();
  useEffect(() => {
    const p = new URLSearchParams(qs);
    setQ(p.get('q') || '');
    setCategory(p.get('category') || '');
    setAgeGroups((p.get('ageGroup') || '').split(',').filter(Boolean));
    setGender(p.get('gender') || '');
    setMinPrice(p.get('minPrice') || '');
    setMaxPrice(p.get('maxPrice') || '');
    setInStock(p.get('inStock') === 'true');
    setSort(p.get('sort') || 'featured');
    setPage(Math.max(1, parseInt(p.get('page') || '1', 10) || 1));
    if (p.get('focus') === 'search') setTimeout(() => searchRef.current?.focus(), 100);
  }, [qs]);

  useEffect(() => { api('/catalog/filters/meta').then(setMeta).catch(() => {}); }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true); setFetchErr('');
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (ageGroups.length) params.set('ageGroup', ageGroups.join(','));
    if (gender) params.set('gender', gender);
    if (minPrice) params.set('minPrice', minPrice);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (inStock) params.set('inStock', 'true');
    if (sort) params.set('sort', sort);
    params.set('page', String(page));
    api(`/catalog/products?${params.toString()}`)
      .then(res => { if (alive) setData(res); })
      .catch((e: any) => { if (alive) setFetchErr(e.message || 'Could not load products'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [q, category, ageGroups, gender, minPrice, maxPrice, inStock, sort, page]);

  // Reset to page 1 whenever filters change (but preserve an initial ?page=2 deep link).
  const filterKey = JSON.stringify([q, category, ageGroups, gender, minPrice, maxPrice, inStock, sort]);
  const firstFilterRun = useRef(true);
  useEffect(() => {
    if (firstFilterRun.current) { firstFilterRun.current = false; return; }
    setPage(1);
    /* eslint-disable-next-line */
  }, [filterKey]);

  // Keep the URL shareable when filters change.
  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (ageGroups.length) params.set('ageGroup', ageGroups.join(','));
    if (gender) params.set('gender', gender);
    if (minPrice) params.set('minPrice', minPrice);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (inStock) params.set('inStock', 'true');
    if (sort !== 'featured') params.set('sort', sort);
    if (page > 1) params.set('page', String(page));
    const next = params.toString();
    const current = new URLSearchParams(qs);
    current.delete('focus');
    if (next !== current.toString()) {
      router.replace(`/shop${next ? `?${next}` : ''}`, { scroll: false });
    }
    /* eslint-disable-next-line */
  }, [q, category, ageGroups, gender, minPrice, maxPrice, inStock, sort, page]);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(''), 2800);
    return () => clearTimeout(t);
  }, [msg]);

  const clearAll = () => {
    setQ(''); setCategory(''); setAgeGroups([]); setGender('');
    setMinPrice(''); setMaxPrice(''); setInStock(false); setSort('featured'); setPage(1);
  };
  const toggleAge = (label: string) => {
    setAgeGroups(current => current.includes(label) ? current.filter(a => a !== label) : [...current, label]);
  };

  const activeFilters: { label: string; clear: () => void }[] = [];
  if (q) activeFilters.push({ label: `“${q}”`, clear: () => setQ('') });
  ageGroups.forEach(label => activeFilters.push({ label: `Age: ${label}`, clear: () => toggleAge(label) }));
  if (category) activeFilters.push({ label: `Category: ${meta?.categories?.find((c: any) => c.slug === category)?.name || category}`, clear: () => setCategory('') });
  if (gender) activeFilters.push({ label: `Gender: ${gender}`, clear: () => setGender('') });
  if (minPrice || maxPrice) activeFilters.push({ label: `₹${minPrice || 0} – ₹${maxPrice || '∞'}`, clear: () => { setMinPrice(''); setMaxPrice(''); } });
  if (inStock) activeFilters.push({ label: 'In stock only', clear: () => setInStock(false) });

  return (
    <div>
      <PageHero
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Shop' }]}
        eyebrow="The ShishuVan Shop"
        title="Find their perfect fit."
        lead="Every age variant is its own purchasable option — with its own price, SKU and stock. Choose one or more age groups to find the right fit."
      >
        <form onSubmit={(e) => { e.preventDefault(); setLoading(true); }} className="shop-search" role="search">
          <Icon name="search" size={20} />
          <input ref={searchRef} className="shop-search-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search onesies, lotion, feeding bottles…" aria-label="Search products" />
          {q && <button type="button" className="shop-search-clear" aria-label="Clear search" onClick={() => setQ('')}><Icon name="close" size={16} /></button>}
          <button type="submit" className="btn btn-primary btn-sm">Search</button>
        </form>
      </PageHero>

      <div className="wrap shop-body">
        {/* Age quick-strip */}
        <div className="age-strip">
          <span className="age-strip-label"><Icon name="sparkle" size={16} /> Shop by age</span>
          <div className="age-strip-chips">
            <button className={`chip soft ${!ageGroups.length ? 'active' : ''}`} onClick={() => setAgeGroups([])}>All ages</button>
            {(meta?.ageGroups || []).map((a: any) => (
              <button key={a.label} type="button" aria-pressed={ageGroups.includes(a.label)}
                className={`chip soft ${ageGroups.includes(a.label) ? 'active' : ''}`} onClick={() => toggleAge(a.label)}>{a.label}</button>
            ))}
          </div>
        </div>

        <div className="shop-layout">
          <aside className={`filter-panel ${filtersOpen ? 'open' : ''}`} aria-label="Product filters">
            <div className="filter-head">
              <h2><Icon name="filter" size={18} /> Filters</h2>
              <button className="textlink" style={{ fontSize: '.82rem', background: 'none', border: 0 }} onClick={clearAll}>Clear all</button>
              <button className="filter-close" aria-label="Close filters" onClick={() => setFiltersOpen(false)}><Icon name="close" size={18} /></button>
            </div>

            <div className="filter-group">
              <label className="label" htmlFor="f-category">Category</label>
              <select id="f-category" className="select" value={category} onChange={e => setCategory(e.target.value)}>
                <option value="">All categories</option>
                {(meta?.categories || []).map((c: any) => <option key={c._id} value={c.slug}>{c.name}</option>)}
              </select>
            </div>

            <div className="filter-group">
              <label className="label" htmlFor="f-gender">Gender</label>
              <div className="gender-row">
                {['', 'boys', 'girls', 'unisex'].map(g => (
                  <button key={g || 'all'} className={`chip ${gender === g ? 'active' : ''}`} onClick={() => setGender(g)}>
                    {g ? g.charAt(0).toUpperCase() + g.slice(1) : 'All'}
                  </button>
                ))}
              </div>
            </div>

            <div className="filter-group">
              <span className="label">Price range (₹)</span>
              <div className="price-row">
                <input className="input" type="number" min={0} value={minPrice} onChange={e => setMinPrice(e.target.value)} placeholder="Min" aria-label="Minimum price" />
                <span className="subtle">–</span>
                <input className="input" type="number" min={0} value={maxPrice} onChange={e => setMaxPrice(e.target.value)} placeholder="Max" aria-label="Maximum price" />
              </div>
            </div>

            <div className="filter-group">
              <label className="check-row"><input type="checkbox" checked={inStock} onChange={e => setInStock(e.target.checked)} /> In stock only</label>
            </div>

            <div className="filter-note"><Icon name="info" size={16} /><span>Age groups are store-wide product attributes. Select multiple stages to broaden your results.</span></div>
          </aside>

          <div className="catalog">
            <div className="catalog-toolbar">
              <div className="catalog-count">
                <button className="btn btn-outline btn-sm mobile-filter-btn" onClick={() => setFiltersOpen(true)}><Icon name="filter" size={16} /> Filters</button>
                <strong>{loading ? 'Finding products…' : `${data.total} product${data.total === 1 ? '' : 's'}`}</strong>
                {ageGroups.length > 0 && <span className="muted">for {ageGroups.join(', ')}</span>}
              </div>
              <div className="sort-wrap">
                <label htmlFor="sort" className="muted" style={{ fontSize: '.84rem', fontWeight: 600 }}>Sort</label>
                <select id="sort" className="select sort-select" value={sort} onChange={e => setSort(e.target.value)}>
                  <option value="featured">Featured</option>
                  <option value="newest">Newest first</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="best_selling">Best selling</option>
                  <option value="popularity">Popularity</option>
                </select>
              </div>
            </div>

            {activeFilters.length > 0 && (
              <div className="active-filters">
                {activeFilters.map((f, i) => (
                  <button key={i} className="active-chip" onClick={f.clear}>{f.label} <Icon name="close" size={13} /></button>
                ))}
                <button className="textlink" style={{ fontSize: '.82rem', background: 'none', border: 0 }} onClick={clearAll}>Clear all</button>
              </div>
            )}

            {fetchErr && <div className="notice notice--error" style={{ marginBottom: 18 }}>{fetchErr}</div>}

            {loading ? (
              <div className="product-grid">
                {[0, 1, 2, 3, 4, 5].map(i => (
                  <div key={i} className="card" style={{ overflow: 'hidden' }}>
                    <div className="skeleton" style={{ aspectRatio: '4 / 4.6', borderRadius: 0 }} />
                    <div style={{ padding: 18, display: 'grid', gap: 10 }}>
                      <div className="skeleton" style={{ height: 12, width: '45%' }} />
                      <div className="skeleton" style={{ height: 20, width: '82%' }} />
                      <div className="skeleton" style={{ height: 18, width: '38%' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : data.products?.length ? (
              <div className="product-grid">
                {data.products.map((p: any) => <ProductCard key={p._id} product={p} ageGroup={ageGroups[0] || ''} onNotify={setMsg} />)}
              </div>
            ) : (
              <div className="card"><EmptyState icon="search" title="No products match those filters" description="Try widening your age range, clearing a category or adjusting the price — we’ll find something lovely." action={<button className="btn btn-primary" onClick={clearAll}>Clear all filters</button>} /></div>
            )}
            {(data.pages || 0) > 1 && (
              <nav className="shop-pagination" aria-label="Catalogue pages">
                <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>← Previous</button>
                <span className="muted" style={{ fontSize: '.86rem', fontWeight: 600 }}>Page {page} of {data.pages}</span>
                <button type="button" className="btn btn-outline btn-sm" disabled={page >= data.pages} onClick={() => setPage(p => Math.min(data.pages, p + 1))}>Next →</button>
              </nav>
            )}
          </div>
        </div>
      </div>

      <Toast message={msg} />

      <style jsx>{`
        .shop-search { margin-top: 26px; display: flex; align-items: center; gap: 12px; background: #fff; border: 1px solid var(--line); border-radius: 999px; padding: 7px 8px 7px 18px; max-width: 620px; box-shadow: 0 10px 30px rgb(76 29 149 / .07); }
        .shop-search :global(svg) { color: rgb(var(--brand-700)); flex: none; }
        .shop-search-input { flex: 1; border: 0; outline: none; background: transparent; min-width: 0; font-size: .95rem; color: var(--ink); }
        .shop-search-clear { background: none; border: 0; color: var(--ink2); padding: 4px; display: grid; place-items: center; }
        .shop-body { padding-top: 30px; }
        .age-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 16px 20px; background: #fff; border: 1px solid var(--line); border-radius: 20px; margin-bottom: 28px; }
        .age-strip-label { display: inline-flex; align-items: center; gap: 7px; font-weight: 700; font-size: .88rem; color: rgb(var(--brand-700)); white-space: nowrap; }
        .age-strip-chips { display: flex; gap: 8px; flex-wrap: wrap; }
        .shop-layout { display: grid; grid-template-columns: 260px minmax(0, 1fr); gap: 28px; align-items: start; }
        .filter-panel { background: #fff; border: 1px solid var(--line); border-radius: 22px; padding: 20px; position: sticky; top: calc(var(--header-h) + 20px); display: grid; gap: 20px; }
        .filter-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
        .filter-head h2 { font-size: 1.05rem; display: flex; align-items: center; gap: 8px; }
        .filter-close { display: none; background: none; border: 0; color: var(--ink); }
        .gender-row { display: flex; flex-wrap: wrap; gap: 7px; }
        .gender-row .chip { padding: 7px 13px; min-height: 34px; font-size: .8rem; }
        .price-row { display: flex; align-items: center; gap: 8px; }
        .price-row .input { min-width: 0; }
        .filter-note { display: flex; align-items: flex-start; gap: 9px; padding: 12px; border-radius: 14px; background: rgb(var(--brand-50)); color: var(--ink2); font-size: .8rem; line-height: 1.5; }
        .filter-note :global(svg) { color: rgb(var(--brand-700)); flex: none; margin-top: 2px; }
        .catalog-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
        .catalog-count { display: flex; align-items: center; gap: 10px; font-size: .92rem; }
        .sort-wrap { display: flex; align-items: center; gap: 10px; }
        .sort-select { width: auto; min-height: 40px; padding: 8px 38px 8px 13px; font-size: .85rem; font-weight: 600; }
        .active-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 18px; }
        .active-chip { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 99px; background: rgb(var(--brand-100)); color: rgb(var(--brand-700)); border: 0; font-size: .8rem; font-weight: 600; }
        .active-chip:hover { background: rgb(var(--brand-200)); }
        .product-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
        .shop-pagination { display: flex; align-items: center; justify-content: center; gap: 16px; margin-top: 28px; flex-wrap: wrap; }
        .mobile-filter-btn { display: none; }
        @media (max-width: 1100px) { .product-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 860px) {
          .shop-layout { grid-template-columns: 1fr; }
          .filter-panel { display: none; position: fixed; inset: 0 auto 0 0; width: min(320px, 88vw); z-index: 250; border-radius: 0; overflow-y: auto; box-shadow: 0 0 60px rgb(41 35 59 / .25); }
          .filter-panel.open { display: grid; }
          .filter-close { display: grid; place-items: center; }
          .mobile-filter-btn { display: inline-flex; }
        }
        @media (max-width: 520px) { .product-grid { grid-template-columns: 1fr; } .shop-search { border-radius: 18px; flex-wrap: wrap; } }
      `}</style>
    </div>
  );
}

export default function ShopPage() {
  return (
    <Suspense fallback={<LoadingState label="Opening the shop…" />}>
      <ShopInner />
    </Suspense>
  );
}
