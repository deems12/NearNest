import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { CheckCircle2, AlertCircle, Loader2, ShieldCheck, Package, Wrench, Store, GitCompare, ScrollText } from 'lucide-react';
import { db } from '../firebase/config';
import { marketplaceApi } from '../services/marketplaceApi';

const SUBTABS = [
  { id: 'shops', label: 'Shop Approvals', icon: Store },
  { id: 'products', label: 'Product Approvals', icon: Package },
  { id: 'services', label: 'Service Approvals', icon: Wrench },
  { id: 'updates', label: 'Update Diffs', icon: GitCompare },
  { id: 'logs', label: 'Audit Logs', icon: ScrollText },
];

export default function MarketplaceAdminPanel() {
  const [sub, setSub] = useState('shops');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [overview, setOverview] = useState({});
  const [shops, setShops] = useState([]);
  const [products, setProducts] = useState([]);
  const [services, setServices] = useState([]);
  const [updateKind, setUpdateKind] = useState('business');
  const [updates, setUpdates] = useState([]);
  const [logs, setLogs] = useState([]);
  const [reasonDraft, setReasonDraft] = useState('');

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3200);
  };

  const loadCurrent = async (target = sub, kind = updateKind) => {
    setLoading(true);
    setError(null);
    try {
      const ov = await marketplaceApi.adminOverview();
      setOverview(ov);
      if (target === 'shops') {
        const res = await marketplaceApi.adminBusinesses();
        setShops(res.businesses || []);
      } else if (target === 'products') {
        const res = await marketplaceApi.adminProducts();
        setProducts(res.products || []);
      } else if (target === 'services') {
        const res = await marketplaceApi.adminServices();
        setServices(res.services || []);
      } else if (target === 'updates') {
        const res = await marketplaceApi.adminUpdates(kind);
        setUpdates(res.updates || []);
      } else if (target === 'logs') {
        const res = await marketplaceApi.adminLogs();
        setLogs(res.logs || []);
      }
    } catch (err) {
      if (!db) setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCurrent(sub, updateKind);
    if (!db) return undefined;
    const unsubShops = onSnapshot(collection(db, 'businesses'), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      setShops(list);
      setOverview((prev) => ({
        ...prev,
        pendingShops: list.filter((s) => s.status === 'pending').length,
        approvedShops: list.filter((s) => s.status === 'approved' || s.status === 'active').length,
      }));
    });
    const unsubProds = onSnapshot(collection(db, 'products'), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      setProducts(list);
      setOverview((prev) => ({
        ...prev,
        pendingProducts: list.filter((p) => p.status === 'pending').length,
      }));
    });
    const unsubSvcs = onSnapshot(collection(db, 'services'), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setServices(list);
      setOverview((prev) => ({
        ...prev,
        pendingServices: list.filter((s) => s.status === 'pending').length,
      }));
    });
    return () => {
      unsubShops();
      unsubProds();
      unsubSvcs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, updateKind]);

  const decideFirestoreFallback = async (colName, id, decision) => {
    const statusMap = { approve: 'approved', reject: 'rejected', suspend: 'suspended', restore: 'approved' };
    const nextStatus = statusMap[decision] || 'pending';
    const now = new Date().toISOString();
    await updateDoc(doc(db, colName, id), {
      status: nextStatus,
      approvalStatus: nextStatus,
      verified: nextStatus === 'approved',
      ...(decision === 'reject' && reasonDraft ? { rejectionReason: reasonDraft } : {}),
      updatedAt: now,
    });
  };

  const decideShop = async (id, decision) => {
    try {
      try {
        await marketplaceApi.adminDecideBusiness(id, decision, reasonDraft);
      } catch {
        if (!db) throw new Error('Unable to reach backend or Firestore');
        await decideFirestoreFallback('businesses', id, decision);
      }
      setReasonDraft('');
      flash(`Shop ${decision} complete & logged.`);
      loadCurrent('shops');
    } catch (err) {
      setError(err.message);
    }
  };

  const decideProduct = async (id, decision) => {
    try {
      try {
        await marketplaceApi.adminDecideProduct(id, decision, reasonDraft);
      } catch {
        if (!db) throw new Error('Unable to reach backend or Firestore');
        await decideFirestoreFallback('products', id, decision);
      }
      setReasonDraft('');
      flash(`Product ${decision} complete & logged.`);
      loadCurrent('products');
    } catch (err) {
      setError(err.message);
    }
  };

  const decideService = async (id, decision) => {
    try {
      try {
        await marketplaceApi.adminDecideService(id, decision, reasonDraft);
      } catch {
        if (!db) throw new Error('Unable to reach backend or Firestore');
        await decideFirestoreFallback('services', id, decision);
      }
      setReasonDraft('');
      flash(`Service ${decision} complete & logged.`);
      loadCurrent('services');
    } catch (err) {
      setError(err.message);
    }
  };

  const decideUpdate = async (id, decision) => {
    try {
      await marketplaceApi.adminDecideUpdate(updateKind, id, decision, reasonDraft);
      setReasonDraft('');
      flash(`Update ${decision}d & logged.`);
      loadCurrent('updates', updateKind);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Pending Shops', value: overview.pendingShops ?? 0, color: '#F59E0B' },
          { label: 'Approved Shops', value: overview.approvedShops ?? 0, color: '#14B8A6' },
          { label: 'Suspended Shops', value: overview.suspendedShops ?? 0, color: '#EF4444' },
          { label: 'Pending Products', value: overview.pendingProducts ?? 0, color: '#2563EB' },
          { label: 'Pending Services', value: overview.pendingServices ?? 0, color: '#4F46E5' },
          { label: 'Pending Updates', value: overview.pendingUpdates ?? 0, color: '#0EA5E9' },
        ].map((k) => (
          <div key={k.label} className="nn-card rounded-[18px] p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#8B8B87]">{k.label}</div>
            <div className="tnum mt-1 font-display text-2xl font-extrabold" style={{ color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {SUBTABS.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            onClick={() => setSub(id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
              sub === id ? 'bg-[#2563EB] text-white' : 'border border-black/[0.08] bg-white text-[#5C5C58] dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#9095A2]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* Shared rejection/info reason box */}
      {sub !== 'logs' && (
        <input
          value={reasonDraft}
          onChange={(e) => setReasonDraft(e.target.value)}
          placeholder="Optional note / rejection reason (attached when clicking Reject, Request Info, or Suspend)..."
          className="w-full max-w-2xl rounded-[12px] border border-black/[0.1] bg-white px-4 py-2 text-xs outline-none dark:border-white/[0.1] dark:bg-[#141417]"
        />
      )}

      {notice && <div className="flex items-center gap-2 rounded-[14px] bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> {notice}</div>}
      {error && <div className="flex items-center gap-2 rounded-[14px] bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700"><AlertCircle className="h-4 w-4" /> {error}</div>}
      {loading && <div className="flex items-center gap-2 text-xs text-[#5C5C58]"><Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" /> Loading...</div>}

      {sub === 'shops' && (
        <div className="space-y-3">
          {shops.length === 0 ? <p className="nn-card rounded-[20px] p-8 text-center text-sm text-[#5C5C58]">No shop registrations yet.</p> : shops.map((b) => (
            <div key={b.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
              <div>
                <div className="font-display text-sm font-bold">{b.name} <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] uppercase text-slate-700">{b.status}</span></div>
                <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{b.category} · {b.address} · Owner: {b.ownerEmail || b.ownerName || 'Admin'}</div>
                {b.verificationDocs?.length > 0 && <div className="text-[11px] text-[#2563EB]">Docs: {b.verificationDocs.join(', ')}</div>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => decideShop(b.id, 'approve')} className="rounded-full bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-white">Approve</button>
                <button type="button" onClick={() => decideShop(b.id, 'request_info')} className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">Request Info</button>
                <button type="button" onClick={() => decideShop(b.id, 'reject')} className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">Reject</button>
                {b.status === 'suspended' ? (
                  <button type="button" onClick={() => decideShop(b.id, 'restore')} className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">Restore</button>
                ) : (
                  <button type="button" onClick={() => decideShop(b.id, 'suspend')} className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">Suspend</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {sub === 'products' && (
        <div className="space-y-3">
          {products.length === 0 ? <p className="nn-card rounded-[20px] p-8 text-center text-sm text-[#5C5C58]">No products submitted yet.</p> : products.map((p) => (
            <div key={p.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
              <div>
                <div className="font-display text-sm font-bold">{p.name} <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] uppercase text-slate-700">{p.status}</span></div>
                <div className="tnum text-xs text-[#5C5C58] dark:text-[#9095A2]">₹{p.sellingPrice} (MRP ₹{p.originalPrice}) · Stock: {p.stock} · {p.category}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => decideProduct(p.id, 'approve')} className="rounded-full bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-white">Approve</button>
                <button type="button" onClick={() => decideProduct(p.id, 'reject')} className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">Reject</button>
                <button type="button" onClick={() => decideProduct(p.id, 'suspend')} className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">Suspend</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {sub === 'services' && (
        <div className="space-y-3">
          {services.length === 0 ? <p className="nn-card rounded-[20px] p-8 text-center text-sm text-[#5C5C58]">No services submitted yet.</p> : services.map((s) => (
            <div key={s.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
              <div>
                <div className="font-display text-sm font-bold">{s.name} <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] uppercase text-slate-700">{s.status}</span></div>
                <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{s.pricing} · {s.availability}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => decideService(s.id, 'approve')} className="rounded-full bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-white">Approve</button>
                <button type="button" onClick={() => decideService(s.id, 'reject')} className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">Reject</button>
                <button type="button" onClick={() => decideService(s.id, 'suspend')} className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">Suspend</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {sub === 'updates' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            {['business', 'product', 'service'].map((k) => (
              <button
                type="button"
                key={k}
                onClick={() => setUpdateKind(k)}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold capitalize ${updateKind === k ? 'bg-[#141416] text-white dark:bg-[#F4F4F5] dark:text-[#141416]' : 'bg-[#F7F7F5] text-[#5C5C58]'}`}
              >
                {k} updates
              </button>
            ))}
          </div>
          {updates.length === 0 ? <p className="nn-card rounded-[20px] p-8 text-center text-sm text-[#5C5C58]">No pending {updateKind} update requests.</p> : updates.map((u) => (
            <div key={u.id} className="nn-card space-y-3 rounded-[20px] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display text-sm font-bold">{u.entityName} ({u.status})</div>
                {u.status === 'pending' && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => decideUpdate(u.id, 'approve')} className="rounded-full bg-[#14B8A6] px-3 py-1 text-xs font-semibold text-white">Approve Update</button>
                    <button type="button" onClick={() => decideUpdate(u.id, 'reject')} className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">Reject</button>
                  </div>
                )}
              </div>
              <div className="grid gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-[12px] bg-red-50/60 p-3 dark:bg-red-500/10">
                  <div className="font-bold text-red-700 dark:text-red-300">Previously Approved</div>
                  <pre className="mt-1 overflow-x-auto font-mono text-[11px]">{JSON.stringify(u.previousData, null, 2)}</pre>
                </div>
                <div className="rounded-[12px] bg-emerald-50/60 p-3 dark:bg-emerald-500/10">
                  <div className="font-bold text-emerald-700 dark:text-emerald-300">Newly Submitted</div>
                  <pre className="mt-1 overflow-x-auto font-mono text-[11px]">{JSON.stringify(u.proposedData, null, 2)}</pre>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {sub === 'logs' && (
        <div className="space-y-2">
          {logs.length === 0 ? <p className="nn-card rounded-[20px] p-8 text-center text-sm text-[#5C5C58]">No admin actions recorded yet.</p> : logs.map((l) => (
            <div key={l.id} className="nn-card flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#14B8A6]" />
                <span><strong>{l.adminEmail || l.adminUid}</strong> · <code className="rounded bg-black/[0.06] px-1.5 py-0.5">{l.action}</code> on <strong>{l.entityName || l.entityId}</strong> ({l.entityType})</span>
              </div>
              <span className="tnum font-mono text-[10px] text-[#8B8B87]">{l.createdAt}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
