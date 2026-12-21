import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Store,
  LayoutDashboard,
  Package,
  Wrench,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Bell,
  Mail,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  Boxes,
  ShieldCheck,
} from 'lucide-react';
import { CATEGORIES } from '../data/categories';
import { useAuth } from '../hooks/useAuth';
import { shopsApi } from '../services/shopsApi';
import { marketplaceApi } from '../services/marketplaceApi';
import { SPRINGS } from '../components/MotionPrimitives';

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'shop', label: 'My Shop', icon: Store },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'services', label: 'Services', icon: Wrench },
  { id: 'enquiries', label: 'Enquiries', icon: Mail },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'claims', label: 'Claims', icon: ShieldCheck },
];

const EMPTY_PROD = {
  businessId: '',
  name: '',
  category: 'shopping',
  brand: '',
  description: '',
  originalPrice: '',
  sellingPrice: '',
  discountPercent: '0',
  stock: '10',
  available: true,
  variantsText: '',
  saveAsDraft: false,
};

const EMPTY_SVC = {
  businessId: '',
  name: '',
  category: 'local_services',
  description: '',
  pricing: '',
  location: '',
  contactPhone: '',
  availability: 'Mon-Sat 09:00-18:00',
  saveAsDraft: false,
};

export default function SellerDashboardPage() {
  const { user, isShopOwner } = useAuth();
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const [stats, setStats] = useState({});
  const [shops, setShops] = useState([]);
  const [products, setProducts] = useState([]);
  const [services, setServices] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [claims, setClaims] = useState([]);

  const [prodForm, setProdForm] = useState(EMPTY_PROD);
  const [editingProd, setEditingProd] = useState(null);
  const [svcForm, setSvcForm] = useState(EMPTY_SVC);
  const [editingSvc, setEditingSvc] = useState(null);
  const [editingShop, setEditingShop] = useState(null);
  const [shopEdit, setShopEdit] = useState({ phone: '', website: '', openingHours: '', address: '', description: '' });

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const claimsRes = await shopsApi.myClaims().catch(() => ({ claims: [] }));
        if (active) setClaims(claimsRes.claims || []);
        if (!isShopOwner) {
          setLoading(false);
          return;
        }
        const [ov, pr, sv, enq, notifs] = await Promise.all([
          marketplaceApi.ownerOverview(),
          marketplaceApi.ownerProducts(),
          marketplaceApi.ownerServices(),
          marketplaceApi.ownerEnquiries(),
          marketplaceApi.ownerNotifications(),
        ]);
        if (!active) return;
        setStats(ov.stats || {});
        setShops(ov.shops || []);
        setProducts(pr.products || []);
        setServices(sv.services || []);
        setEnquiries(enq.enquiries || []);
        setNotifications(notifs.notifications || []);
        const firstShopId = ov.shops?.[0]?.id || '';
        setProdForm((f) => ({ ...f, businessId: f.businessId || firstShopId }));
        setSvcForm((f) => ({ ...f, businessId: f.businessId || firstShopId }));
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user, isShopOwner]);

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setError(null);
    const targetShop = shops.find((s) => s.id === (prodForm.businessId || shops[0]?.id)) || shops[0];
    if (!targetShop || (targetShop.status !== 'approved' && targetShop.status !== 'active')) {
      setError('Only admin-approved shops can add or submit products.');
      return;
    }
    try {
      const payload = {
        businessId: prodForm.businessId || shops[0]?.id,
        name: prodForm.name.trim(),
        category: prodForm.category,
        brand: prodForm.brand.trim() || null,
        description: prodForm.description.trim(),
        originalPrice: Number(prodForm.originalPrice || 0),
        sellingPrice: Number(prodForm.sellingPrice || 0),
        discountPercent: Number(prodForm.discountPercent || 0),
        stock: Number(prodForm.stock || 0),
        available: Boolean(prodForm.available),
        variants: prodForm.variantsText.split(',').map((s) => s.trim()).filter(Boolean),
        saveAsDraft: Boolean(prodForm.saveAsDraft),
      };
      if (editingProd) {
        const res = await marketplaceApi.ownerUpdateProduct(editingProd.id, { ...payload, resubmit: editingProd.status === 'rejected' });
        if (res.mode === 'pending_revision') {
          flash('Update submitted as pending revision! Approved product stays live until admin approval.');
        } else {
          setProducts((prev) => prev.map((p) => (p.id === editingProd.id ? { ...p, ...res.updated } : p)));
          flash('Product updated & submitted for review.');
        }
        setEditingProd(null);
      } else {
        const res = await marketplaceApi.ownerCreateProduct(payload);
        setProducts((prev) => [res.product, ...prev]);
        flash(payload.saveAsDraft ? 'Product saved as draft.' : 'Product submitted for admin approval!');
      }
      setProdForm({ ...EMPTY_PROD, businessId: shops[0]?.id || '' });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveService = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        businessId: svcForm.businessId || shops[0]?.id,
        name: svcForm.name.trim(),
        category: svcForm.category,
        description: svcForm.description.trim(),
        pricing: svcForm.pricing.trim(),
        location: svcForm.location.trim() || null,
        contactPhone: svcForm.contactPhone.trim() || null,
        availability: svcForm.availability.trim(),
        saveAsDraft: Boolean(svcForm.saveAsDraft),
      };
      if (editingSvc) {
        const res = await marketplaceApi.ownerUpdateService(editingSvc.id, { ...payload, resubmit: editingSvc.status === 'rejected' });
        if (res.mode === 'pending_revision') {
          flash('Service update queued for admin approval. Previous approved version stays live!');
        } else {
          setServices((prev) => prev.map((s) => (s.id === editingSvc.id ? { ...s, ...res.updated } : s)));
          flash('Service updated.');
        }
        setEditingSvc(null);
      } else {
        const res = await marketplaceApi.ownerCreateService(payload);
        setServices((prev) => [res.service, ...prev]);
        flash('Service submitted for admin approval!');
      }
      setSvcForm({ ...EMPTY_SVC, businessId: shops[0]?.id || '' });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveShop = async (e) => {
    e.preventDefault();
    if (!editingShop) return;
    setError(null);
    try {
      const res = await marketplaceApi.ownerUpdateShop(editingShop.id, {
        ...shopEdit,
        resubmit: editingShop.status === 'rejected',
      });
      if (res.mode === 'pending_revision') {
        flash('Shop update submitted for admin approval! Previously approved details remain visible.');
      } else {
        setShops((prev) => prev.map((s) => (s.id === editingShop.id ? { ...s, ...res.updated } : s)));
        flash('Shop profile updated.');
      }
      setEditingShop(null);
    } catch (err) {
      setError(err.message);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="nn-card rounded-[28px] p-10">
          <Store className="mx-auto h-12 w-12 text-[#14B8A6]" />
          <h1 className="mt-4 font-display text-xl font-extrabold">Shop Owner Dashboard</h1>
          <p className="mt-2 text-sm text-[#5C5C58] dark:text-[#9095A2]">
            Sign in or register your shop to manage products, services, inventory, and customer enquiries.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/register-shop" className="rounded-full bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white">
              Register Your Shop
            </Link>
            <Link to="/auth" className="rounded-full border border-black/[0.1] px-6 py-2.5 text-sm font-semibold">
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isShopOwner) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="nn-card rounded-[28px] p-10">
          <ShieldCheck className="mx-auto h-12 w-12 text-[#2563EB]" />
          <h1 className="mt-4 font-display text-xl font-extrabold">Become a NearNest Shop Owner</h1>
          <p className="mt-2 text-sm text-[#5C5C58] dark:text-[#9095A2]">
            Your account currently has the <strong>Customer</strong> role. Customers cannot access seller dashboards until they register a shop or have a claim approved.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/register-shop" className="rounded-full bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white">
              Register Your Shop
            </Link>
            <Link to="/nearby-shops" className="rounded-full border border-black/[0.1] px-5 py-2.5 text-sm font-semibold">
              Claim an Existing Shop
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="nn-section-tag text-[#0D9488]">Shop Owner Dashboard</span>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
            Manage Your Marketplace Presence
          </h1>
        </div>
        <Link to="/register-shop" className="inline-flex items-center gap-1.5 rounded-full bg-[#141416] px-4 py-2 text-xs font-semibold text-white dark:bg-[#2563EB]">
          <Plus className="h-3.5 w-3.5" /> Add Another Shop
        </Link>
      </div>

      {/* Tabs */}
      <div className="no-scrollbar mt-5 flex gap-1 overflow-x-auto rounded-full border border-black/[0.06] bg-[#EEEEEA] p-1 dark:border-white/[0.08] dark:bg-[#141417]">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            onClick={() => setTab(id)}
            className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === id ? 'text-[#141416] dark:text-[#F4F4F5]' : 'text-[#5C5C58] dark:text-[#9095A2]'
            }`}
          >
            {tab === id && (
              <motion.span layoutId="seller-tab-pill" transition={SPRINGS.settle} className="absolute inset-0 rounded-full bg-white shadow-sm dark:bg-[#1C1C20]" />
            )}
            <Icon className="relative z-10 h-3.5 w-3.5" />
            <span className="relative z-10">{label}</span>
          </button>
        ))}
      </div>

      {notice && (
        <div className="mt-4 flex items-center gap-2 rounded-[14px] bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {notice}
        </div>
      )}
      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-[14px] bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {loading && (
        <div className="mt-4 flex items-center gap-2 text-xs text-[#5C5C58]">
          <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" /> Syncing with Firebase &amp; FastAPI...
        </div>
      )}

      <div className="mt-6">
        {/* Overview */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Total Products', value: stats.totalProducts ?? 0, color: '#2563EB' },
                { label: 'Approved Products', value: stats.approvedProducts ?? 0, color: '#14B8A6' },
                { label: 'Pending Products', value: stats.pendingProducts ?? 0, color: '#F59E0B' },
                { label: 'Rejected Products', value: stats.rejectedProducts ?? 0, color: '#EF4444' },
                { label: 'Total Shop Views', value: stats.totalShopViews ?? 0, color: '#4F46E5' },
                { label: 'Customer Enquiries', value: stats.customerEnquiries ?? 0, color: '#0EA5E9' },
                { label: 'Favourite Count', value: stats.favouriteCount ?? 0, color: '#E11D48' },
                { label: 'Approved Services', value: stats.approvedServices ?? 0, color: '#059669' },
              ].map((s) => (
                <div key={s.label} className="nn-card rounded-[22px] p-5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#8B8B87]">{s.label}</div>
                  <div className="tnum mt-2 font-display text-3xl font-extrabold" style={{ color: s.color }}>{s.value}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* My Shop */}
        {tab === 'shop' && (
          <div className="grid gap-4 md:grid-cols-2">
            {shops.length === 0 ? (
              <p className="nn-card col-span-full rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">
                No shops registered yet. <Link to="/register-shop" className="font-semibold text-[#2563EB] underline">Register Your Shop</Link>.
              </p>
            ) : shops.map((s) => (
              <div key={s.id} className="nn-card rounded-[24px] p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold">{s.name}</h3>
                    <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{s.category} · {s.city || s.address}</p>
                    <StatusBadge status={s.status} />
                  </div>
                  <button
                    type="button"
                    disabled={s.status === 'suspended'}
                    onClick={() => {
                      setEditingShop(s);
                      setShopEdit({
                        phone: s.phone || '',
                        website: s.website || '',
                        openingHours: s.openingHours || '',
                        address: s.address || '',
                        description: s.description || '',
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] px-3 py-1.5 text-xs font-semibold hover:border-[#2563EB] disabled:opacity-40"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                </div>
                {s.rejectionReason && (
                  <p className="mt-3 rounded-[12px] bg-red-50 px-3 py-2 text-xs text-red-700">
                    Reason: {s.rejectionReason}
                  </p>
                )}
                <div className="mt-3 space-y-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">
                  <div>Address: {s.address || 'Not available'}</div>
                  <div>Phone: {s.phone || 'Not available'}</div>
                  <div>Hours: {s.openingHours || 'Not available'}</div>
                  <div className="tnum font-mono text-[10px]">GPS: {Number(s.lat).toFixed(5)}, {Number(s.lon).toFixed(5)}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Products */}
        {tab === 'products' && (
          <div className="grid gap-6 xl:grid-cols-3">
            <form onSubmit={handleSaveProduct} className="nn-card space-y-3 rounded-[24px] p-5">
              <h2 className="font-display text-base font-bold">{editingProd ? 'Edit Product' : 'Add Product'}</h2>
              {(() => {
                const sel = shops.find((s) => s.id === (prodForm.businessId || shops[0]?.id)) || shops[0];
                if (sel && sel.status !== 'approved' && sel.status !== 'active') {
                  return (
                    <div className="rounded-[12px] bg-amber-50 p-3 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      Shop approval is <strong>{sel.status || 'pending'}</strong>. You can add products once an admin approves your shop.
                    </div>
                  );
                }
                return null;
              })()}
              {shops.length > 1 && (
                <select value={prodForm.businessId} onChange={(e) => setProdForm({ ...prodForm, businessId: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]">
                  {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
              <input required placeholder="Product name" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <select value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]">
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input placeholder="Brand (optional)" value={prodForm.brand} onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" step="0.01" placeholder="Original Price" value={prodForm.originalPrice} onChange={(e) => setProdForm({ ...prodForm, originalPrice: e.target.value })} className="tnum rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <input required type="number" step="0.01" placeholder="Selling Price" value={prodForm.sellingPrice} onChange={(e) => setProdForm({ ...prodForm, sellingPrice: e.target.value })} className="tnum rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" placeholder="Stock qty" value={prodForm.stock} onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })} className="tnum rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <input type="number" placeholder="Discount %" value={prodForm.discountPercent} onChange={(e) => setProdForm({ ...prodForm, discountPercent: e.target.value })} className="tnum rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              </div>
              <input placeholder="Variants (comma-separated, e.g. 500g, 1kg)" value={prodForm.variantsText} onChange={(e) => setProdForm({ ...prodForm, variantsText: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <textarea rows={2} placeholder="Description" value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={prodForm.saveAsDraft} onChange={(e) => setProdForm({ ...prodForm, saveAsDraft: e.target.checked })} /> Save as Draft (submit later)
              </label>
              <button type="submit" disabled={!shops.length || !((shops.find((s) => s.id === (prodForm.businessId || shops[0]?.id)) || shops[0])?.status === 'approved' || (shops.find((s) => s.id === (prodForm.businessId || shops[0]?.id)) || shops[0])?.status === 'active')} className="w-full rounded-full bg-[#2563EB] py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {editingProd ? (editingProd.status === 'approved' ? 'Submit Update for Approval' : 'Save & Resubmit') : 'Submit Product'}
              </button>
            </form>

            <div className="space-y-3 xl:col-span-2">
              {products.length === 0 ? (
                <p className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">No products submitted yet.</p>
              ) : products.map((p) => (
                <div key={p.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold">{p.name}</span>
                      <StatusBadge status={p.status} />
                    </div>
                    <div className="tnum text-xs text-[#5C5C58] dark:text-[#9095A2]">
                      ₹{p.sellingPrice} (MRP ₹{p.originalPrice}) · Stock: {p.stock}
                    </div>
                    {p.rejectionReason && <div className="mt-1 text-xs text-red-600">Rejected: {p.rejectionReason}</div>}
                  </div>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => { setEditingProd(p); setProdForm({ ...EMPTY_PROD, ...p, variantsText: (p.variants || []).join(', ') }); }} className="rounded-full p-2 text-[#8B8B87] hover:text-[#2563EB]"><Pencil className="h-4 w-4" /></button>
                    <button type="button" onClick={async () => { await marketplaceApi.ownerDeleteProduct(p.id); setProducts((prev) => prev.filter((x) => x.id !== p.id)); }} className="rounded-full p-2 text-[#8B8B87] hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Inventory */}
        {tab === 'inventory' && (
          <div className="nn-card overflow-x-auto rounded-[24px]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-black/[0.06] bg-[#F7F7F5] text-xs uppercase text-[#5C5C58] dark:border-white/[0.08] dark:bg-[#1C1C20]">
                <tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">Stock</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {products.length === 0 ? <tr><td colSpan={4} className="px-4 py-8 text-center text-[#5C5C58]">No inventory items.</td></tr> : products.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold">{p.name}</td>
                    <td className="tnum px-4 py-3">{p.stock}</td>
                    <td className="tnum px-4 py-3">₹{p.sellingPrice}</td>
                    <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Services */}
        {tab === 'services' && (
          <div className="grid gap-6 xl:grid-cols-3">
            <form onSubmit={handleSaveService} className="nn-card space-y-3 rounded-[24px] p-5">
              <h2 className="font-display text-base font-bold">{editingSvc ? 'Edit Service' : 'Add Local Service'}</h2>
              <input required placeholder="Service name (e.g. AC Repair)" value={svcForm.name} onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <input required placeholder="Pricing (e.g. ₹499 visit fee)" value={svcForm.pricing} onChange={(e) => setSvcForm({ ...svcForm, pricing: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <input placeholder="Availability" value={svcForm.availability} onChange={(e) => setSvcForm({ ...svcForm, availability: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <input placeholder="Contact phone" value={svcForm.contactPhone} onChange={(e) => setSvcForm({ ...svcForm, contactPhone: e.target.value })} className="tnum w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <textarea rows={2} placeholder="Service description" value={svcForm.description} onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              <button type="submit" disabled={!shops.length || !((shops.find((s) => s.id === (prodForm.businessId || shops[0]?.id)) || shops[0])?.status === 'approved' || (shops.find((s) => s.id === (prodForm.businessId || shops[0]?.id)) || shops[0])?.status === 'active')} className="w-full rounded-full bg-[#2563EB] py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {editingSvc ? 'Save Service Update' : 'Submit Service'}
              </button>
            </form>

            <div className="space-y-3 xl:col-span-2">
              {services.length === 0 ? (
                <p className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">No services submitted yet.</p>
              ) : services.map((s) => (
                <div key={s.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
                  <div>
                    <div className="flex items-center gap-2"><span className="font-display font-bold">{s.name}</span><StatusBadge status={s.status} /></div>
                    <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{s.pricing} · {s.availability}</div>
                    {s.rejectionReason && <div className="mt-1 text-xs text-red-600">Rejected: {s.rejectionReason}</div>}
                  </div>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => { setEditingSvc(s); setSvcForm({ ...EMPTY_SVC, ...s }); }} className="rounded-full p-2 text-[#8B8B87] hover:text-[#2563EB]"><Pencil className="h-4 w-4" /></button>
                    <button type="button" onClick={async () => { await marketplaceApi.ownerDeleteService(s.id); setServices((prev) => prev.filter((x) => x.id !== s.id)); }} className="rounded-full p-2 text-[#8B8B87] hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Enquiries */}
        {tab === 'enquiries' && (
          <div className="space-y-3">
            {enquiries.length === 0 ? <p className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">No customer enquiries yet.</p> : enquiries.map((e) => (
              <div key={e.id} className="nn-card rounded-[20px] p-4">
                <div className="font-display text-sm font-bold">{e.customerName} → {e.businessName}</div>
                <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">{e.message}</p>
                {e.contactPhone && <div className="tnum mt-1 text-xs text-[#2563EB]">Phone: {e.contactPhone}</div>}
              </div>
            ))}
          </div>
        )}

        {/* Notifications */}
        {tab === 'notifications' && (
          <div className="space-y-3">
            {notifications.length === 0 ? <p className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">No notifications yet.</p> : notifications.map((n) => (
              <div key={n.id} className="nn-card flex items-start justify-between gap-3 rounded-[20px] p-4">
                <div>
                  <div className="font-display text-sm font-bold">{n.title}</div>
                  <p className="mt-0.5 text-xs text-[#5C5C58] dark:text-[#9095A2]">{n.body}</p>
                </div>
                {!n.read && (
                  <button type="button" onClick={async () => { await marketplaceApi.markNotificationRead(n.id); setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x))); }} className="rounded-full bg-[#2563EB]/10 px-3 py-1 text-[11px] font-semibold text-[#2563EB]">
                    Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Existing Claims */}
        {tab === 'claims' && (
          <div className="space-y-3">
            {claims.length === 0 ? (
              <p className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">No ownership claims submitted yet.</p>
            ) : claims.map((c) => (
              <div key={c.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
                <div>
                  <div className="font-display text-sm font-bold">{c.shopName}</div>
                  <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{c.verificationMethod?.replace(/_/g, ' ')} · Proof: {c.verificationProof}</div>
                </div>
                <StatusBadge status={c.status} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Shop Modal */}
      {editingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md">
          <form onSubmit={handleSaveShop} className="w-full max-w-md space-y-3 rounded-[24px] bg-white p-6 shadow-elevated dark:bg-[#141417]">
            <h3 className="font-display text-base font-bold">Edit {editingShop.name}</h3>
            <p className="text-[11px] text-[#8B8B87]">Changes to approved shops are queued for admin approval; previously approved info stays live.</p>
            <input placeholder="Address" value={shopEdit.address} onChange={(e) => setShopEdit({ ...shopEdit, address: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <input placeholder="Phone" value={shopEdit.phone} onChange={(e) => setShopEdit({ ...shopEdit, phone: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <input placeholder="Opening hours" value={shopEdit.openingHours} onChange={(e) => setShopEdit({ ...shopEdit, openingHours: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <input placeholder="Website" value={shopEdit.website} onChange={(e) => setShopEdit({ ...shopEdit, website: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <textarea rows={2} placeholder="Description" value={shopEdit.description} onChange={(e) => setShopEdit({ ...shopEdit, description: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingShop(null)} className="rounded-full border border-black/10 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-full bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white">Submit Changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }) {
  const s = (status || 'pending').toLowerCase();
  const styles =
    s === 'approved' || s === 'active'
      ? 'bg-emerald-50 text-emerald-700'
      : s === 'rejected' || s === 'suspended'
      ? 'bg-red-50 text-red-700'
      : s === 'draft'
      ? 'bg-slate-100 text-slate-600'
      : 'bg-amber-50 text-amber-700';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${styles}`}>
      {(s === 'approved' || s === 'active') && <CheckCircle2 className="h-3 w-3" />}
      {(s === 'rejected' || s === 'suspended') && <XCircle className="h-3 w-3" />}
      {s === 'pending' && <Clock className="h-3 w-3" />}
      {s}
    </span>
  );
}
