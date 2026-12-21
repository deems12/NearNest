/**
 * Additive client API helpers for NearNest multi-vendor marketplace,
 * shop-owner dashboard, products, services, revisions, enquiries, and admin approvals.
 */
import { apiRequest } from './api';

export const marketplaceApi = {
  // Public (approved-only)
  shops: ({ category = 'all', q = '' } = {}) => {
    const p = new URLSearchParams({ category });
    if (q.trim()) p.set('q', q.trim());
    return apiRequest(`/api/marketplace/shops?${p.toString()}`);
  },
  products: ({ category = 'all', businessId, q = '' } = {}) => {
    const p = new URLSearchParams({ category });
    if (businessId) p.set('business_id', businessId);
    if (q.trim()) p.set('q', q.trim());
    return apiRequest(`/api/marketplace/products?${p.toString()}`);
  },
  services: ({ category = 'all', businessId, q = '' } = {}) => {
    const p = new URLSearchParams({ category });
    if (businessId) p.set('business_id', businessId);
    if (q.trim()) p.set('q', q.trim());
    return apiRequest(`/api/marketplace/services?${p.toString()}`);
  },
  submitEnquiry: (payload) =>
    apiRequest('/api/marketplace/enquiries', { method: 'POST', body: JSON.stringify(payload) }),

  // Role & Shop Owner Registration
  myRole: () => apiRequest('/api/marketplace/me/role'),
  registerShopOwner: (payload) =>
    apiRequest('/api/marketplace/register-shop-owner', { method: 'POST', body: JSON.stringify(payload) }),

  // Shop Owner Dashboard
  ownerOverview: () => apiRequest('/api/marketplace/owner/overview'),
  ownerShops: () => apiRequest('/api/marketplace/owner/shops'),
  ownerUpdateShop: (id, payload) =>
    apiRequest(`/api/marketplace/owner/shops/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  ownerProducts: () => apiRequest('/api/marketplace/owner/products'),
  ownerCreateProduct: (payload) =>
    apiRequest('/api/marketplace/owner/products', { method: 'POST', body: JSON.stringify(payload) }),
  ownerUpdateProduct: (id, payload) =>
    apiRequest(`/api/marketplace/owner/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  ownerDeleteProduct: (id) =>
    apiRequest(`/api/marketplace/owner/products/${id}`, { method: 'DELETE' }),
  ownerServices: () => apiRequest('/api/marketplace/owner/services'),
  ownerCreateService: (payload) =>
    apiRequest('/api/marketplace/owner/services', { method: 'POST', body: JSON.stringify(payload) }),
  ownerUpdateService: (id, payload) =>
    apiRequest(`/api/marketplace/owner/services/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  ownerDeleteService: (id) =>
    apiRequest(`/api/marketplace/owner/services/${id}`, { method: 'DELETE' }),
  ownerEnquiries: () => apiRequest('/api/marketplace/owner/enquiries'),
  ownerNotifications: () => apiRequest('/api/marketplace/owner/notifications'),
  markNotificationRead: (id) =>
    apiRequest(`/api/marketplace/owner/notifications/${id}/read`, { method: 'PATCH' }),

  // Admin Approvals & Audit Logs
  adminOverview: () => apiRequest('/api/admin/marketplace/overview'),
  adminBusinesses: () => apiRequest('/api/admin/marketplace/businesses'),
  adminDecideBusiness: (id, decision, reason = '') =>
    apiRequest(`/api/admin/marketplace/businesses/${id}/decision`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, reason }),
    }),
  adminProducts: () => apiRequest('/api/admin/marketplace/products'),
  adminDecideProduct: (id, decision, reason = '') =>
    apiRequest(`/api/admin/marketplace/products/${id}/decision`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, reason }),
    }),
  adminServices: () => apiRequest('/api/admin/marketplace/services'),
  adminDecideService: (id, decision, reason = '') =>
    apiRequest(`/api/admin/marketplace/services/${id}/decision`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, reason }),
    }),
  adminUpdates: (kind) => apiRequest(`/api/admin/marketplace/updates/${kind}`),
  adminDecideUpdate: (kind, id, decision, reason = '') =>
    apiRequest(`/api/admin/marketplace/updates/${kind}/${id}/decision`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, reason }),
    }),
  adminLogs: () => apiRequest('/api/admin/marketplace/logs'),
};
