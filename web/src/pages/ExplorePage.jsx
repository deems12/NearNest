import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search,
  MapPin,
  Mic,
  MicOff,
  List,
  Map as MapIcon,
  Navigation,
  Loader2,
  X,
  Crosshair,
  AlertCircle,
  Clock,
  Footprints,
  Car,
  Bike,
  History,
  Play,
  Square,
  LocateFixed,
  Compass,
} from 'lucide-react';
import { CATEGORIES } from '../data/categories';
import { useLocationContext } from '../hooks/useLocation';
import { useUserData } from '../hooks/useUserData';
import { fetchNearbyPlaces, fetchRouteDirections, haversineKm } from '../maps/mapProvider';
import { api } from '../services/api';
import NearNestMap from '../components/NearNestMap';
import PlaceCard from '../components/PlaceCard';
import { LivePulseDot, ShimmerPlaceCard, SPRINGS } from '../components/MotionPrimitives';

const RADII = [1, 2, 5, 10, 20];

function computeBearingDeg(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export default function ExplorePage({ onOpenLocationPicker }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const searchInputRef = useRef(null);
  const { location, hasResolvedLocation, setLocation, radiusKm, setRadiusKm, detectGPS, detecting, isLiveTracking, geoError } = useLocationContext();
  const { searchHistory, addSearchHistory, clearSearchHistory, addRecentlyViewed } = useUserData();

  const [category, setCategory] = useState(searchParams.get('category') || 'all');
  const [subcategory, setSubcategory] = useState(searchParams.get('subcategory') || '');
  const [searchText, setSearchText] = useState(searchParams.get('q') || '');
  const [sort, setSort] = useState('nearest');
  const [onlyWithHours, setOnlyWithHours] = useState(false);
  const [minRating, setMinRating] = useState(0);
  const [viewMode, setViewMode] = useState('split');
  const [pickMode, setPickMode] = useState(false);

  const [places, setPlaces] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const [activePlace, setActivePlace] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [listening, setListening] = useState(false);

  const [routeTarget, setRouteTarget] = useState(null);
  const [routeProfile, setRouteProfile] = useState('driving');
  const [route, setRoute] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);

  // Live moving turn-by-turn navigation state
  const [isNavigating, setIsNavigating] = useState(false);
  const [followUser, setFollowUser] = useState(true);
  const [navPos, setNavPos] = useState(null);
  const [navHeading, setNavHeading] = useState(0);
  const [traveledPath, setTraveledPath] = useState([]);
  const [navSpeedKmh, setNavSpeedKmh] = useState(null);
  const navWatchRef = useRef(null);
  const prevNavCoordRef = useRef(null);

  // Sync URL query params into state when navigating via Navbar/CommandPalette/Landing
  useEffect(() => {
    const paramCat = searchParams.get('category');
    const paramQ = searchParams.get('q');
    const focus = searchParams.get('focus');
    if (paramCat !== null && paramCat !== category) {
      setCategory(paramCat || 'all');
      setSubcategory('');
    }
    if (paramQ !== null && paramQ !== searchText) {
      setSearchText(paramQ);
    }
    if (focus === 'search') {
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const activeCategoryObj = useMemo(
    () => CATEGORIES.find((c) => c.id === category),
    [category]
  );

  const loadPlaces = useCallback(async () => {
    if (!hasResolvedLocation) {
      setLoading(true);
      return;
    }
    setLoading(true);
    setError(null);
    setWarnings([]);
    try {
      let res;
      if (searchText.trim()) {
        try {
          res = await api.search({
            q: searchText.trim(),
            lat: location.lat,
            lon: location.lon,
            radius: radiusKm,
            category: category !== 'all' ? category : undefined,
            sort,
            limit: 60,
          });
        } catch {
          const fallback = await fetchNearbyPlaces({
            lat: location.lat,
            lon: location.lon,
            radius: radiusKm,
            category,
            subcategory: subcategory || undefined,
            limit: 80,
          });
          const qLower = searchText.trim().toLowerCase();
          res = {
            ...fallback,
            places: (fallback.places || []).filter(
              (p) =>
                p.name.toLowerCase().includes(qLower) ||
                (p.address || '').toLowerCase().includes(qLower) ||
                (p.subcategoryLabel || '').toLowerCase().includes(qLower) ||
                (p.categoryLabel || '').toLowerCase().includes(qLower)
            ),
          };
        }
      } else {
        res = await fetchNearbyPlaces({
          lat: location.lat,
          lon: location.lon,
          radius: radiusKm,
          category,
          subcategory: subcategory || undefined,
          sort,
          hasHours: onlyWithHours,
          limit: 60,
        });
      }
      setPlaces(res.places || []);
      setWarnings(res.warnings || []);
    } catch (err) {
      setError(err.message || 'Could not load nearby places from OpenStreetMap.');
    } finally {
      setLoading(false);
    }
  }, [hasResolvedLocation, location.lat, location.lon, radiusKm, category, subcategory, searchText, sort, onlyWithHours]);

  useEffect(() => {
    loadPlaces();
  }, [loadPlaces]);

  const calculateRoute = useCallback(
    async (target, profile = routeProfile) => {
      setRouteTarget(target);
      setRouteProfile(profile);
      setRouteLoading(true);
      setError(null);
      try {
        const data = await fetchRouteDirections({
          startLat: location.lat,
          startLon: location.lon,
          endLat: target.lat,
          endLon: target.lon,
          profile,
        });
        setRoute(data);
      } catch (err) {
        setError(err.message || 'Unable to calculate route.');
      } finally {
        setRouteLoading(false);
      }
    },
    [location.lat, location.lon, routeProfile]
  );

  useEffect(() => {
    const rLat = parseFloat(searchParams.get('rLat'));
    const rLon = parseFloat(searchParams.get('rLon'));
    const rName = searchParams.get('rName');
    const rId = searchParams.get('routeTo');
    if (rId && !Number.isNaN(rLat) && !Number.isNaN(rLon)) {
      calculateRoute({ id: rId, name: rName || 'Selected Destination', lat: rLat, lon: rLon }, 'driving');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopNavigation = useCallback(() => {
    if (navWatchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(navWatchRef.current);
      navWatchRef.current = null;
    }
    setIsNavigating(false);
    setFollowUser(true);
  }, []);

  const startNavigation = useCallback(() => {
    if (!route || !routeTarget) return;
    setViewMode('map');
    setIsNavigating(true);
    setFollowUser(true);

    const startLat = location.lat;
    const startLon = location.lon;
    const initialHeading =
      route.geometry?.length > 1
        ? computeBearingDeg(startLat, startLon, route.geometry[1][0], route.geometry[1][1])
        : computeBearingDeg(startLat, startLon, routeTarget.lat, routeTarget.lon);

    setNavPos({ lat: startLat, lon: startLon });
    setNavHeading(initialHeading);
    setTraveledPath([[startLat, startLon]]);
    prevNavCoordRef.current = { lat: startLat, lon: startLon };

    if (!navigator.geolocation) {
      setError('Live GPS navigation requires a browser with Geolocation support.');
      return;
    }

    if (navWatchRef.current !== null) {
      navigator.geolocation.clearWatch(navWatchRef.current);
    }

    navWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, heading, speed } = pos.coords;
        const prev = prevNavCoordRef.current;

        let nextHeading = heading;
        if (nextHeading == null || Number.isNaN(nextHeading)) {
          if (prev && haversineKm(prev.lat, prev.lon, latitude, longitude) > 0.005) {
            nextHeading = computeBearingDeg(prev.lat, prev.lon, latitude, longitude);
          } else {
            nextHeading = computeBearingDeg(latitude, longitude, routeTarget.lat, routeTarget.lon);
          }
        }

        prevNavCoordRef.current = { lat: latitude, lon: longitude };
        setNavPos({ lat: latitude, lon: longitude });
        setNavHeading(nextHeading);
        setNavSpeedKmh(speed != null && !Number.isNaN(speed) ? Math.round(speed * 3.6) : null);
        setTraveledPath((p) => {
          const last = p[p.length - 1];
          if (!last || haversineKm(last[0], last[1], latitude, longitude) > 0.005) {
            return [...p, [latitude, longitude]];
          }
          return p;
        });
      },
      (err) => {
        setError(err.message || 'GPS signal lost during navigation.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 1000 }
    );
  }, [route, routeTarget, location.lat, location.lon]);

  useEffect(() => {
    return () => {
      if (navWatchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(navWatchRef.current);
      }
    };
  }, []);

  // Compute live remaining path, remaining distance, ETA, and arrival status
  const navStats = useMemo(() => {
    if (!isNavigating || !navPos || !routeTarget) return null;
    const geom = route?.geometry || [];
    let closestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < geom.length; i++) {
      const d = haversineKm(navPos.lat, navPos.lon, geom[i][0], geom[i][1]);
      if (d < bestDist) {
        bestDist = d;
        closestIdx = i;
      }
    }
    const remainingGeom = geom.length > 1 ? [[navPos.lat, navPos.lon], ...geom.slice(closestIdx + 1)] : null;
    const remainingKm = haversineKm(navPos.lat, navPos.lon, routeTarget.lat, routeTarget.lon);
    const speedKmh = navSpeedKmh && navSpeedKmh > 2 ? navSpeedKmh : routeProfile === 'walking' ? 4.8 : routeProfile === 'cycling' ? 14 : 32;
    const etaMin = Math.max(1, Math.round((remainingKm / speedKmh) * 60));
    const arrived = remainingKm <= 0.04;
    const nextStep = route?.steps?.[Math.min(1, (route?.steps?.length || 1) - 1)] || route?.steps?.[0];
    return { remainingGeom, remainingKm, etaMin, arrived, nextStep };
  }, [isNavigating, navPos, routeTarget, route, navSpeedKmh, routeProfile]);

  const filteredPlaces = useMemo(() => {
    let list = [...places];
    if (onlyWithHours) list = list.filter((p) => Boolean(p.openingHours));
    if (minRating > 0) list = list.filter((p) => p.rating != null && p.rating >= minRating);
    if (sort === 'rated') {
      list.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    } else if (sort === 'popular') {
      list.sort((a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0) || (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    } else {
      list.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    }
    return list;
  }, [places, onlyWithHours, minRating, sort]);

  const handleVoiceSearch = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice search is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setSearchText(transcript);
        addSearchHistory(transcript);
      }
      setListening(false);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  const handlePickOnMap = async (lat, lon) => {
    setPickMode(false);
    await setLocation(lat, lon, null, null, 'map_pick');
  };

  const handleCategoryChange = (catId) => {
    setCategory(catId);
    setSubcategory('');
    const next = new URLSearchParams(searchParams);
    if (catId === 'all') next.delete('category');
    else next.set('category', catId);
    next.delete('subcategory');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
      {/* Control Bar */}
      <div className="nn-card rounded-[24px] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B8B87]" />
            <input
              ref={searchInputRef}
              value={searchText}
              onFocus={() => setShowHistory(true)}
              onBlur={() => setTimeout(() => setShowHistory(false), 180)}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchText.trim()) addSearchHistory(searchText.trim());
              }}
              placeholder="Search place name, address, or service..."
              className="w-full rounded-[12px] border border-black/[0.08] bg-[#F7F7F5] py-2.5 pl-10 pr-20 text-sm outline-none transition focus:border-[#2563EB] focus:bg-white dark:border-white/[0.1] dark:bg-[#1C1C20] dark:text-[#F4F4F5] dark:focus:bg-[#101014]"
            />
            <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  aria-label="Clear search"
                  className="rounded-lg p-1 text-[#8B8B87] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleVoiceSearch}
                aria-label="Voice search"
                className={`rounded-lg p-1.5 transition ${
                  listening
                    ? 'bg-rose-500 text-white'
                    : 'text-[#5C5C58] hover:bg-black/[0.06] dark:text-[#9095A2] dark:hover:bg-white/[0.08]'
                }`}
                title="Voice search"
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            </div>

            {showHistory && searchHistory.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-[16px] border border-black/[0.08] bg-white p-2 shadow-elevated dark:border-white/[0.1] dark:bg-[#141417]">
                <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#8B8B87]">
                  <span className="inline-flex items-center gap-1"><History className="h-3 w-3" /> Recent searches</span>
                  <button type="button" onMouseDown={clearSearchHistory} className="hover:text-rose-500">Clear</button>
                </div>
                {searchHistory.slice(0, 6).map((h) => (
                  <button
                    type="button"
                    key={h}
                    onMouseDown={() => setSearchText(h)}
                    className="block w-full rounded-[10px] px-2.5 py-1.5 text-left text-xs text-[#141416] hover:bg-[#2563EB]/10 dark:text-[#F4F4F5]"
                  >
                    {h}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenLocationPicker}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3.5 py-2 text-xs font-semibold text-[#141416] transition hover:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20] dark:text-[#F4F4F5]"
            >
              <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
              <span className="max-w-[140px] truncate">{location.label}</span>
            </button>

            <button
              type="button"
              onClick={() => detectGPS(false)}
              disabled={detecting}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white transition disabled:opacity-60 ${
                isLiveTracking ? 'bg-[#0D9488] ring-2 ring-[#14B8A6]/40' : 'bg-[#14B8A6] hover:bg-[#0D9488]'
              }`}
              title={isLiveTracking ? 'Live GPS tracking is updating automatically as you move' : 'Detect your exact real-time GPS location'}
            >
              {detecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crosshair className="h-3.5 w-3.5" />}
              {isLiveTracking ? 'Live GPS' : 'GPS'}
            </button>

            <button
              type="button"
              onClick={() => setPickMode((v) => !v)}
              className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                pickMode
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-black/[0.08] text-[#5C5C58] hover:border-[#2563EB] dark:border-white/[0.1] dark:text-[#9095A2]'
              }`}
            >
              {pickMode ? 'Cancel Pin' : 'Pick on Map'}
            </button>

            <select
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="tnum rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3 py-2 text-xs font-semibold outline-none dark:border-white/[0.1] dark:bg-[#1C1C20] dark:text-[#F4F4F5]"
              aria-label="Search radius"
            >
              {RADII.map((r) => (
                <option key={r} value={r}>Within {r} km</option>
              ))}
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3 py-2 text-xs font-semibold outline-none dark:border-white/[0.1] dark:bg-[#1C1C20] dark:text-[#F4F4F5]"
              aria-label="Sort results"
            >
              <option value="nearest">Nearest</option>
              <option value="rated">Highest Rated</option>
              <option value="popular">Most Popular</option>
            </select>

            {/* Sliding layoutId view switcher */}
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
                  } items-center ${
                    viewMode === m.id ? 'text-white' : 'text-[#5C5C58] dark:text-[#9095A2]'
                  }`}
                >
                  {viewMode === m.id && (
                    <motion.span
                      layoutId="explore-view-pill"
                      transition={SPRINGS.settle}
                      className="absolute inset-0 rounded-full bg-[#141416] dark:bg-[#2563EB]"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center">
                    {m.icon ? <m.icon className="h-3.5 w-3.5" /> : m.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Category Chips */}
        <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => handleCategoryChange('all')}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              category === 'all'
                ? 'bg-[#141416] text-white dark:bg-[#F4F4F5] dark:text-[#141416]'
                : 'bg-[#F7F7F5] text-[#5C5C58] hover:bg-black/[0.06] dark:bg-[#1C1C20] dark:text-[#9095A2]'
            }`}
          >
            All Categories
          </button>
          {CATEGORIES.map((cat) => (
            <button
              type="button"
              key={cat.id}
              onClick={() => handleCategoryChange(cat.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                category === cat.id
                  ? 'text-white shadow-sm'
                  : 'bg-[#F7F7F5] text-[#5C5C58] hover:bg-black/[0.06] dark:bg-[#1C1C20] dark:text-[#9095A2]'
              }`}
              style={category === cat.id ? { backgroundColor: cat.color } : undefined}
            >
              {cat.emoji} {cat.name}
            </button>
          ))}
        </div>

        {/* Subcategory & Extra Filters */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {activeCategoryObj?.subcategories?.map((sub) => (
            <button
              type="button"
              key={sub.id}
              onClick={() => setSubcategory(subcategory === sub.id ? '' : sub.id)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                subcategory === sub.id
                  ? 'border-[#14B8A6] bg-[#14B8A6]/12 text-[#0D9488] dark:text-teal-300'
                  : 'border-black/[0.08] text-[#5C5C58] hover:border-black/20 dark:border-white/[0.1] dark:text-[#9095A2]'
              }`}
            >
              {sub.name}
            </button>
          ))}

          <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#5C5C58] dark:text-[#9095A2]">
            <input
              type="checkbox"
              checked={onlyWithHours}
              onChange={(e) => setOnlyWithHours(e.target.checked)}
              className="rounded border-black/20 text-[#2563EB]"
            />
            Hours listed only
          </label>
          <select
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            aria-label="Filter by minimum rating"
            className="rounded-full border border-black/[0.08] bg-transparent px-2.5 py-1 text-[11px] font-medium text-[#5C5C58] dark:border-white/[0.1] dark:text-[#9095A2]"
          >
            <option value={0}>Any rating</option>
            <option value={3}>3+★ (verified reviews)</option>
            <option value={4}>4+★ (verified reviews)</option>
          </select>
        </div>
      </div>

      {/* Warnings / Errors */}
      {geoError && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {geoError}
          </span>
          <button
            type="button"
            onClick={() => detectGPS(false)}
            className="rounded-full bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700"
          >
            Retry Exact GPS
          </button>
        </div>
      )}
      {warnings.map((w, i) => (
        <div
          key={i}
          className="mt-3 flex items-center gap-2 rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{w}</span>
        </div>
      ))}
      {error && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-[14px] border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error" className="p-0.5 hover:opacity-70">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Active OSRM Route Panel */}
      {routeTarget && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRINGS.soft}
          className="mt-4 rounded-[20px] border border-[#2563EB]/25 bg-[#2563EB]/[0.06] p-4 dark:border-[#3B82F6]/30 dark:bg-[#2563EB]/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#2563EB] text-white">
                <Navigation className="h-5 w-5" />
              </div>
              <div>
                <div className="font-display text-sm font-bold text-[#141416] dark:text-[#F4F4F5]">
                  Route to {routeTarget.name}
                </div>
                {routeLoading ? (
                  <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">Calculating route via OSRM...</div>
                ) : route ? (
                  <div className="tnum flex flex-wrap items-center gap-3 font-mono text-xs font-semibold text-[#2563EB] dark:text-blue-400">
                    <span>{route.distanceKm} km</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {route.durationMinutes} min ({route.profile})
                    </span>
                    <span className="font-sans font-normal text-[#5C5C58] dark:text-[#9095A2]">{route.attribution}</span>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {route && !routeLoading && (
                isNavigating ? (
                  <>
                    {!followUser && (
                      <button
                        type="button"
                        onClick={() => setFollowUser(true)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#141416] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2563EB]"
                      >
                        <LocateFixed className="h-3.5 w-3.5 text-[#14B8A6]" />
                        Re-center
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={stopNavigation}
                      className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      Stop
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={startNavigation}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#14B8A6] px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0D9488]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Start
                  </button>
                )
              )}
              {[
                { id: 'driving', icon: Car, label: 'Drive' },
                { id: 'walking', icon: Footprints, label: 'Walk' },
                { id: 'cycling', icon: Bike, label: 'Cycle' },
              ].map(({ id, icon: Icon, label }) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => calculateRoute(routeTarget, id)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    routeProfile === id
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-white text-[#5C5C58] hover:bg-black/[0.04] dark:bg-[#1C1C20] dark:text-[#9095A2]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  stopNavigation();
                  setRouteTarget(null);
                  setRoute(null);
                }}
                aria-label="Clear route"
                className="rounded-full p-1.5 text-[#5C5C58] hover:bg-white dark:hover:bg-[#1C1C20]"
                title="Clear route"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Live Moving Navigation HUD */}
          {isNavigating && navStats && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-[#141417] px-4 py-3 text-white">
              <div className="flex items-center gap-3">
                <LivePulseDot color="#14B8A6" />
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#5EEAD4]">
                    <Compass className="h-3.5 w-3.5" />
                    {navStats.arrived ? 'You have arrived!' : navStats.nextStep?.instruction || `Head toward ${routeTarget.name}`}
                  </div>
                  <div className="tnum mt-0.5 font-mono text-[11px] text-[#9095A2]">
                    {navStats.remainingKm < 1
                      ? `${Math.round(navStats.remainingKm * 1000)} m left`
                      : `${navStats.remainingKm.toFixed(2)} km left`}{' '}
                    · ~{navStats.etaMin} min ETA
                    {navSpeedKmh != null ? ` · ${navSpeedKmh} km/h` : ''}
                  </div>
                </div>
              </div>
              <span className="rounded-full bg-white/10 px-3 py-1 font-mono text-[10px] font-semibold text-white">
                LIVE MOVING MAP
              </span>
            </div>
          )}

          {route?.warnings?.length > 0 && (
            <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">{route.warnings[0]}</p>
          )}
          {route?.steps?.length > 0 && (
            <details className="mt-2 text-xs text-[#141416] dark:text-[#F4F4F5]">
              <summary className="cursor-pointer font-semibold text-[#2563EB] dark:text-blue-400">
                Show turn-by-turn steps ({route.steps.length})
              </summary>
              <ol className="mt-2 max-h-40 list-decimal space-y-1 overflow-y-auto pl-5">
                {route.steps.slice(0, 20).map((s, idx) => (
                  <li key={idx}>
                    {s.instruction}{' '}
                    <span className="tnum font-mono text-[#8B8B87]">({Math.round(s.distanceMeters)} m)</span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </motion.div>
      )}

      {/* Map + List Area */}
      <div className={`mt-4 grid gap-4 ${viewMode === 'split' ? 'lg:grid-cols-12' : 'grid-cols-1'}`}>
        {viewMode !== 'map' && (
          <div className={`${viewMode === 'split' ? 'lg:col-span-5' : ''} flex flex-col gap-3`}>
            <div className="flex items-center justify-between px-1 text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">
              <span className="tnum">
                {loading
                  ? 'Loading OpenStreetMap results...'
                  : `${filteredPlaces.length} real place${filteredPlaces.length === 1 ? '' : 's'} within ${radiusKm} km`}
              </span>
              <span>© OSM Contributors</span>
            </div>

            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <ShimmerPlaceCard key={i} />
                ))}
              </div>
            ) : filteredPlaces.length === 0 ? (
              <div className="nn-card rounded-[24px] p-8 text-center">
                <MapPin className="mx-auto h-8 w-8 text-[#8B8B87]" />
                <p className="mt-2 font-display text-sm font-bold text-[#141416] dark:text-[#F4F4F5]">
                  No places found
                </p>
                <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">
                  Try increasing the search radius, selecting a different category, or searching another area.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    handleCategoryChange('all');
                    setRadiusKm(Math.min(20, radiusKm * 2));
                  }}
                  className="mt-4 rounded-full bg-[#141416] px-4 py-2 text-xs font-semibold text-white dark:bg-[#2563EB]"
                >
                  Reset &amp; Widen Radius
                </button>
              </div>
            ) : (
              <div
                className={`grid gap-3 ${
                  viewMode === 'list' ? 'sm:grid-cols-2 lg:grid-cols-3' : 'max-h-[640px] overflow-y-auto pr-1'
                }`}
              >
                {filteredPlaces.map((place) => (
                  <PlaceCard
                    key={place.id}
                    place={place}
                    isActive={activePlace?.id === place.id}
                    onSelect={(p) => {
                      setActivePlace(p);
                      addRecentlyViewed(p);
                      if (viewMode === 'list') navigate(`/place/${encodeURIComponent(p.id)}`, { state: { place: p } });
                    }}
                    onDirections={(p) => calculateRoute(p, routeProfile)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {viewMode !== 'list' && (
          <div className={viewMode === 'split' ? 'lg:col-span-7' : ''}>
            {!hasResolvedLocation ? (
              <div className="nn-card flex h-[520px] flex-col items-center justify-center gap-3 rounded-[24px] p-8 text-center lg:h-[660px]">
                <Loader2 className="h-9 w-9 animate-spin text-[#2563EB]" />
                <p className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                  Detecting your real-time GPS location...
                </p>
                <p className="max-w-sm text-xs text-[#5C5C58] dark:text-[#9095A2]">
                  Please allow location access in your browser, or click below to search your city manually.
                </p>
                <button
                  type="button"
                  onClick={onOpenLocationPicker}
                  className="mt-1 rounded-full bg-[#141416] px-5 py-2 text-xs font-semibold text-white dark:bg-[#2563EB]"
                >
                  Choose Location Manually
                </button>
              </div>
            ) : (
              <NearNestMap
                center={location}
                radiusKm={radiusKm}
                places={filteredPlaces}
                activePlaceId={activePlace?.id}
                route={route}
                pickMode={pickMode}
                isNavigating={isNavigating}
                navHeading={navHeading}
                navPosition={navPos}
                followUser={followUser}
                traveledPath={traveledPath}
                remainingPath={navStats?.remainingGeom || null}
                onUserPan={() => setFollowUser(false)}
                onPickLocation={handlePickOnMap}
                onSelectPlace={(p) => {
                  setActivePlace(p);
                  addRecentlyViewed(p);
                }}
                onRequestDirections={(p) => calculateRoute(p, routeProfile)}
                className="h-[520px] lg:h-[660px]"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
