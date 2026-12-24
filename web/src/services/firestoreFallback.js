/**
 * Direct Firebase Firestore fallback for static deployments (e.g., GitHub Pages)
 * when the FastAPI backend is not running.
 *
 * Uses the exact same Firestore collections and approval/visibility rules as
 * backend/app/services/marketplace_service.py and shop_discovery_service.py,
 * so the deployed GitHub Pages app has the same features as localhost.
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query as fsQuery,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../firebase/config';

export function isStaticNoBackendHost() {
  if (import.meta.env.VITE_API_BASE_URL) return false;
  if (typeof window === 'undefined') return false;
  return window.location.hostname.endsWith('.github.io');
}

export function shouldFallback(err) {
  if (!isFirebaseConfigured || !db) return false;
  if (!err?.status) return true; // network / CORS / offline
  return [404, 405, 502, 503].includes(err.status);
}

export async function withBackendFallback(apiCall, fallbackCall) {
  if (isStaticNoBackendHost() && isFirebaseConfigured && db) {
    return fallbackCall();
  }
  try {
    return await apiCall();
  } catch (err) {
    if (shouldFallback(err)) {
      return fallbackCall();
    }
    throw err;
  }
}

const nowIso = () => new Date().toISOString();

function requireUser() {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase is not configured.');
  }
  const user = auth?.currentUser;
  if (!user) throw new Error('Please sign in to continue.');
  return user;
}

export function isBusinessApproved(data = {}) {
  const status = String(data.status || '').toLowerCase();
  const approval = String(data.approvalStatus || '').toLowerCase();
  if (['suspended', 'pending', 'rejected', 'archived', 'deleted', 'draft'].includes(status)) return false;
  if (['pending', 'rejected', 'suspended', 'draft'].includes(approval)) return false;
  return status === 'approved' || (status === 'active' && (approval === 'approved' || approval === ''));
}

function isItemVisible(item = {}, biz) {
  return Boolean(biz && isBusinessApproved(biz) && String(item.status || '').toLowerCase() === 'approved');
}

async function isCurrentUserAdmin(uid) {
  if (!db || !uid) return false;
  try {
    const snap = await getDoc(doc(db, 'adminUsers', uid));
    return snap.exists() && snap.data()?.active !== false;
  } catch {
    return false;
  }
}

async function streamAll(colName, filterFn) {
  const snap = await getDocs(collection(db, colName));
  const rows = [];
  snap.forEach((d) => {
    const row = { id: d.id, ...d.data() };
    if (!filterFn || filterFn(row)) rows.push(row);
  });
  return rows;
}

async function streamWhere(colName, field, value) {
  const snap = await getDocs(fsQuery(collection(db, colName), where(field, '==', value)));
  const rows = [];
  snap.forEach((d) => rows.push({ id: d.id, ...d.data() }));
  return rows;
}

async function recalcBusinessRating(placeId) {
  if (!placeId?.startsWith('fs:') || !db) return;
  const cleanId = placeId.slice(3);
  try {
    const rows = await streamWhere('reviews', 'placeId', placeId);
    const activeRatings = rows
      .filter((r) => r.status !== 'removed' && Number.isFinite(Number(r.rating)))
      .map((r) => Number(r.rating));
    const avg = activeRatings.length
      ? Number((activeRatings.reduce((a, b) => a + b, 0) / activeRatings.length).toFixed(2))
      : null;
    await setDoc(doc(db, 'businesses', cleanId), { avgRating: avg, reviewCount: activeRatings.length }, { merge: true });
  } catch {
    // Non-admin reviewer cannot update business doc under strict rules; safe to skip
  }
}

function decisionFields(decision, reviewerUid, reason = '') {
  const ts = nowIso();
  if (decision === 'approve' || decision === 'restore') {
    return { status: 'approved', approvalStatus: 'approved', verified: true, approvedAt: ts, reviewerId: reviewerUid, rejectionReason: null, updatedAt: ts };
  }
  if (decision === 'reject') {
    return { status: 'rejected', approvalStatus: 'rejected', reviewerId: reviewerUid, rejectionReason: reason || 'Rejected by administrator.', updatedAt: ts };
  }
  if (decision === 'request_info') {
    return { status: 'pending', approvalStatus: 'needs_info', reviewerId: reviewerUid, rejectionReason: reason || 'Additional information requested.', updatedAt: ts };
  }
  if (decision === 'suspend') {
    return { status: 'suspended', approvalStatus: 'suspended', reviewerId: reviewerUid, rejectionReason: reason || 'Suspended by administrator.', updatedAt: ts };
  }
  throw new Error(`Unsupported decision: ${decision}`);
}

function buildDiffRevision(entityType, entityId, entityName, ownerUid, prev, updates) {
  const previousData = {};
  const proposedData = {};
  Object.entries(updates).forEach(([k, v]) => {
    if (prev[k] !== v) {
      previousData[k] = prev[k] ?? null;
      proposedData[k] = v;
    }
  });
  return {
    entityType,
    entityId,
    entityName,
    ownerUid,
    previousData,
    proposedData,
    status: 'pending',
    rejectionReason: null,
    reviewerId: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    approvedAt: null,
  };
}

// ---------------------------------------------------------------------------
// Core API fallbacks (reviews, favourites, reports, place detail, admin)
// ---------------------------------------------------------------------------
export const fsCore = {
  async business(placeId) {
    let business = null;
    if (placeId.startsWith('fs:')) {
      const snap = await getDoc(doc(db, 'businesses', placeId.slice(3)));
      if (snap.exists()) {
        const d = snap.data();
        business = { id: placeId, firestoreId: snap.id, source: 'verified_firestore', verified: true, ...d };
      }
    }
    const reviews = (await streamWhere('reviews', 'placeId', placeId))
      .filter((r) => r.status !== 'removed')
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    if (business && reviews.length && business.avgRating == null) {
      business.rating = Number((reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / reviews.length).toFixed(2));
      business.reviewCount = reviews.length;
    }
    if (!business) throw new Error('Place details unavailable offline.');
    return { business, reviews, attribution: 'Registered NearNest Shop' };
  },

  async createReview(payload) {
    const user = requireUser();
    const ts = nowIso();
    const data = {
      placeId: payload.placeId,
      placeName: payload.placeName,
      category: payload.category || null,
      rating: Math.max(1, Math.min(5, Math.round(Number(payload.rating)))),
      comment: String(payload.comment || '').trim(),
      imageUrls: payload.imageUrls || [],
      userId: user.uid,
      userName: user.displayName || (user.email ? user.email.split('@')[0] : 'NearNest User'),
      userEmail: user.email || '',
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
    };
    const ref = await addDoc(collection(db, 'reviews'), data);
    await recalcBusinessRating(payload.placeId);
    return { review: { id: ref.id, ...data } };
  },

  async updateReview(id, payload) {
    requireUser();
    const updates = { updatedAt: nowIso() };
    if (payload.rating != null) updates.rating = Math.max(1, Math.min(5, Math.round(Number(payload.rating))));
    if (payload.comment != null) updates.comment = String(payload.comment).trim();
    await updateDoc(doc(db, 'reviews', id), updates);
    return { id, updated: updates };
  },

  async deleteReview(id) {
    requireUser();
    await deleteDoc(doc(db, 'reviews', id));
    return { deleted: true, id };
  },

  async listFavourites(collectionName) {
    const user = requireUser();
    let rows = await streamWhere('favourites', 'userId', user.uid);
    if (collectionName) rows = rows.filter((r) => r.collection === collectionName);
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { favourites: rows, total: rows.length };
  },

  async addFavourite(payload) {
    const user = requireUser();
    const safeKey = String(payload.placeId).replace(/[:/]/g, '_');
    const docId = `${user.uid}__${safeKey}`;
    const data = {
      userId: user.uid,
      placeId: payload.placeId,
      name: payload.name,
      category: payload.category,
      subcategory: payload.subcategory || null,
      address: payload.address || null,
      lat: Number(payload.lat),
      lon: Number(payload.lon),
      collection: payload.collection || 'Saved Places',
      source: payload.source || 'openstreetmap',
      createdAt: nowIso(),
    };
    await setDoc(doc(db, 'favourites', docId), data, { merge: true });
    return { favourite: { id: docId, ...data } };
  },

  async removeFavourite(id) {
    requireUser();
    await deleteDoc(doc(db, 'favourites', id));
    return { deleted: true, id };
  },

  async submitReport(payload) {
    const user = requireUser();
    const data = {
      targetType: payload.targetType || 'incorrect_info',
      targetId: payload.targetId,
      targetName: payload.targetName || null,
      reason: payload.reason,
      details: payload.details || null,
      reportedBy: user.uid,
      reporterEmail: user.email || '',
      status: 'open',
      createdAt: nowIso(),
    };
    const ref = await addDoc(collection(db, 'reports'), data);
    return { report: { id: ref.id, ...data } };
  },

  // Admin
  async adminAnalytics() {
    const [users, businesses, reviews, reports, searches] = await Promise.all([
      streamAll('users').catch(() => []),
      streamAll('businesses').catch(() => []),
      streamAll('reviews').catch(() => []),
      streamAll('reports').catch(() => []),
      streamAll('searchHistory').catch(() => []),
    ]);
    const catCounts = {};
    businesses.forEach((b) => {
      const c = b.category || 'local_services';
      catCounts[c] = (catCounts[c] || 0) + 1;
    });
    return {
      totalUsers: users.length,
      totalBusinesses: businesses.length,
      verifiedBusinesses: businesses.filter(isBusinessApproved).length,
      totalReviews: reviews.length,
      openReports: reports.filter((r) => r.status !== 'resolved').length,
      totalSearches: searches.length,
      categoryBreakdown: catCounts,
    };
  },

  async adminUsers() {
    const rows = await streamAll('users');
    rows.sort((a, b) => String(a.email || '').localeCompare(String(b.email || '')));
    return { users: rows, total: rows.length };
  },

  async adminBusinesses() {
    const rows = await streamAll('businesses');
    return { businesses: rows, total: rows.length };
  },

  async adminCreateBusiness(payload) {
    const user = requireUser();
    const ts = nowIso();
    const data = {
      ...payload,
      status: 'approved',
      approvalStatus: 'approved',
      verified: true,
      avgRating: null,
      reviewCount: 0,
      createdBy: user.uid,
      createdAt: ts,
      updatedAt: ts,
    };
    const ref = await addDoc(collection(db, 'businesses'), data);
    return { business: { id: ref.id, ...data } };
  },

  async adminUpdateBusiness(id, payload) {
    const data = { ...payload, updatedAt: nowIso() };
    await setDoc(doc(db, 'businesses', id), data, { merge: true });
    return { id, business: data };
  },

  async adminDeleteBusiness(id) {
    await deleteDoc(doc(db, 'businesses', id));
    return { deleted: true, id };
  },

  async adminReviews() {
    const rows = await streamAll('reviews');
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { reviews: rows, total: rows.length };
  },

  async adminModerateReview(id, status) {
    const user = requireUser();
    await setDoc(doc(db, 'reviews', id), { status, moderatedBy: user.uid, moderatedAt: nowIso() }, { merge: true });
    return { id, status };
  },

  async adminReports() {
    const rows = await streamAll('reports');
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { reports: rows, total: rows.length };
  },

  async adminResolveReport(id) {
    const user = requireUser();
    await setDoc(doc(db, 'reports', id), { status: 'resolved', resolvedBy: user.uid, resolvedAt: nowIso() }, { merge: true });
    return { id, status: 'resolved' };
  },

  async adminGetSettings() {
    const snap = await getDoc(doc(db, 'appSettings', 'global'));
    return { settings: snap.exists() ? snap.data() : {} };
  },

  async adminSaveSettings(payload) {
    const user = requireUser();
    const data = { ...payload, updatedAt: nowIso(), updatedBy: user.uid };
    await setDoc(doc(db, 'appSettings', 'global'), data, { merge: true });
    return { settings: data };
  },
};

// ---------------------------------------------------------------------------
// Marketplace fallbacks (public, shop owner, admin)
// ---------------------------------------------------------------------------
export const fsMarketplace = {
  async shops({ category = 'all', q = '' } = {}) {
    const ql = q.trim().toLowerCase();
    const rows = await streamAll('businesses', (d) => {
      if (!isBusinessApproved(d)) return false;
      if (category && category !== 'all' && String(d.category || '').toLowerCase() !== category.toLowerCase()) return false;
      if (ql && !`${d.name || ''} ${d.description || ''} ${d.city || ''}`.toLowerCase().includes(ql)) return false;
      return true;
    });
    return { shops: rows.slice(0, 60), total: rows.length };
  },

  async _items(colName, { category = 'all', businessId, q = '' } = {}) {
    const approvedBiz = {};
    (await streamAll('businesses', isBusinessApproved)).forEach((b) => { approvedBiz[b.id] = b; });
    const ql = q.trim().toLowerCase();
    const rows = await streamAll(colName, (item) => {
      if (businessId && item.businessId !== businessId) return false;
      const parent = approvedBiz[item.businessId];
      if (!isItemVisible(item, parent)) return false;
      if (category && category !== 'all' && String(item.category || '').toLowerCase() !== category.toLowerCase()) return false;
      if (ql && !`${item.name || ''} ${item.description || ''} ${item.brand || ''} ${parent.name || ''}`.toLowerCase().includes(ql)) return false;
      item.businessName = parent.name;
      item.businessAddress = parent.address;
      item.businessLat = parent.lat;
      item.businessLon = parent.lon;
      return true;
    });
    return rows.slice(0, 80);
  },

  async products(opts = {}) {
    const items = await fsMarketplace._items('products', opts);
    return { products: items, total: items.length };
  },

  async services(opts = {}) {
    const items = await fsMarketplace._items('services', opts);
    return { services: items, total: items.length };
  },

  async submitEnquiry(payload) {
    const user = requireUser();
    const data = {
      ...payload,
      customerUid: user.uid,
      customerEmail: user.email || '',
      customerName: user.displayName || (user.email ? user.email.split('@')[0] : 'Customer'),
      status: 'new',
      createdAt: nowIso(),
    };
    const ref = await addDoc(collection(db, 'enquiries'), data);
    return { enquiry: { id: ref.id, ...data } };
  },

  async myRole() {
    const user = requireUser();
    if (await isCurrentUserAdmin(user.uid)) return { uid: user.uid, role: 'admin' };
    const owned = await streamWhere('businesses', 'ownerUid', user.uid).catch(() => []);
    if (owned.length > 0) return { uid: user.uid, role: 'shop_owner' };
    return { uid: user.uid, role: 'customer' };
  },

  async registerShopOwner(payload) {
    const user = requireUser();
    const ts = nowIso();
    const bizData = {
      name: payload.businessName,
      category: payload.category,
      description: payload.description || '',
      address: payload.address,
      city: payload.city,
      postalCode: payload.postalCode,
      lat: Number(payload.lat),
      lon: Number(payload.lon),
      phone: payload.phone,
      openingHours: payload.openingHours || null,
      logoUrl: payload.logoUrl || null,
      coverImageUrl: payload.coverImageUrl || null,
      photos: payload.photos || [],
      verificationDocs: payload.verificationDocs || [],
      ownerUid: user.uid,
      ownerName: payload.ownerName,
      ownerEmail: payload.email,
      status: 'pending',
      approvalStatus: 'pending',
      verified: false,
      temporarilyClosed: false,
      viewCount: 0,
      favouriteCount: 0,
      avgRating: null,
      reviewCount: 0,
      reviewerId: null,
      rejectionReason: null,
      approvedAt: null,
      createdAt: ts,
      updatedAt: ts,
    };
    const ref = await addDoc(collection(db, 'businesses'), bizData);
    await addDoc(collection(db, 'approvalRequests'), {
      entityType: 'business',
      entityId: ref.id,
      entityName: payload.businessName,
      ownerUid: user.uid,
      ownerEmail: payload.email,
      summary: `New shop registration: ${payload.businessName} (${payload.city})`,
      status: 'pending',
      createdAt: ts,
      updatedAt: ts,
    }).catch(() => {});
    const isAdmin = await isCurrentUserAdmin(user.uid);
    return { role: isAdmin ? 'admin' : 'shop_owner', business: { id: ref.id, ...bizData } };
  },

  async ownerOverview() {
    const user = requireUser();
    const [shops, products, services, enquiries] = await Promise.all([
      streamWhere('businesses', 'ownerUid', user.uid),
      streamWhere('products', 'ownerUid', user.uid),
      streamWhere('services', 'ownerUid', user.uid),
      streamWhere('enquiries', 'ownerUid', user.uid).catch(() => []),
    ]);
    return {
      stats: {
        totalShops: shops.length,
        totalProducts: products.length,
        approvedProducts: products.filter((p) => p.status === 'approved').length,
        pendingProducts: products.filter((p) => p.status === 'pending').length,
        rejectedProducts: products.filter((p) => p.status === 'rejected').length,
        totalServices: services.length,
        approvedServices: services.filter((s) => s.status === 'approved').length,
        totalShopViews: shops.reduce((s, x) => s + Number(x.viewCount || 0), 0),
        customerEnquiries: enquiries.length,
        favouriteCount: shops.reduce((s, x) => s + Number(x.favouriteCount || 0), 0),
      },
      shops,
    };
  },

  async ownerShops() {
    const user = requireUser();
    return { shops: await streamWhere('businesses', 'ownerUid', user.uid) };
  },

  async ownerUpdateShop(id, payload) {
    const user = requireUser();
    const snap = await getDoc(doc(db, 'businesses', id));
    if (!snap.exists()) throw new Error('Shop not found.');
    const existing = snap.data();
    const { resubmit, ...rest } = payload;
    const updates = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (isBusinessApproved(existing) && Object.keys(updates).some((k) => k !== 'temporarilyClosed')) {
      const rev = buildDiffRevision('business', id, existing.name || 'Shop', user.uid, existing, updates);
      const revRef = await addDoc(collection(db, 'businessUpdates'), rev);
      return { mode: 'pending_revision', revision: { id: revRef.id, ...rev } };
    }
    updates.updatedAt = nowIso();
    if (resubmit && existing.status === 'rejected') {
      updates.status = 'pending';
      updates.approvalStatus = 'pending';
      updates.rejectionReason = null;
    }
    await setDoc(doc(db, 'businesses', id), updates, { merge: true });
    return { mode: 'updated', updated: updates };
  },

  async ownerProducts() {
    const user = requireUser();
    const rows = await streamWhere('products', 'ownerUid', user.uid);
    rows.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return { products: rows };
  },

  async ownerCreateProduct(payload) {
    const user = requireUser();
    const ts = nowIso();
    const status = payload.saveAsDraft ? 'draft' : 'pending';
    const { saveAsDraft: _drop, ...rest } = payload;
    const data = { ...rest, ownerUid: user.uid, status, approvalStatus: status, reviewerId: null, rejectionReason: null, approvedAt: null, createdAt: ts, updatedAt: ts };
    const ref = await addDoc(collection(db, 'products'), data);
    if (status === 'pending') {
      await addDoc(collection(db, 'approvalRequests'), { entityType: 'product', entityId: ref.id, entityName: payload.name, ownerUid: user.uid, ownerEmail: user.email || '', summary: `New product: ${payload.name}`, status: 'pending', createdAt: ts, updatedAt: ts }).catch(() => {});
    }
    return { product: { id: ref.id, ...data } };
  },

  async ownerUpdateProduct(id, payload) {
    const user = requireUser();
    const snap = await getDoc(doc(db, 'products', id));
    if (!snap.exists()) throw new Error('Product not found.');
    const existing = snap.data();
    const { resubmit, ...rest } = payload;
    const updates = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (existing.status === 'approved') {
      const rev = buildDiffRevision('product', id, existing.name || 'Product', user.uid, existing, updates);
      const revRef = await addDoc(collection(db, 'productUpdates'), rev);
      return { mode: 'pending_revision', revision: { id: revRef.id, ...rev } };
    }
    updates.updatedAt = nowIso();
    if (resubmit || existing.status === 'rejected') {
      updates.status = 'pending';
      updates.approvalStatus = 'pending';
      updates.rejectionReason = null;
    }
    await setDoc(doc(db, 'products', id), updates, { merge: true });
    return { mode: 'updated', updated: updates };
  },

  async ownerDeleteProduct(id) {
    requireUser();
    await deleteDoc(doc(db, 'products', id));
    return { deleted: true, id };
  },

  async ownerServices() {
    const user = requireUser();
    const rows = await streamWhere('services', 'ownerUid', user.uid);
    rows.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return { services: rows };
  },

  async ownerCreateService(payload) {
    const user = requireUser();
    const ts = nowIso();
    const status = payload.saveAsDraft ? 'draft' : 'pending';
    const { saveAsDraft: _drop, ...rest } = payload;
    const data = { ...rest, ownerUid: user.uid, status, approvalStatus: status, reviewerId: null, rejectionReason: null, approvedAt: null, createdAt: ts, updatedAt: ts };
    const ref = await addDoc(collection(db, 'services'), data);
    if (status === 'pending') {
      await addDoc(collection(db, 'approvalRequests'), { entityType: 'service', entityId: ref.id, entityName: payload.name, ownerUid: user.uid, ownerEmail: user.email || '', summary: `New service: ${payload.name}`, status: 'pending', createdAt: ts, updatedAt: ts }).catch(() => {});
    }
    return { service: { id: ref.id, ...data } };
  },

  async ownerUpdateService(id, payload) {
    const user = requireUser();
    const snap = await getDoc(doc(db, 'services', id));
    if (!snap.exists()) throw new Error('Service not found.');
    const existing = snap.data();
    const { resubmit, ...rest } = payload;
    const updates = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (existing.status === 'approved') {
      const rev = buildDiffRevision('service', id, existing.name || 'Service', user.uid, existing, updates);
      const revRef = await addDoc(collection(db, 'serviceUpdates'), rev);
      return { mode: 'pending_revision', revision: { id: revRef.id, ...rev } };
    }
    updates.updatedAt = nowIso();
    if (resubmit || existing.status === 'rejected') {
      updates.status = 'pending';
      updates.approvalStatus = 'pending';
      updates.rejectionReason = null;
    }
    await setDoc(doc(db, 'services', id), updates, { merge: true });
    return { mode: 'updated', updated: updates };
  },

  async ownerDeleteService(id) {
    requireUser();
    await deleteDoc(doc(db, 'services', id));
    return { deleted: true, id };
  },

  async ownerEnquiries() {
    const user = requireUser();
    const rows = await streamWhere('enquiries', 'ownerUid', user.uid);
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { enquiries: rows };
  },

  async ownerNotifications() {
    const user = requireUser();
    const rows = await streamWhere('notifications', 'userId', user.uid);
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { notifications: rows };
  },

  async markNotificationRead(id) {
    await setDoc(doc(db, 'notifications', id), { read: true }, { merge: true }).catch(() => {});
    return { id, read: true };
  },

  async adminOverview() {
    const [biz, prods, svcs, bu, pu, su] = await Promise.all([
      streamAll('businesses'),
      streamAll('products'),
      streamAll('services'),
      streamAll('businessUpdates').catch(() => []),
      streamAll('productUpdates').catch(() => []),
      streamAll('serviceUpdates').catch(() => []),
    ]);
    return {
      pendingShops: biz.filter((b) => b.status === 'pending').length,
      approvedShops: biz.filter(isBusinessApproved).length,
      suspendedShops: biz.filter((b) => b.status === 'suspended').length,
      pendingProducts: prods.filter((p) => p.status === 'pending').length,
      pendingServices: svcs.filter((s) => s.status === 'pending').length,
      pendingUpdates: [...bu, ...pu, ...su].filter((x) => x.status === 'pending').length,
    };
  },

  async adminBusinesses() {
    const rows = await streamAll('businesses');
    rows.sort((a, b) => (a.status !== 'pending') - (b.status !== 'pending'));
    return { businesses: rows };
  },

  async adminProducts() {
    const rows = await streamAll('products');
    rows.sort((a, b) => (a.status !== 'pending') - (b.status !== 'pending'));
    return { products: rows };
  },

  async adminServices() {
    const rows = await streamAll('services');
    rows.sort((a, b) => (a.status !== 'pending') - (b.status !== 'pending'));
    return { services: rows };
  },

  async _adminDecide(colName, id, decision, reason) {
    const user = requireUser();
    const updates = decisionFields(decision, user.uid, reason);
    await setDoc(doc(db, colName, id), updates, { merge: true });
    return { id, updated: updates };
  },

  adminDecideBusiness: (id, decision, reason) => fsMarketplace._adminDecide('businesses', id, decision, reason),
  adminDecideProduct: (id, decision, reason) => fsMarketplace._adminDecide('products', id, decision, reason),
  adminDecideService: (id, decision, reason) => fsMarketplace._adminDecide('services', id, decision, reason),

  async adminUpdates(kind) {
    const map = { business: 'businessUpdates', product: 'productUpdates', service: 'serviceUpdates' };
    const rows = await streamAll(map[kind]);
    rows.sort((a, b) => (a.status !== 'pending') - (b.status !== 'pending'));
    return { updates: rows };
  },

  async adminDecideUpdate(kind, id, decision, reason = '') {
    const user = requireUser();
    const map = {
      business: ['businessUpdates', 'businesses'],
      product: ['productUpdates', 'products'],
      service: ['serviceUpdates', 'services'],
    };
    const [updCol, targetCol] = map[kind];
    const snap = await getDoc(doc(db, updCol, id));
    if (!snap.exists()) throw new Error('Update request not found.');
    const rev = snap.data();
    const ts = nowIso();
    if (decision === 'approve') {
      await setDoc(doc(db, targetCol, rev.entityId), { ...(rev.proposedData || {}), updatedAt: ts }, { merge: true });
      await setDoc(doc(db, updCol, id), { status: 'approved', reviewerId: user.uid, approvedAt: ts, updatedAt: ts }, { merge: true });
    } else {
      await setDoc(doc(db, updCol, id), { status: 'rejected', reviewerId: user.uid, rejectionReason: reason || 'Rejected by administrator.', updatedAt: ts }, { merge: true });
    }
    return { id, decision };
  },

  async adminLogs() {
    const rows = await streamAll('adminActivityLogs').catch(() => []);
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { logs: rows };
  },
};

// ---------------------------------------------------------------------------
// Nearby Shops Claim fallbacks
// ---------------------------------------------------------------------------
export const fsShops = {
  async submitClaim(payload) {
    const user = requireUser();
    const ts = nowIso();
    const data = {
      ...payload,
      ownerUid: user.uid,
      ownerEmail: user.email || '',
      ownerName: user.displayName || (user.email ? user.email.split('@')[0] : 'Shop Owner'),
      status: 'pending',
      adminNote: null,
      createdAt: ts,
      updatedAt: ts,
    };
    const ref = await addDoc(collection(db, 'businessClaims'), data);
    return { claim: { id: ref.id, ...data } };
  },

  async myClaims() {
    const user = requireUser();
    const rows = await streamWhere('businessClaims', 'ownerUid', user.uid);
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { claims: rows, total: rows.length };
  },

  async myOwnedBusinesses() {
    const user = requireUser();
    const rows = await streamWhere('businesses', 'ownerUid', user.uid);
    return { businesses: rows, total: rows.length };
  },

  async updateOwnedBusiness(id, payload) {
    const updates = { ...payload, updatedAt: nowIso() };
    await setDoc(doc(db, 'businesses', id), updates, { merge: true });
    return { id, updated: updates };
  },

  async adminListClaims() {
    const rows = await streamAll('businessClaims');
    rows.sort((a, b) => (a.status !== 'pending') - (b.status !== 'pending'));
    return { claims: rows, total: rows.length };
  },

  async adminReviewClaim(id, decision, adminNote = '') {
    const user = requireUser();
    const claimRef = doc(db, 'businessClaims', id);
    const snap = await getDoc(claimRef);
    if (!snap.exists()) throw new Error('Claim not found.');
    const claim = snap.data();
    const ts = nowIso();
    await setDoc(claimRef, { status: decision, adminNote, reviewedBy: user.uid, reviewedAt: ts, updatedAt: ts }, { merge: true });
    let businessId = null;
    if (decision === 'approved') {
      const bizRef = await addDoc(collection(db, 'businesses'), {
        name: claim.shopName,
        category: claim.category || 'local_services',
        subcategory: claim.subcategory || null,
        address: claim.address || '',
        lat: Number(claim.lat || 0),
        lon: Number(claim.lon || 0),
        phone: claim.phone || null,
        website: claim.website || null,
        openingHours: claim.openingHours || null,
        ownerUid: claim.ownerUid,
        ownerEmail: claim.ownerEmail || '',
        claimedOsmId: claim.osmId,
        verified: true,
        status: 'active',
        approvalStatus: 'approved',
        avgRating: null,
        reviewCount: 0,
        createdAt: ts,
        updatedAt: ts,
      });
      businessId = bizRef.id;
    }
    return { id, decision, businessId };
  },

  async adminSetBusinessStatus(id, status) {
    const user = requireUser();
    const approvalStatus = status === 'active' ? 'approved' : status;
    await setDoc(doc(db, 'businesses', id), { status, approvalStatus, updatedAt: nowIso(), moderatedBy: user.uid }, { merge: true });
    return { id, status, approvalStatus };
  },
};
