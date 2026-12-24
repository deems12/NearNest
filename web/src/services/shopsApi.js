/**
 * Additive client service for automatic nearby shop discovery, ownership claims,
 * seller dashboard management, and admin claim review.
 *
 * Uses FastAPI backend first, with a direct Overpass API fallback that respects
 * caching and throttling and enforces OpenStreetMap attribution.
 */
import { apiRequest } from './api';
import { fetchNearbyPlaces, haversineKm, MAP_CONFIG } from '../maps/mapProvider';
import { fsShops, withBackendFallback } from './firestoreFallback';

const SHOP_CACHE = new Map();
const LAST_FETCH_TS = { overpass: 0 };

function buildDirectQuery(lat, lon, radiusKm, category) {
  const rMeters = Math.round(Math.min(Math.max(radiusKm, 0.5), 20) * 1000);
  const tagPairs = {
    all: [
      ['shop', 'convenience'],
      ['shop', 'supermarket'],
      ['shop', 'clothes'],
      ['shop', 'mobile_phone'],
      ['shop', 'electronics'],
      ['amenity', 'restaurant'],
      ['tourism', 'hotel'],
      ['amenity', 'pharmacy'],
      ['amenity', 'hospital'],
      ['amenity', 'clinic'],
      ['amenity', 'fuel'],
      ['amenity', 'atm'],
      ['amenity', 'bank'],
      ['shop', 'car_repair'],
    ],
    clothing: [['shop', 'clothes'], ['shop', 'boutique'], ['shop', 'shoes'], ['shop', 'tailor']],
    other_shops: [['shop', 'hardware'], ['shop', 'stationery'], ['shop', 'hairdresser'], ['shop', 'books'], ['shop', 'optician'], ['shop', 'furniture']],
  };
  const pairs = tagPairs[category] || tagPairs.all;
  const clauses = pairs
    .map(([k, v]) => `nwr["${k}"="${v}"](around:${rMeters},${lat.toFixed(6)},${lon.toFixed(6)});`)
    .join('\n');
  return `[out:json][timeout:20];(${clauses});out center tags 80;`;
}

