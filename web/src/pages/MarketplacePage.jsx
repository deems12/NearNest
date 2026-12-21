import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BadgeCheck, Mail, MapPin, Package, Search, Store, Wrench, X, CheckCircle2 } from 'lucide-react';
import { CATEGORIES } from '../data/categories';
import { marketplaceApi } from '../services/marketplaceApi';
import { useAuth } from '../hooks/useAuth';
import { SPRINGS } from '../components/MotionPrimitives';

export default function MarketplacePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('shops'); // 'shops' | 'products' | 'services'
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [shops, setShops] = useState([]);
  const [products, setProducts] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [enquiryTarget, setEnquiryTarget] = useState(null);
  const [enqMsg, setEnqMsg] = useState('');
  const [enqPhone, setEnqPhone] = useState('');
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        if (tab === 'shops') {
          const res = await marketplaceApi.shops({ category, q: query });
          if (active) setShops(res.shops || []);
        } else if (tab === 'products') {
          const res = await marketplaceApi.products({ category, q: query });
          if (active) setProducts(res.products || []);
        } else {
          const res = await marketplaceApi.services({ category, q: query });
          if (active) setServices(res.services || []);
        }
      } catch {
        // graceful empty state if backend offline
      } finally {
        if (active) setLoading(false);
      }
    }
    const t = setTimeout(load, 150);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [tab, category, query]);

  const sendEnquiry = async (e) => {
    e.preventDefault();
    if (!enquiryTarget) return;
    try {
      await marketplaceApi.submitEnquiry({
        businessId: enquiryTarget.businessId || enquiryTarget.id,
        businessName: enquiryTarget.businessName || enquiryTarget.name,
        ownerUid: enquiryTarget.ownerUid,
        message: enqMsg,
        contactPhone: enqPhone || null,
      });
      setEnquiryTarget(null);
      setEnqMsg('');
      setNotice('Enquiry sent to the shop owner!');
      setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      setNotice(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="nn-section-tag text-[#0D9488]">Verified Marketplace</span>
          <h1 className="mt-2 font-display text-3xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
            Approved Shops, Products &amp; Services
          </h1>
          <p className="mt-1 text-sm text-[#5C5C58] dark:text-[#9095A2]">
            Every listing here is verified and admin-approved before appearing publicly.
          </p>
        </div>
        <Link
          to="/register-shop"
          className="inline-flex items-center gap-2 rounded-full bg-[#141416] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2563EB] dark:bg-[#2563EB]"
        >
          <Store className="h-4 w-4 text-[#14B8A6] dark:text-white" />
          Register Your Shop
        </Link>
      </div>

      {notice && (
        <div className="mt-4 flex items-center gap-2 rounded-[14px] bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      <div className="nn-card mt-6 flex flex-col gap-3 rounded-[22px] p-4 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-full border border-black/[0.06] bg-[#EEEEEA] p-1 dark:border-white/[0.08] dark:bg-[#0F0F12]">
          {[
            { id: 'shops', label: 'Shops', icon: Store },
            { id: 'products', label: 'Products', icon: Package },
            { id: 'services', label: 'Services', icon: Wrench },
          ].map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              onClick={() => setTab(id)}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold ${
                tab === id ? 'text-white' : 'text-[#5C5C58] dark:text-[#9095A2]'
              }`}
            >
              {tab === id && (
                <motion.span layoutId="mkt-tab-pill" transition={SPRINGS.settle} className="absolute inset-0 rounded-full bg-[#141416] dark:bg-[#2563EB]" />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B8B87]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search approved ${tab}...`}
            className="w-full rounded-[12px] border border-black/[0.08] bg-[#F7F7F5] py-2 pl-10 pr-4 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
          />
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3.5 py-2 text-xs font-semibold outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
        >
          <option value="all">All Categories</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <div className="mt-6">
        {loading ? (
          <p className="py-12 text-center text-sm text-[#5C5C58]">Loading approved marketplace {tab}...</p>
        ) : tab === 'shops' ? (
          shops.length === 0 ? (
            <EmptyState label="No approved marketplace shops yet." cta="Register the first shop" to="/register-shop" />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shops.map((s) => (
                <div key={s.id} className="nn-card rounded-[24px] p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-display text-base font-bold">{s.name}</h3>
                        <BadgeCheck className="h-4 w-4 text-[#14B8A6]" />
                      </div>
                      <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{s.category} · {s.city || s.address}</p>
                    </div>
                  </div>
                  {s.description && <p className="mt-2 line-clamp-2 text-xs text-[#5C5C58] dark:text-[#9095A2]">{s.description}</p>}
                  <div className="mt-3 flex items-center gap-1 text-xs text-[#8B8B87]">
                    <MapPin className="h-3.5 w-3.5" /> {s.address || 'Not available'}
                  </div>
                  <div className="mt-4 flex gap-2">
                    {user && s.ownerUid && (
                      <button type="button" onClick={() => setEnquiryTarget(s)} className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#2563EB] py-2 text-xs font-semibold text-white">
                        <Mail className="h-3.5 w-3.5" /> Contact Owner
                      </button>
                    )}
                    <Link to={`/place/${encodeURIComponent(`fs:${s.id}`)}`} className="rounded-full border border-black/[0.1] px-4 py-2 text-xs font-semibold dark:border-white/[0.12]">
                      Details
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : tab === 'products' ? (
          products.length === 0 ? (
            <EmptyState label="No approved products yet." cta="Add products in Seller Dashboard" to="/seller" />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {products.map((p) => (
                <div key={p.id} className="nn-card rounded-[22px] p-4">
                  <div className="font-display text-sm font-bold">{p.name}</div>
                  <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{p.businessName} · {p.brand || p.category}</div>
                  <div className="tnum mt-2 flex items-baseline gap-2">
                    <span className="font-display text-lg font-extrabold text-[#2563EB]">₹{p.sellingPrice}</span>
                    {p.originalPrice > p.sellingPrice && (
                      <span className="text-xs text-[#8B8B87] line-through">₹{p.originalPrice}</span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-[#0D9488]">{p.stock > 0 ? `In stock (${p.stock})` : 'Out of stock'}</div>
                  <div className="mt-3 flex gap-2">
                    {p.businessId && (
                      <Link to={`/place/${encodeURIComponent(`fs:${p.businessId}`)}`} className="flex-1 rounded-full border border-black/[0.1] py-1.5 text-center text-xs font-semibold dark:border-white/[0.12]">
                        View Shop
                      </Link>
                    )}
                    {user && p.ownerUid && (
                      <button type="button" onClick={() => setEnquiryTarget(p)} className="flex-1 rounded-full bg-[#141416] py-1.5 text-xs font-semibold text-white dark:bg-[#2563EB]">
                        Enquire
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : services.length === 0 ? (
          <EmptyState label="No approved local services yet." cta="Register your service" to="/register-shop" />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((svc) => (
              <div key={svc.id} className="nn-card rounded-[22px] p-5">
                <div className="font-display text-base font-bold">{svc.name}</div>
                <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{svc.businessName} · {svc.category}</div>
                <div className="tnum mt-2 text-sm font-bold text-[#14B8A6]">{svc.pricing}</div>
                <div className="mt-1 text-xs text-[#8B8B87]">{svc.availability}</div>
                {user && svc.ownerUid && (
                  <button type="button" onClick={() => setEnquiryTarget(svc)} className="mt-3 rounded-full bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white">
                    Contact Provider
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {enquiryTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md">
          <form onSubmit={sendEnquiry} className="w-full max-w-md space-y-3 rounded-[24px] bg-white p-6 shadow-elevated dark:bg-[#141417]">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Contact {enquiryTarget.businessName || enquiryTarget.name}</h3>
              <button type="button" onClick={() => setEnquiryTarget(null)}><X className="h-4 w-4" /></button>
            </div>
            <input placeholder="Your phone number (optional)" value={enqPhone} onChange={(e) => setEnqPhone(e.target.value)} className="tnum w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <textarea required rows={3} placeholder="Write your message or availability enquiry..." value={enqMsg} onChange={(e) => setEnqMsg(e.target.value)} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <button type="submit" className="w-full rounded-full bg-[#2563EB] py-2.5 text-sm font-semibold text-white">Send Enquiry</button>
          </form>
        </div>
      )}
    </div>
  );
}

function EmptyState({ label, cta, to }) {
  return (
    <div className="nn-card rounded-[28px] p-12 text-center">
      <p className="font-display text-base font-bold">{label}</p>
      <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">
        Discover unregistered real-world shops anytime on <Link to="/nearby-shops" className="text-[#2563EB] underline">Nearby Shops</Link>.
      </p>
      <Link to={to} className="mt-4 inline-block rounded-full bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white">
        {cta}
      </Link>
    </div>
  );
}
