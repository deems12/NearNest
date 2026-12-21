import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BadgeCheck,
  Clock,
  Globe,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  Store,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { useLocationContext } from '../hooks/useLocation';
import { discoverNearbyShops } from '../services/shopsApi';
import { haversineKm } from '../maps/mapProvider';
import NearNestMap from '../components/NearNestMap';
import ClaimBusinessModal from '../components/ClaimBusinessModal';
import { LivePulseDot, ShimmerPlaceCard, SPRINGS } from '../components/MotionPrimitives';

const SHOP_CATEGORIES = [
  { id: 'all', label: 'All Shops' },
  { id: 'shopping', label: 'Grocery & Retail' },
  { id: 'clothing', label: 'Clothing Stores' },
  { id: 'food', label: 'Restaurants & Hotels' },
  { id: 'healthcare', label: 'Hospitals & Medical' },
  { id: 'banking', label: 'ATMs & Banks' },
  { id: 'transportation', label: 'Petrol & Transit' },
  { id: 'local_services', label: 'Mobile & Repair' },
  { id: 'other_shops', label: 'Other Local Businesses' },
];

export default function NearbyShopsPage({ onOpenLocationPicker }) {
  const { location, hasResolvedLocation, radiusKm, setRadiusKm, detectGPS, detecting, isLiveTracking, geoError } =
    useLocationContext();

  const [category, setCategory] = useState('all');
  const [listingType, setListingType] = useState('all'); // 'all' | 'discovered' | 'registered'
  const [sort, setSort] = useState('nearest');
  const [searchText, setSearchText] = useState('');
  const [viewMode, setViewMode] = useState('split'); // 'split' | 'map' | 'list'

  const [shops, setShops] = useState([]);
  const [counts, setCounts] = useState({ total: 0, discovered: 0, registered: 0, duplicatesMerged: 0 });
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const [error, setError] = useState(null);
  const [activeShop, setActiveShop] = useState(null);
  const [claimShop, setClaimShop] = useState(null);

  const lastAutoRefreshCoordRef = useRef({ lat: null, lon: null });

  const loadShops = useCallback(
    async (manualRefresh = false) => {
      if (!hasResolvedLocation) {
        setLoading(true);
        return;
      }
      if (manualRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await discoverNearbyShops({
          lat: location.lat,
          lon: location.lon,
          radius: radiusKm,
          category,
          q: searchText,
          sort,
          listingType,
          refresh: manualRefresh,
          limit: 80,
        });
        setShops(res.shops || []);
        setCounts(res.counts || { total: 0, discovered: 0, registered: 0, duplicatesMerged: 0 });
        setWarnings(res.warnings || []);
        setLastRefreshed(res.refreshedAt ? new Date(res.refreshedAt).toLocaleTimeString() : new Date().toLocaleTimeString());
        lastAutoRefreshCoordRef.current = { lat: location.lat, lon: location.lon };
      } catch (err) {
        setError(err.message || 'Unable to discover nearby shops right now.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [hasResolvedLocation, location.lat, location.lon, radiusKm, category, searchText, sort, listingType]
  );

  // Automatically fetch/refresh whenever location changes meaningfully (>150 m) or filters change
  useEffect(() => {
    if (!hasResolvedLocation) return;
    const prev = lastAutoRefreshCoordRef.current;
    const movedKm =
      prev.lat != null && prev.lon != null ? haversineKm(prev.lat, prev.lon, location.lat, location.lon) : Infinity;
    if (movedKm > 0.15 || prev.lat === null) {
      loadShops(false);
    }
  }, [hasResolvedLocation, location.lat, location.lon, loadShops]);

  // Trigger refresh when filters/search/sort change explicitly
  useEffect(() => {
    if (!hasResolvedLocation) return;
    const t = setTimeout(() => loadShops(false), 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, listingType, sort, radiusKm, searchText]);

  const showOrFallback = (val) => (val && String(val).trim() ? val : 'Not available');

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Header Banner */}
      <div className="nn-card rounded-[28px] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">
              <LivePulseDot color={isLiveTracking ? '#14B8A6' : '#2563EB'} />
              <span>Automatic Real-World Shop Discovery</span>
              {lastRefreshed && (
                <span className="tnum rounded-full bg-[#F7F7F5] px-2.5 py-0.5 font-mono text-[10px] dark:bg-[#1C1C20]">
                  Updated {lastRefreshed}
                </span>
              )}
            </div>
            <h1 className="mt-1.5 font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
              Nearby Shops Around {location.label}
            </h1>
            <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">
              Shows all real shops from OpenStreetMap even without registration — plus admin-approved NearNest shops with zero duplicates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadShops(true)}
              disabled={refreshing || loading || !hasResolvedLocation}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#141416] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#2563EB] disabled:opacity-50 dark:bg-[#2563EB]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Refreshing...' : 'Refresh Shops'}
            </button>

            <button
              type="button"
              onClick={() => detectGPS(false)}
              disabled={detecting}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#14B8A6] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0D9488] disabled:opacity-60"
            >
              {detecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />}
              {isLiveTracking ? 'Live GPS' : 'Use GPS'}
            </button>

            <button
              type="button"
              onClick={onOpenLocationPicker}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] px-4 py-2 text-xs font-semibold hover:border-[#2563EB] dark:border-white/[0.12]"
            >
              <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
              Change Location
            </button>

            <Link
              to="/seller"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-4 py-2 text-xs font-semibold text-[#0D9488] transition hover:bg-[#14B8A6] hover:text-white dark:text-teal-300"
            >
              <Store className="h-3.5 w-3.5" />
              Seller Dashboard
            </Link>
          </div>
        </div>

        {/* Summary Counters */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-[14px] bg-[#F7F7F5] px-4 py-2.5 dark:bg-[#1C1C20]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#8B8B87]">Total Visible</div>
            <div className="tnum font-display text-lg font-extrabold text-[#141416] dark:text-[#F4F4F5]">{counts.total}</div>
          </div>
          <div className="rounded-[14px] bg-[#2563EB]/[0.07] px-4 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">Discovered Nearby (OSM)</div>
            <div className="tnum font-display text-lg font-extrabold text-[#2563EB]">{counts.discovered}</div>
          </div>
          <div className="rounded-[14px] bg-[#14B8A6]/10 px-4 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#0D9488]">Registered NearNest</div>
            <div className="tnum font-display text-lg font-extrabold text-[#0D9488]">{counts.registered}</div>
          </div>
          <div className="rounded-[14px] bg-[#F7F7F5] px-4 py-2.5 dark:bg-[#1C1C20]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#8B8B87]">Duplicates Merged</div>
            <div className="tnum font-display text-lg font-extrabold text-[#5C5C58] dark:text-[#9095A2]">{counts.duplicatesMerged}</div>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B8B87]" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search shop name, category, or street..."
              className="w-full rounded-[12px] border border-black/[0.08] bg-[#F7F7F5] py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#2563EB] focus:bg-white dark:border-white/[0.1] dark:bg-[#1C1C20]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={listingType}
              onChange={(e) => setListingType(e.target.value)}
              aria-label="Filter by registration type"
              className="rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3 py-2 text-xs font-semibold outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
            >
              <option value="all">All Shops</option>
              <option value="discovered">Discovered Nearby (OSM)</option>
              <option value="registered">Registered NearNest</option>
            </select>

            <select
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              aria-label="Search radius"
              className="tnum rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3 py-2 text-xs font-semibold outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
            >
              {[1, 2, 5, 10, 20].map((r) => (
                <option key={r} value={r}>Within {r} km</option>
              ))}
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort shops"
              className="rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3 py-2 text-xs font-semibold outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
            >
              <option value="nearest">Nearest First</option>
              <option value="registered">Registered First</option>
              <option value="name">Name (A–Z)</option>
            </select>

            <div className="flex rounded-full border border-black/[0.08] bg-[#EEEEEA] p-0.5 dark:border-white/[0.1] dark:bg-[#0F0F12]">
              {[
                { id: 'split', label: 'Split', hideMobile: true },
                { id: 'map', icon: MapIcon, title: 'Map view' },
                { id: 'list', icon: List, title: 'List view' },
              ].map((m) => (
                <button
                  type="button"
                  key={m.id}
                  title={m.title}
                  onClick={() => setViewMode(m.id)}
                  className={`relative rounded-full px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    m.hideMobile ? 'hidden lg:inline-flex' : 'inline-flex'
                  } items-center ${viewMode === m.id ? 'text-white' : 'text-[#5C5C58] dark:text-[#9095A2]'}`}
                >
                  {viewMode === m.id && (
                    <motion.span
                      layoutId="shops-view-pill"
                      transition={SPRINGS.settle}
                      className="absolute inset-0 rounded-full bg-[#141416] dark:bg-[#2563EB]"
                    />
                  )}
                  <span className="relative z-10">{m.icon ? <m.icon className="h-3.5 w-3.5" /> : m.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Category Pills */}
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          {SHOP_CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                category === c.id
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#F7F7F5] text-[#5C5C58] hover:bg-black/[0.06] dark:bg-[#1C1C20] dark:text-[#9095A2]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {geoError && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {geoError}</span>
          <button type="button" onClick={() => detectGPS(false)} className="rounded-full bg-amber-600 px-3 py-1 font-semibold text-white">
            Enable Exact GPS
          </button>
        </div>
      )}

      {warnings.map((w, i) => (
        <div key={i} className="mt-3 flex items-center gap-2 rounded-[14px] border border-black/[0.08] bg-white px-4 py-2 text-xs text-[#5C5C58] dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#9095A2]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
          <span>{w}</span>
        </div>
      ))}

      {error && (
        <div className="mt-3 rounded-[14px] bg-red-50 px-4 py-3 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Map + List */}
      <div className={`mt-4 grid gap-4 ${viewMode === 'split' ? 'lg:grid-cols-12' : 'grid-cols-1'}`}>
        {viewMode !== 'map' && (
          <div className={`${viewMode === 'split' ? 'lg:col-span-6' : ''} space-y-3`}>
            {loading ? (
              <div className="grid gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <ShimmerPlaceCard key={i} />
                ))}
              </div>
            ) : shops.length === 0 ? (
              <div className="nn-card rounded-[24px] p-10 text-center">
                <Store className="mx-auto h-9 w-9 text-[#8B8B87]" />
                <p className="mt-2 font-display text-sm font-bold">No shops found within {radiusKm} km</p>
                <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">
                  Try widening the radius or clicking Refresh Shops.
                </p>
              </div>
            ) : (
              <div
                className={`grid gap-3 ${
                  viewMode === 'list' ? 'sm:grid-cols-2 lg:grid-cols-3' : 'max-h-[680px] overflow-y-auto pr-1'
                }`}
              >
                {shops.map((shop) => {
                  const isRegistered = shop.registrationStatus === 'registered';
                  return (
                    <div
                      key={shop.id}
                      onClick={() => setActiveShop(shop)}
                      className={`nn-card cursor-pointer rounded-[22px] p-4 transition ${
                        activeShop?.id === shop.id ? '!border-[#2563EB] ring-2 ring-[#2563EB]/20' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="font-display text-sm font-bold text-[#141416] dark:text-[#F4F4F5]">
                              {shop.name}
                            </h3>
                            {isRegistered && <BadgeCheck className="h-4 w-4 text-[#14B8A6]" />}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                isRegistered
                                  ? 'bg-[#14B8A6]/15 text-[#0D9488] dark:text-teal-300'
                                  : 'bg-[#2563EB]/10 text-[#2563EB] dark:text-blue-400'
                              }`}
                            >
                              {isRegistered ? 'Registered NearNest Shop' : 'Discovered Nearby Shop'}
                            </span>
                            <span className="text-[11px] font-medium text-[#5C5C58] dark:text-[#9095A2]">
                              {shop.subcategoryLabel || shop.categoryLabel}
                            </span>
                          </div>
                        </div>

                        {shop.distanceKm != null && (
                          <span className="tnum shrink-0 rounded-full bg-[#F7F7F5] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#141416] dark:bg-[#1C1C20] dark:text-[#F4F4F5]">
                            {shop.distanceKm < 1 ? `${Math.round(shop.distanceKm * 1000)} m` : `${shop.distanceKm.toFixed(2)} km`}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 grid gap-1.5 text-xs text-[#5C5C58] dark:text-[#9095A2]">
                        <div className="flex items-start gap-1.5">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8B8B87]" />
                          <span className={shop.address ? '' : 'italic text-[#8B8B87]'}>
                            {showOrFallback(shop.address)}
                          </span>
                        </div>
                        <div className="tnum font-mono text-[10px] text-[#8B8B87]">
                          GPS: {Number(shop.lat).toFixed(5)}, {Number(shop.lon).toFixed(5)}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#14B8A6]" />
                          <span className={shop.openingHours ? '' : 'italic text-[#8B8B87]'}>
                            Hours: {showOrFallback(shop.openingHours)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-[#8B8B87]" />
                          <span className={`tnum ${shop.phone ? '' : 'italic text-[#8B8B87]'}`}>
                            Phone: {showOrFallback(shop.phone)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 truncate">
                          <Globe className="h-3.5 w-3.5 shrink-0 text-[#8B8B87]" />
                          {shop.website ? (
                            <a
                              href={shop.website}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="truncate font-medium text-[#2563EB] hover:underline"
                            >
                              {shop.website}
                            </a>
                          ) : (
                            <span className="italic text-[#8B8B87]">Website: Not available</span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.06]">
                        <span className="text-[10px] text-[#8B8B87]">{shop.attribution}</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!isRegistered && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setClaimShop(shop);
                              }}
                              className="inline-flex items-center gap-1 rounded-full bg-[#14B8A6]/15 px-3 py-1 text-[11px] font-semibold text-[#0D9488] transition hover:bg-[#14B8A6] hover:text-white dark:text-teal-300"
                            >
                              <Store className="h-3 w-3" />
                              Claim This Business
                            </button>
                          )}
                          <Link
                            to={`/place/${encodeURIComponent(shop.id)}`}
                            state={{ place: shop }}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-full bg-[#141416] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#2563EB] dark:bg-white/[0.1]"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Details
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {viewMode !== 'list' && (
          <div className={viewMode === 'split' ? 'lg:col-span-6' : ''}>
            {!hasResolvedLocation ? (
              <div className="nn-card flex h-[520px] flex-col items-center justify-center gap-3 rounded-[24px] p-8 text-center lg:h-[680px]">
                <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
                <p className="font-display text-sm font-bold">Detecting your GPS location for nearby shops...</p>
                <button type="button" onClick={onOpenLocationPicker} className="rounded-full bg-[#141416] px-4 py-2 text-xs font-semibold text-white dark:bg-[#2563EB]">
                  Choose Location Manually
                </button>
              </div>
            ) : (
              <NearNestMap
                center={location}
                radiusKm={radiusKm}
                places={shops}
                activePlaceId={activeShop?.id}
                onSelectPlace={(p) => setActiveShop(p)}
                className="h-[520px] lg:h-[680px]"
              />
            )}
          </div>
        )}
      </div>

      <ClaimBusinessModal shop={claimShop} onClose={() => setClaimShop(null)} />
    </div>
  );
}
