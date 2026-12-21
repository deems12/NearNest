import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  Users,
  Building2,
  FolderTree,
  MessageSquareWarning,
  Flag,
  Bell,
  Settings,
  ArrowLeft,
  Plus,
  Trash2,
  Pencil,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  BarChart3,
  Loader2,
  Store,
} from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../hooks/useAuth';
import { CATEGORIES } from '../data/categories';
import { api } from '../services/api';
import { shopsApi } from '../services/shopsApi';
import { SPRINGS } from '../components/MotionPrimitives';
import MarketplaceAdminPanel from './MarketplaceAdminPanel';

const TABS = [
  { id: 'overview', label: 'Analytics', icon: LayoutDashboard },
  { id: 'marketplace', label: 'Marketplace', icon: Store },
  { id: 'businesses', label: 'Businesses', icon: Building2 },
  { id: 'claims', label: 'Claims', icon: Store },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'categories', label: 'Categories', icon: FolderTree },
  { id: 'reviews', label: 'Reviews', icon: MessageSquareWarning },
  { id: 'reports', label: 'Reports', icon: Flag },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'App Settings', icon: Settings },
];

const EMPTY_BIZ = {
  name: '',
  category: 'healthcare',
  address: '',
  lat: '',
  lon: '',
  phone: '',
  website: '',
  openingHours: '',
  description: '',
  featured: false,
};

