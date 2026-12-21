/**
 * Reusable OpenStreetMap map service layer for NearNest.
 *
 * Uses FastAPI backend first (for centralized caching, throttling, and Firestore merge).
 * Falls back gracefully to configurable public OSM endpoints (Nominatim / Overpass / OSRM)
 * with client-side caching when the backend is unavailable.
 *
 * NO Google Maps API key is required or used.
 */
import { CATEGORIES } from '../data/categories';
import { api } from '../services/api';

export const MAP_CONFIG = {
  tileUrl: import.meta.env.VITE_OSM_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  tileAttribution:
    import.meta.env.VITE_OSM_TILE_ATTRIBUTION ||
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
  nominatimUrl: import.meta.env.VITE_NOMINATIM_URL || 'https://nominatim.openstreetmap.org',
  overpassUrl: import.meta.env.VITE_OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
  osrmUrl: import.meta.env.VITE_OSRM_URL || 'https://router.project-osrm.org',
};

const _clientCache = new Map();
function getCache(key, ttlMs = 180000) {
  const entry = _clientCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.t > ttlMs) {
    _clientCache.delete(key);
    return null;
  }
  return entry.v;
}
function setCache(key, v) {
  _clientCache.set(key, { v, t: Date.now() });
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371.0088;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))).toFixed(2));
}

function inferCategory(tags = {}) {
  for (const cat of CATEGORIES) {
    for (const sub of cat.subcategories) {
      for (const pair of sub.osmTags) {
        if (tags[pair.key] === pair.value) {
          return { category: cat.id, categoryLabel: cat.name, subcategory: sub.id, subcategoryLabel: sub.name };
        }
      }
    }
  }
  return { category: 'local_services', categoryLabel: 'Local Services', subcategory: 'local_services', subcategoryLabel: 'Place' };
}

function formatOsmAddress(tags = {}) {
  const parts = [];
  if (tags['addr:housenumber'] && tags['addr:street']) parts.push(`${tags['addr:housenumber']} ${tags['addr:street']}`);
  else if (tags['addr:street']) parts.push(tags['addr:street']);
  else if (tags['addr:full']) parts.push(tags['addr:full']);
  ['addr:suburb', 'addr:neighbourhood', 'addr:city', 'addr:state', 'addr:postcode'].forEach((k) => {
    if (tags[k] && !parts.includes(tags[k])) parts.push(tags[k]);
  });
  return parts.length ? parts.join(', ') : null;
}

function tagsForCategory(category, subcategory) {
  if (subcategory) {
    for (const cat of CATEGORIES) {
      const sub = cat.subcategories.find((s) => s.id === subcategory);
      if (sub) return sub.osmTags;
    }
  }
  if (category && category !== 'all') {
    const cat = CATEGORIES.find((c) => c.id === category);
    if (cat) return cat.subcategories.flatMap((s) => s.osmTags);
  }
  return [
    { key: 'amenity', value: 'hospital' },
    { key: 'amenity', value: 'pharmacy' },
    { key: 'amenity', value: 'restaurant' },
    { key: 'amenity', value: 'cafe' },
    { key: 'amenity', value: 'atm' },
    { key: 'amenity', value: 'bank' },
    { key: 'amenity', value: 'fuel' },
    { key: 'amenity', value: 'police' },
    { key: 'shop', value: 'supermarket' },
  ];
}

export async function fetchNearbyPlaces(params) {
  const key = `nearby:${JSON.stringify({ ...params, lat: Number(params.lat).toFixed(3), lon: Number(params.lon).toFixed(3) })}`;
  const cached = getCache(key, 120000);
  if (cached) return { ...cached, cached: true };

  try {
    const res = await api.nearby(params);
    setCache(key, res);
    return res;
  } catch {
    // Direct Overpass API fallback when FastAPI backend isn't running
    const { lat, lon, radius = 5, category = 'all', subcategory, limit = 50 } = params;
    const osmTags = tagsForCategory(category, subcategory);
    const radiusMeters = Math.round(Math.min(Math.max(radius, 0.5), 20) * 1000);
    const clauses = osmTags
      .map(({ key: k, value: v }) => `nwr["${k}"="${v}"](around:${radiusMeters},${lat.toFixed(6)},${lon.toFixed(6)});`)
      .join('\n');
    const ql = `[out:json][timeout:20];(${clauses});out center tags ${limit};`;

    const resp = await fetch(MAP_CONFIG.overpassUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(ql)}`,
    });
    if (!resp.ok) throw new Error('OpenStreetMap Overpass API is temporarily busy. Please try again.');
    const data = await resp.json();
    const seen = new Set();
    const places = [];
    for (const el of data.elements || []) {
      const tags = el.tags || {};
      const elLat = el.lat ?? el.center?.lat;
      const elLon = el.lon ?? el.center?.lon;
      if (elLat == null || elLon == null) continue;
      const meta = inferCategory(tags);
      const name = tags.name || tags['name:en'] || tags.brand || tags.operator || (['atm', 'fuel', 'parking', 'charging_station'].includes(tags.amenity) ? meta.subcategoryLabel : null);
      if (!name) continue;
      const id = `osm:${el.type}:${el.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      places.push({
        id,
        osmType: el.type,
        osmId: el.id,
        source: 'openstreetmap',
        verified: false,
        name,
        ...meta,
        lat: Number(elLat),
        lon: Number(elLon),
        distanceKm: haversineKm(lat, lon, Number(elLat), Number(elLon)),
        address: formatOsmAddress(tags),
        phone: tags.phone || tags['contact:phone'] || null,
        website: tags.website || tags['contact:website'] || null,
        openingHours: tags.opening_hours || null,
        cuisine: tags.cuisine || null,
        operator: tags.operator || tags.brand || null,
        wheelchair: tags.wheelchair || null,
        rating: null,
        reviewCount: 0,
        photos: [],
        attribution: '© OpenStreetMap contributors',
      });
    }
    places.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    const result = {
      places: places.slice(0, limit),
      total: places.length,
      lat,
      lon,
      radiusKm: radius,
      category,
      source: 'openstreetmap-direct',
      attribution: '© OpenStreetMap contributors',
      warnings: ['Loaded directly from Overpass API (FastAPI backend offline).'],
    };
    setCache(key, result);
    return result;
  }
}

