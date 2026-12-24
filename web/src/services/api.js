import { auth, isFirebaseConfigured } from '../firebase/config';
import { fsCore, isStaticNoBackendHost, withBackendFallback } from './firestoreFallback';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

async function getAuthHeaders() {
  const user = auth?.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

export async function apiRequest(path, options = {}) {
  if (isStaticNoBackendHost()) {
    const err = new Error('Static deployment mode (no FastAPI backend configured).');
    err.status = 404;
    throw err;
  }
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      detail = errBody.detail || errBody.message || detail;
    } catch {
      // ignore json parse failure
    }
    const err = new Error(detail);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export const api = {
  health: () =>
    withBackendFallback(
      () => apiRequest('/api/health'),
      () => ({ status: 'ok', service: 'NearNest Static Web', firebaseConfigured: isFirebaseConfigured, mapProvider: { type: 'openstreetmap', googleMapsApiKeyRequired: false } })
    ),
  categories: () => apiRequest('/api/categories'),
  nearby: ({ lat, lon, radius = 5, category = 'all', subcategory, sort = 'nearest', hasHours = false, limit = 60 }) => {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      radius: String(radius),
      category: category || 'all',
      sort,
      has_hours: String(Boolean(hasHours)),
      limit: String(limit),
    });
    if (subcategory) params.set('subcategory', subcategory);
    return apiRequest(`/api/nearby?${params.toString()}`);
  },
  search: ({ q, lat, lon, radius = 10, category, sort = 'nearest', limit = 50 }) => {
    const params = new URLSearchParams({ q, lat: String(lat), lon: String(lon), radius: String(radius), sort, limit: String(limit) });
    if (category && category !== 'all') params.set('category', category);
    return apiRequest(`/api/search?${params.toString()}`);
  },
  business: (id) => withBackendFallback(() => apiRequest(`/api/businesses/${encodeURIComponent(id)}`), () => fsCore.business(id)),
  geocode: (q, limit = 6) => apiRequest(`/api/geocode?q=${encodeURIComponent(q)}&limit=${limit}`),
  reverseGeocode: (lat, lon) => apiRequest(`/api/reverse-geocode?lat=${lat}&lon=${lon}`),
  directions: ({ startLat, startLon, endLat, endLon, profile = 'driving' }) =>
    apiRequest(
      `/api/directions?start_lat=${startLat}&start_lon=${startLon}&end_lat=${endLat}&end_lon=${endLon}&profile=${profile}`
    ),
  recommendations: (lat, lon, radius = 5) => apiRequest(`/api/recommendations?lat=${lat}&lon=${lon}&radius=${radius}`),
  askAssistant: ({ query, lat, lon, radiusKm }) =>
    apiRequest('/api/ai-assistant', {
      method: 'POST',
      body: JSON.stringify({ query, lat, lon, radiusKm }),
    }),
  createReview: (payload) => withBackendFallback(() => apiRequest('/api/reviews', { method: 'POST', body: JSON.stringify(payload) }), () => fsCore.createReview(payload)),
  updateReview: (id, payload) => withBackendFallback(() => apiRequest(`/api/reviews/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }), () => fsCore.updateReview(id, payload)),
  deleteReview: (id) => withBackendFallback(() => apiRequest(`/api/reviews/${id}`, { method: 'DELETE' }), () => fsCore.deleteReview(id)),
  listFavourites: (collection) =>
    withBackendFallback(
      () => apiRequest(`/api/favourites${collection ? `?collection=${encodeURIComponent(collection)}` : ''}`),
      () => fsCore.listFavourites(collection)
    ),
  addFavourite: (payload) => withBackendFallback(() => apiRequest('/api/favourites', { method: 'POST', body: JSON.stringify(payload) }), () => fsCore.addFavourite(payload)),
  removeFavourite: (id) => withBackendFallback(() => apiRequest(`/api/favourites/${encodeURIComponent(id)}`, { method: 'DELETE' }), () => fsCore.removeFavourite(id)),
  submitReport: (payload) => withBackendFallback(() => apiRequest('/api/reports', { method: 'POST', body: JSON.stringify(payload) }), () => fsCore.submitReport(payload)),
  // Admin
  adminAnalytics: () => withBackendFallback(() => apiRequest('/api/admin/analytics'), () => fsCore.adminAnalytics()),
  adminUsers: () => withBackendFallback(() => apiRequest('/api/admin/users'), () => fsCore.adminUsers()),
  adminBusinesses: () => withBackendFallback(() => apiRequest('/api/admin/businesses'), () => fsCore.adminBusinesses()),
  adminCreateBusiness: (payload) => withBackendFallback(() => apiRequest('/api/admin/businesses', { method: 'POST', body: JSON.stringify(payload) }), () => fsCore.adminCreateBusiness(payload)),
  adminUpdateBusiness: (id, payload) => withBackendFallback(() => apiRequest(`/api/admin/businesses/${id}`, { method: 'PUT', body: JSON.stringify(payload) }), () => fsCore.adminUpdateBusiness(id, payload)),
  adminDeleteBusiness: (id) => withBackendFallback(() => apiRequest(`/api/admin/businesses/${id}`, { method: 'DELETE' }), () => fsCore.adminDeleteBusiness(id)),
  adminReviews: () => withBackendFallback(() => apiRequest('/api/admin/reviews'), () => fsCore.adminReviews()),
  adminModerateReview: (id, status) => withBackendFallback(() => apiRequest(`/api/admin/reviews/${id}/status?status=${status}`, { method: 'PATCH' }), () => fsCore.adminModerateReview(id, status)),
  adminReports: () => withBackendFallback(() => apiRequest('/api/admin/reports'), () => fsCore.adminReports()),
  adminResolveReport: (id) => withBackendFallback(() => apiRequest(`/api/admin/reports/${id}/resolve`, { method: 'PATCH' }), () => fsCore.adminResolveReport(id)),
  adminGetSettings: () => withBackendFallback(() => apiRequest('/api/admin/settings'), () => fsCore.adminGetSettings()),
  adminSaveSettings: (payload) => withBackendFallback(() => apiRequest('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) }), () => fsCore.adminSaveSettings(payload)),
};