export default function AdminDashboard() {
  const { user, isAdmin, firebaseConfigured } = useAuth();
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const [analytics, setAnalytics] = useState(null);
  const [users, setUsers] = useState([]);
  const [businesses, setBusinesses] = useState([]);
  const [claims, setClaims] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [reports, setReports] = useState([]);
  const [queuedNotifs, setQueuedNotifs] = useState([]);
  const [appSettings, setAppSettings] = useState({
    tileProviderUrl: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    nominatimUrl: 'https://nominatim.openstreetmap.org',
    overpassUrl: 'https://overpass-api.de/api/interpreter',
    osrmUrl: 'https://router.project-osrm.org',
    defaultRadiusKm: 5,
    rateLimitPerMinute: 60,
  });

  const [bizForm, setBizForm] = useState(EMPTY_BIZ);
  const [editingBizId, setEditingBizId] = useState(null);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');

  useEffect(() => {
    if (!user || !isAdmin) return;
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        if (tab === 'overview') {
          const data = await api.adminAnalytics();
          if (active) setAnalytics(data);
        } else if (tab === 'users') {
          const data = await api.adminUsers();
          if (active) setUsers(data.users || []);
        } else if (tab === 'businesses') {
          const data = await api.adminBusinesses();
          if (active) setBusinesses(data.businesses || []);
        } else if (tab === 'claims') {
          const data = await shopsApi.adminListClaims();
          if (active) setClaims(data.claims || []);
        } else if (tab === 'reviews') {
          const data = await api.adminReviews();
          if (active) setReviews(data.reviews || []);
        } else if (tab === 'reports') {
          const data = await api.adminReports();
          if (active) setReports(data.reports || []);
        } else if (tab === 'settings') {
          const data = await api.adminGetSettings();
          if (active && data.settings && Object.keys(data.settings).length) {
            setAppSettings((prev) => ({ ...prev, ...data.settings }));
          }
        }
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
  }, [tab, user, isAdmin]);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleSaveBusiness = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        ...bizForm,
        lat: Number(bizForm.lat),
        lon: Number(bizForm.lon),
        verified: true,
      };
      if (editingBizId) {
        const res = await api.adminUpdateBusiness(editingBizId, payload);
        setBusinesses((prev) =>
          prev.map((b) => (b.id === editingBizId ? { ...b, ...res.business, id: editingBizId } : b))
        );
        setEditingBizId(null);
        flash('Verified business updated!');
      } else {
        const res = await api.adminCreateBusiness(payload);
        setBusinesses((prev) => [res.business, ...prev]);
        flash('Verified business added to Firestore with geohash index!');
      }
      setBizForm(EMPTY_BIZ);
    } catch (err) {
      setError(err.message);
    }
  };

  const startEditBusiness = (b) => {
    setEditingBizId(b.id);
    setBizForm({
      name: b.name || '',
      category: b.category || 'healthcare',
      address: b.address || '',
      lat: b.lat ?? '',
      lon: b.lon ?? '',
      phone: b.phone || '',
      website: b.website || '',
      openingHours: b.openingHours || '',
      description: b.description || '',
      featured: Boolean(b.featured),
    });
  };

  const handleDeleteBusiness = async (id) => {
    try {
      await api.adminDeleteBusiness(id);
      setBusinesses((prev) => prev.filter((b) => b.id !== id));
      if (editingBizId === id) {
        setEditingBizId(null);
        setBizForm(EMPTY_BIZ);
      }
      flash('Business deleted.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReviewClaim = async (claimId, decision) => {
    try {
      await shopsApi.adminReviewClaim(claimId, decision);
      setClaims((prev) => prev.map((c) => (c.id === claimId ? { ...c, status: decision } : c)));
      flash(decision === 'approved' ? 'Claim approved and linked as Registered NearNest Shop!' : 'Claim rejected.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSetBusinessStatus = async (bizId, status) => {
    try {
      await shopsApi.adminSetBusinessStatus(bizId, status);
      setBusinesses((prev) => prev.map((b) => (b.id === bizId ? { ...b, status, approvalStatus: status === 'active' ? 'approved' : status } : b)));
      flash(`Business marked as ${status}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleModerateReview = async (id, status) => {
    try {
      await api.adminModerateReview(id, status);
      setReviews((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      flash(`Review marked as ${status}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleResolveReport = async (id) => {
    try {
      await api.adminResolveReport(id);
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status: 'resolved' } : r)));
      flash('Report resolved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleQueueNotification = (e) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim()) return;
    setQueuedNotifs((prev) => [
      { id: Date.now(), title: notifTitle.trim(), body: notifBody.trim(), at: new Date().toLocaleTimeString() },
      ...prev,
    ]);
    setNotifTitle('');
    setNotifBody('');
    flash('Notification queued for FCM dispatch.');
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.adminSaveSettings(appSettings);
      flash('Application settings saved to Firestore.');
    } catch (err) {
      setError(err.message);
    }
  };

  if (!user || !isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F5] px-4 dark:bg-[#09090B]">
        <div className="nn-card w-full max-w-md rounded-[28px] p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-[16px] bg-[#141416] text-[#14B8A6]">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="font-display text-xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
            NearNest Admin Console
          </h1>
          <p className="mt-2 text-sm text-[#5C5C58] dark:text-[#9095A2]">
            {!firebaseConfigured
              ? 'Configure Firebase Auth & Admin SDK (.env) and add your UID to adminUsers to access moderation & analytics.'
              : !user
              ? 'Please sign in with an authorized admin account to continue.'
              : 'Your account does not currently have admin privileges in Firestore adminUsers.'}
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              to="/auth"
              className="rounded-full bg-[#2563EB] py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Sign In as Admin
            </Link>
            <Link
              to="/"
              className="rounded-full border border-black/[0.1] py-2.5 text-sm font-semibold text-[#5C5C58] hover:bg-black/[0.03] dark:border-white/[0.12] dark:text-[#9095A2]"
            >
              Return to NearNest Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F7F7F5] dark:bg-[#09090B]">
      {/* Neutral Studio Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-white/[0.08] bg-[#141417] p-4 text-[#9095A2] lg:flex">
        <div className="px-2 py-2">
          <Logo light compact />
          <div className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#14B8A6]">
            Admin Console
          </div>
        </div>

        <nav className="mt-6 flex-1 space-y-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              onClick={() => setTab(id)}
              className={`relative flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-sm font-semibold transition-colors ${
                tab === id ? 'text-white' : 'text-[#9095A2] hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              {tab === id && (
                <motion.span
                  layoutId="admin-nav-pill"
                  transition={SPRINGS.settle}
                  className="absolute inset-0 rounded-[12px] bg-[#2563EB]"
                />
              )}
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </nav>

        <Link
          to="/dashboard"
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Main App
        </Link>
      </aside>

      {/* Main */}
      <div className="flex-1 overflow-x-hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] bg-white px-6 py-4 dark:border-white/[0.08] dark:bg-[#0F0F12]">
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
              {TABS.find((t) => t.id === tab)?.label}
            </h1>
            <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">Signed in as {user.email}</p>
          </div>
          <div className="flex flex-wrap gap-1.5 lg:hidden">
            {TABS.map(({ id, label }) => (
              <button
                type="button"
                key={id}
                onClick={() => setTab(id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  tab === id ? 'bg-[#2563EB] text-white' : 'bg-[#F7F7F5] text-[#5C5C58] dark:bg-[#1C1C20] dark:text-[#9095A2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        <main className="p-6">
          {notice && (
            <div className="mb-4 flex items-center gap-2 rounded-[14px] bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> {notice}
            </div>
          )}
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-[14px] bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:bg-red-500/15 dark:text-red-300">
              <AlertCircle className="h-4 w-4" /> {error}
            </div>
          )}
          {loading && (
            <div className="mb-4 flex items-center gap-2 text-xs text-[#5C5C58]">
              <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" /> Loading live Firestore data...
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Total Users', value: analytics?.totalUsers ?? 0, color: '#2563EB' },
                  { label: 'Verified Businesses', value: analytics?.totalBusinesses ?? 0, color: '#14B8A6' },
                  { label: 'Total Searches', value: analytics?.totalSearches ?? 0, color: '#4F46E5' },
                  { label: 'Open Reports', value: analytics?.openReports ?? 0, color: '#E11D48' },
                ].map((stat) => (
                  <div key={stat.label} className="nn-card rounded-[22px] p-5">
                    <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#8B8B87]">
                      {stat.label}
                    </div>
                    <div className="tnum mt-2 font-display text-3xl font-extrabold" style={{ color: stat.color }}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="nn-card rounded-[24px] p-6">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-[#2563EB]" />
                  <h2 className="font-display text-base font-bold">Popular Categories</h2>
                </div>
                {(analytics?.popularCategories || []).length === 0 ? (
                  <p className="mt-3 text-sm text-[#5C5C58] dark:text-[#9095A2]">
                    Search activity will populate category metrics here automatically.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {analytics.popularCategories.map((c) => (
                      <div key={c.category}>
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="capitalize">{c.category}</span>
                          <span className="tnum font-mono">{c.count} searches</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                          <div
                            className="h-full rounded-full bg-[#2563EB]"
                            style={{ width: `${Math.min(100, (c.count / Math.max(1, analytics.popularCategories[0].count)) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'marketplace' && <MarketplaceAdminPanel />}

          {tab === 'businesses' && (
            <div className="grid gap-6 xl:grid-cols-3">
              <form onSubmit={handleSaveBusiness} className="nn-card space-y-3 rounded-[24px] p-5">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-display text-base font-bold">
                    <Plus className="h-4 w-4 text-[#14B8A6]" />
                    {editingBizId ? 'Edit Verified Business' : 'Add Verified Business'}
                  </h2>
                  {editingBizId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBizId(null);
                        setBizForm(EMPTY_BIZ);
                      }}
                      className="text-xs font-semibold text-[#5C5C58]"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <input required placeholder="Business Name" value={bizForm.name} onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <select value={bizForm.category} onChange={(e) => setBizForm({ ...bizForm, category: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]">
                  {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input required placeholder="Full Address" value={bizForm.address} onChange={(e) => setBizForm({ ...bizForm, address: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <div className="grid grid-cols-2 gap-2">
                  <input required type="number" step="any" placeholder="Latitude" value={bizForm.lat} onChange={(e) => setBizForm({ ...bizForm, lat: e.target.value })} className="tnum rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                  <input required type="number" step="any" placeholder="Longitude" value={bizForm.lon} onChange={(e) => setBizForm({ ...bizForm, lon: e.target.value })} className="tnum rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                </div>
                <input placeholder="Phone" value={bizForm.phone} onChange={(e) => setBizForm({ ...bizForm, phone: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <input placeholder="Website (https://...)" value={bizForm.website} onChange={(e) => setBizForm({ ...bizForm, website: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <input placeholder="Opening Hours (e.g. Mo-Su 09:00-21:00)" value={bizForm.openingHours} onChange={(e) => setBizForm({ ...bizForm, openingHours: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <textarea rows={2} placeholder="Description" value={bizForm.description} onChange={(e) => setBizForm({ ...bizForm, description: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input type="checkbox" checked={bizForm.featured} onChange={(e) => setBizForm({ ...bizForm, featured: e.target.checked })} />
                  Mark as Featured Local Business
                </label>
                <button type="submit" className="w-full rounded-full bg-[#2563EB] py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]">
                  {editingBizId ? 'Update Verified Business' : 'Save Verified Business'}
                </button>
              </form>

              <div className="space-y-3 xl:col-span-2">
                {businesses.length === 0 ? (
                  <div className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58] dark:text-[#9095A2]">
                    No manually verified businesses yet. Use the form to add real local businesses.
                  </div>
                ) : (
                  businesses.map((b) => (
                    <div key={b.id} className="nn-card flex items-center justify-between gap-3 rounded-[20px] p-4">
                      <div>
                        <div className="font-display font-bold text-[#141416] dark:text-[#F4F4F5]">{b.name}</div>
                        <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{b.category} · {b.address}</div>
                        <div className="font-mono text-[11px] text-[#14B8A6]">Geohash: {b.geohash} · Status: {b.status || 'active'}</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {b.status === 'suspended' || b.status === 'pending' ? (
                          <button type="button" onClick={() => handleSetBusinessStatus(b.id, 'active')} className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                            Approve
                          </button>
                        ) : (
                          <button type="button" onClick={() => handleSetBusinessStatus(b.id, 'suspended')} className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">
                            Suspend
                          </button>
                        )}
                        <button type="button" onClick={() => startEditBusiness(b)} className="rounded-full p-2 text-[#8B8B87] hover:bg-black/[0.05] hover:text-[#2563EB]" title="Edit business" aria-label="Edit business">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => handleDeleteBusiness(b.id)} className="rounded-full p-2 text-[#8B8B87] hover:bg-red-50 hover:text-red-600" title="Delete business" aria-label="Delete business">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'claims' && (
            <div className="space-y-3">
              {claims.length === 0 ? (
                <p className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">
                  No ownership claims awaiting review.
                </p>
              ) : (
                claims.map((c) => (
                  <div key={c.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
                    <div>
                      <div className="font-display text-sm font-bold">{c.shopName}</div>
                      <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">
                        Claimed by {c.ownerName || c.ownerEmail} ({c.ownerPhone}) · {c.verificationMethod?.replace(/_/g, ' ')}
                      </div>
                      <div className="mt-0.5 text-xs text-[#2563EB]">Proof: {c.verificationProof}</div>
                      <div className="font-mono text-[10px] text-[#8B8B87]">OSM Ref: {c.osmId} · Status: {c.status}</div>
                    </div>
                    {c.status === 'pending' ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleReviewClaim(c.id, 'approved')}
                          className="rounded-full bg-[#14B8A6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0D9488]"
                        >
                          Approve &amp; Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewClaim(c.id, 'rejected')}
                          className="rounded-full bg-red-50 px-4 py-1.5 text-xs font-semibold text-red-700"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                          c.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {c.status}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'users' && (
            <div className="nn-card overflow-x-auto rounded-[24px]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-black/[0.06] bg-[#F7F7F5] text-xs uppercase text-[#5C5C58] dark:border-white/[0.08] dark:bg-[#1C1C20] dark:text-[#9095A2]">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {users.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-[#5C5C58]">No users found yet.</td></tr>
                  ) : users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-medium">{u.displayName || '—'}</td>
                      <td className="px-4 py-3 text-[#5C5C58] dark:text-[#9095A2]">{u.email || u.phoneNumber || '—'}</td>
                      <td className="px-4 py-3"><span className="rounded-full bg-[#2563EB]/10 px-2.5 py-0.5 text-xs font-semibold text-[#2563EB]">{u.role || 'user'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'categories' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CATEGORIES.map((c) => (
                <div key={c.id} className="nn-card rounded-[22px] p-5">
                  <div className="text-xl">{c.emoji}</div>
                  <div className="mt-2 font-display font-bold">{c.name}</div>
                  <p className="tnum mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">
                    {c.subcategories.length} subcategories mapped to OSM tags
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === 'reviews' && (
            <div className="space-y-3">
              {reviews.length === 0 ? (
                <p className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">No reviews to moderate.</p>
              ) : reviews.map((r) => (
                <div key={r.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
                  <div>
                    <div className="text-sm font-bold">{r.placeName} — {r.rating}★</div>
                    <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">By {r.userName}: {r.comment}</p>
                    <span className="mt-1 inline-block rounded-full bg-[#F7F7F5] px-2 py-0.5 text-[10px] font-semibold uppercase dark:bg-[#1C1C20]">{r.status || 'active'}</span>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => handleModerateReview(r.id, 'active')} className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">Approve</button>
                    <button type="button" onClick={() => handleModerateReview(r.id, 'flagged')} className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">Flag</button>
                    <button type="button" onClick={() => handleModerateReview(r.id, 'removed')} className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">Remove</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'reports' && (
            <div className="space-y-3">
              {reports.length === 0 ? (
                <p className="nn-card rounded-[24px] p-8 text-center text-sm text-[#5C5C58]">No reports submitted yet.</p>
              ) : reports.map((rep) => (
                <div key={rep.id} className="nn-card flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4">
                  <div>
                    <div className="text-sm font-bold">{rep.targetName || rep.targetId} — {rep.reason}</div>
                    <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">{rep.details || 'No extra details provided.'}</p>
                  </div>
                  {rep.status === 'resolved' ? (
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Resolved</span>
                  ) : (
                    <button type="button" onClick={() => handleResolveReport(rep.id)} className="rounded-full bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white">Mark Resolved</button>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'notifications' && (
            <div className="max-w-xl space-y-5">
              <form onSubmit={handleQueueNotification} className="nn-card space-y-3 rounded-[24px] p-6">
                <h2 className="font-display text-base font-bold">Broadcast Announcement (FCM)</h2>
                <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">Queue push notifications for Firebase Cloud Messaging dispatch.</p>
                <input required value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} placeholder="Notification Title" className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <textarea required value={notifBody} onChange={(e) => setNotifBody(e.target.value)} rows={3} placeholder="Message body..." className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                <button type="submit" className="rounded-full bg-[#14B8A6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0D9488]">
                  Queue Notification
                </button>
              </form>
              {queuedNotifs.length > 0 && (
                <div className="space-y-2">
                  {queuedNotifs.map((n) => (
                    <div key={n.id} className="nn-card rounded-[16px] p-4">
                      <div className="flex justify-between text-xs">
                        <span className="font-bold">{n.title}</span>
                        <span className="tnum font-mono text-[#8B8B87]">{n.at}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="nn-card max-w-2xl space-y-4 rounded-[24px] p-6">
              <h2 className="font-display text-base font-bold">OpenStreetMap Provider &amp; App Settings</h2>
              <div>
                <label className="text-xs font-semibold text-[#5C5C58]">Tile Server URL</label>
                <input value={appSettings.tileProviderUrl} onChange={(e) => setAppSettings({ ...appSettings, tileProviderUrl: e.target.value })} className="mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#5C5C58]">Nominatim URL</label>
                <input value={appSettings.nominatimUrl} onChange={(e) => setAppSettings({ ...appSettings, nominatimUrl: e.target.value })} className="mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#5C5C58]">Overpass API URL</label>
                <input value={appSettings.overpassUrl} onChange={(e) => setAppSettings({ ...appSettings, overpassUrl: e.target.value })} className="mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#5C5C58]">OSRM Routing URL</label>
                <input value={appSettings.osrmUrl} onChange={(e) => setAppSettings({ ...appSettings, osrmUrl: e.target.value })} className="mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#5C5C58]">Default Radius (km)</label>
                  <input type="number" min={1} max={20} value={appSettings.defaultRadiusKm} onChange={(e) => setAppSettings({ ...appSettings, defaultRadiusKm: Number(e.target.value) })} className="tnum mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#5C5C58]">Rate Limit (req/min)</label>
                  <input type="number" min={10} max={600} value={appSettings.rateLimitPerMinute} onChange={(e) => setAppSettings({ ...appSettings, rateLimitPerMinute: Number(e.target.value) })} className="tnum mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm dark:border-white/[0.1] dark:bg-[#1C1C20]" />
                </div>
              </div>
              <button type="submit" className="rounded-full bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]">
                Save Settings
              </button>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
