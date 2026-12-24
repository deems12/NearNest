/**
 * Additive client API helpers for NearNest multi-vendor marketplace,
 * shop-owner dashboard, products, services, revisions, enquiries, and admin approvals.
 * Automatically falls back to direct Firestore when FastAPI backend is absent (e.g. GitHub Pages).
 */
import { apiRequest } from './api';
import { fsMarketplace, withBackendFallback } from './firestoreFallback';

export const marketplaceApi = {
  // Public (approved-only)
  shops: ({ category = 'all', q = '' } = {}) => {
    const p = new URLSearchParams({ category });
    if (q.trim()) p.set('q', q.trim());
    return withBackendFallback(
      () => apiRequest(`/api/marketplace/shops?${p.toString()}`),
      () => fsMarketplace.shops({ category, q })
    );
  },
  products: ({ category = 'all', businessId, q = '' } = {}) => {
    const p = new URLSearchParams({ category });
    if (businessId) p.set('business_id', businessId);
    if (q.trim()) p.set('q', q.trim());
    return withBackendFallback(
      () => apiRequest(`/api/marketplace/products?${p.toString()}`),
      () => fsMarketplace.products({ category, businessId, q })
    );
  },
  services: ({ category = 'all', businessId, q = '' } = {}) => {
    const p = new URLSearchParams({ category });
    if (businessId) p.set('business_id', businessId);
    if (q.trim()) p.set('q', q.trim());
    return withBackendFallback(
      () => apiRequest(`/api/marketplace/services?${p.toString()}`),
      () => fsMarketplace.services({ category, businessId, q })
    );
  },
  submitEnquiry: (payload) =>
    withBackendFallback(
      () => apiRequest('/api/marketplace/enquiries', { method: 'POST', body: JSON.stringify(payload) }),
      () => fsMarketplace.submitEnquiry(payload)
    ),

  // Role & Shop Owner Registration
  myRole: () => withBackendFallback(() => apiRequest('/api/marketplace/me/role'), () => fsMarketplace.myRole()),
  registerShopOwner: (payload) =>
    withBackendFallback(
      () => apiRequest('/api/marketplace/register-shop-owner', { method: 'POST', body: JSON.stringify(payload) }),
      () => fsMarketplace.registerShopOwner(payload)
    ),

  // Shop Owner Dashboard
  ownerOverview: () => withBackendFallback(() => apiRequest('/api/marketplace/owner/overview'), () => fsMarketplace.ownerOverview()),
  ownerShops: () => withBackendFallback(() => apiRequest('/api/marketplace/owner/shops'), () => fsMarketplace.ownerShops()),
  ownerUpdateShop: (id, payload) =>
    withBackendFallback(
      () => apiRequest(`/api/marketplace/owner/shops/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
      () => fsMarketplace.ownerUpdateShop(id, payload)
    ),
  ownerProducts: () => withBackendFallback(() => apiRequest('/api/marketplace/owner/products'), () => fsMarketplace.ownerProducts()),
  ownerCreateProduct: (payload) =>
    withBackendFallback(
      () => apiRequest('/api/marketplace/owner/products', { method: 'POST', body: JSON.stringify(payload) }),
      () => fsMarketplace.ownerCreateProduct(payload)
    ),
  ownerUpdateProduct: (id, payload) =>
    withBackendFallback(
      () => apiRequest(`/api/marketplace/owner/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
      () => fsMarketplace.ownerUpdateProduct(id, payload)
    ),
  ownerDeleteProduct: (id) =>
    withBackendFallback(
      () => apiRequest(`/api/marketplace/owner/products/${id}`, { method: 'DELETE' }),
      () => fsMarketplace.ownerDeleteProduct(id)
    ),
  ownerServices: () => withBackendFallback(() => apiRequest('/api/marketplace/owner/services'), () => fsMarketplace.ownerServices()),
  ownerCreateService: (payload) =>
    withBackendFallback(
      () => apiRequest('/api/marketplace/owner/services', { method: 'POST', body: JSON.stringify(payload) }),
      () => fsMarketplace.ownerCreateService(payload)
    ),
  ownerUpdateService: (id, payload) =>
    withBackendFallback(
      () => apiRequest(`/api/marketplace/owner/services/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
      () => fsMarketplace.ownerUpdateService(id, payload)
    ),
  ownerDeleteService: (id) =>
    withBackendFallback(
      () => apiRequest(`/api/marketplace/owner/services/${id}`, { method: 'DELETE' }),
      () => fsMarketplace.ownerDeleteService(id)
    ),
  ownerEnquiries: () => withBackendFallback(() => apiRequest('/api/marketplace/owner/enquiries'), () => fsMarketplace.ownerEnquiries()),
  ownerNotifications: () => withBackendFallback(() => apiRequest('/api/marketplace/owner/notifications'), () => fsMarketplace.ownerNotifications()),
  markNotificationRead: (id) =>
    withBackendFallback(
      () => apiRequest(`/api/marketplace/owner/notifications/${id}/read`, { method: 'PATCH' }),
      () => fsMarketplace.markNotificationRead(id)
    ),

  // Admin Approvals & Audit Logs
  adminOverview: () => withBackendFallback(() => apiRequest('/api/admin/marketplace/overview'), () => fsMarketplace.adminOverview()),
  adminBusinesses: () => withBackendFallback(() => apiRequest('/api/admin/marketplace/businesses'), () => fsMarketplace.adminBusinesses()),
  adminDecideBusiness: (id, decision, reason = '') =>
    withBackendFallback(
      () => apiRequest(`/api/admin/marketplace/businesses/${id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason }),
      }),
      () => fsMarketplace.adminDecideBusiness(id, decision, reason)
    ),
  adminProducts: () => withBackendFallback(() => apiRequest('/api/admin/marketplace/products'), () => fsMarketplace.adminProducts()),
  adminDecideProduct: (id, decision, reason = '') =>
    withBackendFallback(
      () => apiRequest(`/api/admin/marketplace/products/${id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason }),
      }),
      () => fsMarketplace.adminDecideProduct(id, decision, reason)
    ),
  adminServices: () => withBackendFallback(() => apiRequest('/api/admin/marketplace/services'), () => fsMarketplace.adminServices()),
  adminDecideService: (id, decision, reason = '') =>
    withBackendFallback(
      () => apiRequest(`/api/admin/marketplace/services/${id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason }),
      }),
      () => fsMarketplace.adminDecideService(id, decision, reason)
    ),
  adminUpdates: (kind) => withBackendFallback(() => apiRequest(`/api/admin/marketplace/updates/${kind}`), () => fsMarketplace.adminUpdates(kind)),
  adminDecideUpdate: (kind, id, decision, reason = '') =>
    withBackendFallback(
      () => apiRequest(`/api/admin/marketplace/updates/${kind}/${id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason }),
      }),
      () => fsMarketplace.adminDecideUpdate(kind, id, decision, reason)
    ),
  adminLogs: () => withBackendFallback(() => apiRequest('/api/admin/marketplace/logs'), () => fsMarketplace.adminLogs()),
};