export async function discoverNearbyShops({
  lat,
  lon,
  radius = 5,
  category = 'all',
  subcategory,
  q = '',
  sort = 'nearest',
  listingType = 'all',
  refresh = false,
  limit = 80,
}) {
  const cacheKey = `${Number(lat).toFixed(3)}:${Number(lon).toFixed(3)}:${radius}:${category}:${subcategory || ''}:${q.trim().toLowerCase()}:${sort}:${listingType}`;
  if (!refresh) {
    const hit = SHOP_CACHE.get(cacheKey);
    if (hit && Date.now() - hit.t < 180000) {
      return { ...hit.v, cached: true };
    }
  }

  try {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      radius: String(radius),
      category: category || 'all',
      sort,
      listing_type: listingType,
      refresh: String(Boolean(refresh)),
      limit: String(limit),
    });
    if (subcategory) params.set('subcategory', subcategory);
    if (q.trim()) params.set('q', q.trim());
    const data = await apiRequest(`/api/shops/discover?${params.toString()}`);
    SHOP_CACHE.set(cacheKey, { v: data, t: Date.now() });
    return data;
  } catch {
    // Respect outbound throttle before calling public Overpass directly
    const waitMs = 1100 - (Date.now() - LAST_FETCH_TS.overpass);
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
    LAST_FETCH_TS.overpass = Date.now();

    let rawPlaces = [];
    let warnings = ['Loaded live shops directly from OpenStreetMap Overpass API (backend offline).'];

    if (category === 'clothing' || category === 'other_shops' || category === 'all') {
      try {
        const ql = buildDirectQuery(lat, lon, radius, category);
        const resp = await fetch(MAP_CONFIG.overpassUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(ql)}`,
        });
        if (!resp.ok) throw new Error('Overpass busy');
        const json = await resp.json();
        const seen = new Set();
        rawPlaces = (json.elements || [])
          .map((el) => {
            const tags = el.tags || {};
            const elLat = el.lat ?? el.center?.lat;
            const elLon = el.lon ?? el.center?.lon;
            if (elLat == null || elLon == null) return null;
            const name = tags.name || tags['name:en'] || tags.brand || tags.operator;
            if (!name) return null;
            const id = `osm:${el.type}:${el.id}`;
            if (seen.has(id)) return null;
            seen.add(id);
            const rawCat = tags.amenity || tags.shop || tags.tourism || tags.craft || 'local_business';
            return {
              id,
              osmType: el.type,
              osmId: el.id,
              claimedOsmId: id,
              source: 'openstreetmap',
              registrationStatus: 'discovered',
              verified: false,
              canClaim: true,
              name,
              category: tags.amenity === 'hospital' || tags.amenity === 'clinic' || tags.amenity === 'pharmacy'
                ? 'healthcare'
                : tags.amenity === 'restaurant' || tags.tourism === 'hotel'
                ? 'food'
                : tags.amenity === 'atm' || tags.amenity === 'bank'
                ? 'banking'
                : tags.amenity === 'fuel'
                ? 'transportation'
                : tags.shop === 'car_repair'
                ? 'local_services'
                : 'shopping',
              categoryLabel: rawCat.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
              lat: Number(elLat),
              lon: Number(elLon),
              distanceKm: haversineKm(lat, lon, Number(elLat), Number(elLon)),
              address: [tags['addr:housenumber'], tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(Boolean).join(', ') || null,
              phone: tags.phone || tags['contact:phone'] || null,
              website: tags.website || tags['contact:website'] || null,
              openingHours: tags.opening_hours || null,
              attribution: '© OpenStreetMap contributors',
            };
          })
          .filter(Boolean);
      } catch {
        const fb = await fetchNearbyPlaces({ lat, lon, radius, category: 'all', limit });
        rawPlaces = (fb.places || []).map((p) => ({
          ...p,
          registrationStatus: p.source === 'verified_firestore' ? 'registered' : 'discovered',
          canClaim: p.source !== 'verified_firestore',
          claimedOsmId: p.id,
        }));
      }
    } else {
      const fb = await fetchNearbyPlaces({ lat, lon, radius, category, subcategory, limit });
      rawPlaces = (fb.places || []).map((p) => ({
        ...p,
        registrationStatus: p.source === 'verified_firestore' ? 'registered' : 'discovered',
        canClaim: p.source !== 'verified_firestore',
        claimedOsmId: p.id,
      }));
    }

    const qLower = q.trim().toLowerCase();
    let shops = qLower
      ? rawPlaces.filter(
          (s) =>
            s.name.toLowerCase().includes(qLower) ||
            (s.categoryLabel || '').toLowerCase().includes(qLower) ||
            (s.address || '').toLowerCase().includes(qLower)
        )
      : rawPlaces;

    if (listingType === 'discovered') shops = shops.filter((s) => s.registrationStatus === 'discovered');
    if (listingType === 'registered') shops = shops.filter((s) => s.registrationStatus === 'registered');

    if (sort === 'name') shops.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'registered') {
      shops.sort((a, b) => (a.registrationStatus !== 'registered') - (b.registrationStatus !== 'registered') || (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    } else {
      shops.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    }

    const result = {
      shops: shops.slice(0, limit),
      counts: {
        total: shops.length,
        shown: Math.min(shops.length, limit),
        discovered: shops.filter((s) => s.registrationStatus === 'discovered').length,
        registered: shops.filter((s) => s.registrationStatus === 'registered').length,
        duplicatesMerged: 0,
      },
      lat,
      lon,
      radiusKm: radius,
      cached: false,
      refreshedAt: new Date().toISOString(),
      attribution: '© OpenStreetMap contributors',
      warnings,
    };
    SHOP_CACHE.set(cacheKey, { v: result, t: Date.now() });
    return result;
  }
}

export const shopsApi = {
  submitClaim: (payload) => withBackendFallback(() => apiRequest('/api/shops/claims', { method: 'POST', body: JSON.stringify(payload) }), () => fsShops.submitClaim(payload)),
  myClaims: () => withBackendFallback(() => apiRequest('/api/shops/claims/mine'), () => fsShops.myClaims()),
  myOwnedBusinesses: () => withBackendFallback(() => apiRequest('/api/shops/owner/businesses'), () => fsShops.myOwnedBusinesses()),
  updateOwnedBusiness: (id, payload) => withBackendFallback(() => apiRequest(`/api/shops/owner/businesses/${id}`, { method: 'PUT', body: JSON.stringify(payload) }), () => fsShops.updateOwnedBusiness(id, payload)),
  adminListClaims: () => withBackendFallback(() => apiRequest('/api/admin/claims'), () => fsShops.adminListClaims()),
  adminReviewClaim: (id, decision, adminNote = '') =>
    withBackendFallback(
      () => apiRequest(`/api/admin/claims/${id}/review`, { method: 'PATCH', body: JSON.stringify({ decision, adminNote }) }),
      () => fsShops.adminReviewClaim(id, decision, adminNote)
    ),
  adminSetBusinessStatus: (id, status) =>
    withBackendFallback(
      () => apiRequest(`/api/admin/businesses/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
      () => fsShops.adminSetBusinessStatus(id, status)
    ),
};