export async function geocodeAddress(query, limit = 6) {
  if (!query || query.trim().length < 2) return [];
  const key = `geo:${query.trim().toLowerCase()}:${limit}`;
  const cached = getCache(key, 600000);
  if (cached) return cached;

  try {
    const res = await api.geocode(query, limit);
    setCache(key, res);
    return res;
  } catch {
    const url = `${MAP_CONFIG.nominatimUrl}/search?format=jsonv2&addressdetails=1&limit=${limit}&q=${encodeURIComponent(query)}`;
    const resp = await fetch(url);
    if (!resp.ok) return [];
    const rows = await resp.json();
    const mapped = rows.map((r) => ({
      displayName: r.display_name,
      lat: Number(r.lat),
      lon: Number(r.lon),
      type: r.type,
      category: r.category,
      address: r.address || {},
    }));
    setCache(key, mapped);
    return mapped;
  }
}

export async function reverseGeocodeCoords(lat, lon) {
  const key = `rev:${lat.toFixed(4)}:${lon.toFixed(4)}`;
  const cached = getCache(key, 600000);
  if (cached) return cached;

  try {
    const res = await api.reverseGeocode(lat, lon);
    setCache(key, res);
    return res;
  } catch {
    const url = `${MAP_CONFIG.nominatimUrl}/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lon}`;
    const resp = await fetch(url);
    if (!resp.ok) {
      return { lat, lon, displayName: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, shortAddress: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, address: {} };
    }
    const r = await resp.json();
    const a = r.address || {};
    const shortParts = [a.neighbourhood, a.suburb, a.road, a.city || a.town || a.village, a.state].filter(Boolean).slice(0, 3);
    const result = {
      lat,
      lon,
      displayName: r.display_name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      shortAddress: shortParts.join(', ') || r.display_name?.split(',')[0] || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      address: a,
    };
    setCache(key, result);
    return result;
  }
}

export async function fetchRouteDirections({ startLat, startLon, endLat, endLon, profile = 'driving' }) {
  try {
    return await api.directions({ startLat, startLon, endLat, endLon, profile });
  } catch {
    const pMap = { driving: 'driving', walking: 'foot', cycling: 'bike' };
    const url = `${MAP_CONFIG.osrmUrl}/route/v1/${pMap[profile] || 'driving'}/${startLon},${startLat};${endLon},${endLat}?overview=full&geometries=geojson&steps=true`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Unable to fetch route from OSRM.');
    const data = await resp.json();
    const route = data.routes?.[0];
    if (!route) throw new Error('No route found between these points.');
    const distanceKm = Number((route.distance / 1000).toFixed(2));
    let durationMinutes = Number((route.duration / 60).toFixed(1));
    const warnings = [];
    if (profile === 'walking') {
      durationMinutes = Number(((distanceKm / 4.8) * 60).toFixed(1));
      warnings.push('Walking duration estimated at ~4.8 km/h pace.');
    } else if (profile === 'cycling') {
      durationMinutes = Number(((distanceKm / 14.0) * 60).toFixed(1));
      warnings.push('Cycling duration estimated at ~14 km/h pace.');
    }
    const geometry = (route.geometry?.coordinates || []).map(([lon, lat]) => [lat, lon]);
    const steps = (route.legs?.[0]?.steps || []).map((s) => ({
      instruction: s.maneuver?.type === 'arrive' ? 'Arrive at destination' : `${(s.maneuver?.type || 'Continue').replace(/_/g, ' ')} on ${s.name || 'road'}`,
      distanceMeters: s.distance,
      durationSeconds: s.duration,
      name: s.name || null,
    }));
    return {
      profile,
      distanceKm,
      durationMinutes,
      geometry,
      steps,
      attribution: 'Route via OSRM · © OpenStreetMap contributors',
      warnings,
    };
  }
}
