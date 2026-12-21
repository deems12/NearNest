import { auth } from '../firebase/config';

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
  health: () => apiRequest('/api/health'),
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
  business: (id) => apiRequest(`/api/businesses/${encodeURIComponent(id)}`),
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
  createReview: (payload) => apiRequest('/api/reviews', { method: 'POST', body: JSON.stringify(payload) }),
  updateReview: (id, payload) => apiRequest(`/api/reviews/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteReview: (id) => apiRequest(`/api/reviews/${id}`, { method: 'DELETE' }),
  listFavourites: (collection) =>
    apiRequest(`/api/favourites${collection ? `?collection=${encodeURIComponent(collection)}` : ''}`),
  addFavourite: (payload) => apiRequest('/api/favourites', { method: 'POST', body: JSON.stringify(payload) }),
  removeFavourite: (id) => apiRequest(`/api/favourites/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  submitReport: (payload) => apiRequest('/api/reports', { method: 'POST', body: JSON.stringify(payload) }),
  // Admin
  adminAnalytics: () => apiRequest('/api/admin/analytics'),
  adminUsers: () => apiRequest('/api/admin/users'),
  adminBusinesses: () => apiRequest('/api/admin/businesses'),
  adminCreateBusiness: (payload) => apiRequest('/api/admin/businesses', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateBusiness: (id, payload) => apiRequest(`/api/admin/businesses/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  adminDeleteBusiness: (id) => apiRequest(`/api/admin/businesses/${id}`, { method: 'DELETE' }),
  adminReviews: () => apiRequest('/api/admin/reviews'),
  adminModerateReview: (id, status) => apiRequest(`/api/admin/reviews/${id}/status?status=${status}`, { method: 'PATCH' }),
  adminReports: () => apiRequest('/api/admin/reports'),
  adminResolveReport: (id) => apiRequest(`/api/admin/reports/${id}/resolve`, { method: 'PATCH' }),
  adminGetSettings: () => apiRequest('/api/admin/settings'),
  adminSaveSettings: (payload) => apiRequest('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) }),
};
