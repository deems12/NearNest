import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MapPin,
  Search,
  Sparkles,
  Heart,
  ShieldAlert,
  TrendingUp,
  Clock,
  Navigation,
  Loader2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { CATEGORIES, ICON_MAP } from '../data/categories';
import { useLocationContext } from '../hooks/useLocation';
import { useUserData } from '../hooks/useUserData';
import { api } from '../services/api';
import { fetchNearbyPlaces } from '../maps/mapProvider';
import PlaceCard from '../components/PlaceCard';
import Footer from '../components/Footer';
import { LivePulseDot, ShimmerPlaceCard } from '../components/MotionPrimitives';

export default function HomeDashboard({ onOpenLocationPicker }) {
  const { location, hasResolvedLocation, radiusKm, detectGPS, detecting, isLiveTracking, geoError } = useLocationContext();
  const { recentlyViewed, favourites, addSearchHistory, addRecentlyViewed } = useUserData();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sections, setSections] = useState({
    recommended: [],
    nearbyBusinesses: [],
    emergency: [],
    trending: [],
    warnings: [],
  });
  const navigate = useNavigate();

  useEffect(() => {
    if (!hasResolvedLocation) {
      setLoading(true);
      return;
    }
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        try {
          const rec = await api.recommendations(location.lat, location.lon, radiusKm);
          if (!active) return;
          setSections({
            recommended: rec.recommended || [],
            nearbyBusinesses: rec.nearbyBusinesses || [],
            emergency: rec.emergency || [],
            trending: rec.trending || [],
            warnings: rec.warnings || [],
          });
        } catch {
          const res = await fetchNearbyPlaces({ lat: location.lat, lon: location.lon, radius: radiusKm, category: 'all', limit: 35 });
          if (!active) return;
          const all = res.places || [];
          setSections({
            recommended: all.filter((p) => p.openingHours || p.phone || p.website).slice(0, 6).length
              ? all.filter((p) => p.openingHours || p.phone || p.website).slice(0, 6)
              : all.slice(0, 6),
            nearbyBusinesses: all.slice(0, 8),
            emergency: all.filter((p) => p.category === 'healthcare' || p.subcategory === 'police').slice(0, 6),
            trending: all.slice(1, 7),
            warnings: res.warnings || [],
          });
        }
      } catch (err) {
        if (active) setError(err.message || 'Unable to load nearby OpenStreetMap places.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [hasResolvedLocation, location.lat, location.lon, radiusKm]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (query.trim()) {
      addSearchHistory(query.trim());
      navigate(`/explore?q=${encodeURIComponent(query.trim())}`);
    } else {
      navigate('/explore');
    }
  };

  const openPlace = (place) => {
    addRecentlyViewed(place);
    navigate(`/place/${encodeURIComponent(place.id)}`, { state: { place } });
  };

  const openDirections = (place) => {
    navigate(`/explore?routeTo=${encodeURIComponent(place.id)}&rLat=${place.lat}&rLon=${place.lon}&rName=${encodeURIComponent(place.name)}`);
  };

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {/* Neutral Studio Location & Search Banner */}
        <div className="rounded-[28px] border border-white/[0.08] bg-[#141417] p-6 text-white shadow-soft sm:p-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#9095A2]">
                <LivePulseDot color={isLiveTracking ? '#14B8A6' : location.source === 'ip_approx' ? '#F59E0B' : '#3B82F6'} />
                <span>
                  {isLiveTracking
                    ? `Live GPS${location.accuracyMeters ? ` (±${location.accuracyMeters} m)` : ''}`
                    : location.source === 'ip_approx'
                    ? 'Approximate Location (IP)'
                    : location.source === 'pending'
                    ? 'Acquiring Real-Time GPS...'
                    : 'Selected Location'}{' '}
                  · <span className="tnum font-mono">{radiusKm} km</span> radius
                </span>
              </div>
              <h1 className="mt-1.5 font-display text-2xl font-extrabold sm:text-3xl">{location.label}</h1>
              <p className="mt-1 line-clamp-1 text-xs text-[#9095A2]">{location.fullAddress}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenLocationPicker}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold transition hover:bg-white/15"
              >
                <MapPin className="h-3.5 w-3.5 text-[#3B82F6]" />
                Change Location
              </button>
              <button
                type="button"
                onClick={() => detectGPS(false)}
                disabled={detecting}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#14B8A6] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0D9488] disabled:opacity-60"
              >
                {detecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />}
                {isLiveTracking ? 'Live GPS Active' : 'Enable Live GPS'}
              </button>
            </div>
          </div>

          <form onSubmit={handleSearch} className="mt-6 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6070]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search nearby hospitals, pharmacies, restaurants, ATMs..."
                className="w-full rounded-[14px] bg-white py-3 pl-10 pr-4 text-sm text-[#141416] outline-none placeholder:text-[#8B8B87]"
              />
            </div>
            <button
              type="submit"
              className="rounded-[14px] bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
            >
              Search Nearby
            </button>
            <Link
              to="/assistant"
              className="inline-flex items-center justify-center gap-2 rounded-[14px] border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
            >
              <Sparkles className="h-4 w-4 text-[#14B8A6]" />
              NearNest AI
            </Link>
          </form>
        </div>

        {/* Popular Categories Strip */}
        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F4F4F5]">Popular Categories</h2>
            <Link to="/explore" className="text-xs font-semibold text-[#2563EB] hover:underline">
              Explore all on map →
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {CATEGORIES.map((cat) => {
              const Icon = ICON_MAP[cat.icon] || MapPin;
              return (
                <Link
                  key={cat.id}
                  to={`/explore?category=${cat.id}`}
                  className="nn-card flex flex-col items-center gap-2 rounded-[18px] p-3.5 text-center transition hover:-translate-y-0.5 hover:!border-black/15 dark:hover:!border-white/20"
                >
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-[12px]"
                    style={{ backgroundColor: cat.bgColor, color: cat.color }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-semibold text-[#141416] dark:text-[#F4F4F5]">{cat.name}</span>
                </Link>
              );
            })}
          </div>
        </section>

        {geoError && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {geoError}
            </span>
            <button
              type="button"
              onClick={() => detectGPS(false)}
              className="rounded-full bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700"
            >
              Allow Exact GPS
            </button>
          </div>
        )}

        {sections.warnings?.length > 0 && (
          <div className="mt-6 flex items-start gap-2 rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{sections.warnings[0]}</span>
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-[14px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <ShimmerPlaceCard key={i} />
            ))}
          </div>
        ) : (
          <div className="mt-10 space-y-12">
            {/* Emergency Facilities */}
            <section>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-5 w-5 text-rose-500" />
                  <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F4F4F5]">
                    Emergency Facilities
                  </h2>
                </div>
                <Link to="/explore?category=healthcare" className="text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400">
                  View Hospitals &amp; Pharmacies →
                </Link>
              </div>
              {sections.emergency.length === 0 ? (
                <p className="nn-card rounded-[20px] p-6 text-sm text-[#5C5C58] dark:text-[#9095A2]">
                  No emergency facilities returned within {radiusKm} km. Try expanding your radius on the Explore map.
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {sections.emergency.map((place) => (
                    <PlaceCard key={place.id} place={place} onSelect={openPlace} onDirections={openDirections} />
                  ))}
                </div>
              )}
            </section>

            {/* Recommended Places */}
            <section>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F4F4F5]">Recommended Places</h2>
                <Link to="/explore" className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline">
                  See all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {sections.recommended.length === 0 ? (
                <p className="nn-card rounded-[20px] p-6 text-sm text-[#5C5C58] dark:text-[#9095A2]">
                  No places found nearby. Try another location or a wider search radius.
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {sections.recommended.map((place) => (
                    <PlaceCard key={place.id} place={place} onSelect={openPlace} onDirections={openDirections} />
                  ))}
                </div>
              )}
            </section>

            {/* Nearby Businesses */}
            {sections.nearbyBusinesses.length > 0 && (
              <section>
                <div className="mb-4 flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-[#14B8A6]" />
                  <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F4F4F5]">
                    Nearby Businesses &amp; Trending
                  </h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {sections.nearbyBusinesses.slice(0, 6).map((place) => (
                    <PlaceCard key={place.id} place={place} onSelect={openPlace} onDirections={openDirections} compact />
                  ))}
                </div>
              </section>
            )}

            {/* Favourites & Recently Viewed */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="nn-card rounded-[24px] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Heart className="h-5 w-5 text-rose-500" />
                    <h2 className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                      Favourite Places
                    </h2>
                  </div>
                  <Link to="/favourites" className="text-xs font-semibold text-[#2563EB] hover:underline">Manage</Link>
                </div>
                {favourites.length === 0 ? (
                  <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">
                    Tap the heart icon on any place to save it here.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {favourites.slice(0, 4).map((f) => (
                      <Link
                        key={f.placeId || f.id}
                        to={`/place/${encodeURIComponent(f.placeId || f.id)}`}
                        className="flex items-center justify-between rounded-[14px] border border-black/[0.06] p-3 text-sm transition hover:border-[#2563EB]/40 dark:border-white/[0.08]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#141416] dark:text-[#F4F4F5]">{f.name}</div>
                          <div className="truncate text-xs text-[#5C5C58] dark:text-[#9095A2]">
                            {f.collection || 'Saved Places'}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#2563EB]">Open →</span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <section className="nn-card rounded-[24px] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="h-5 w-5 text-[#2563EB]" />
                    <h2 className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                      Recently Viewed
                    </h2>
                  </div>
                </div>
                {recentlyViewed.length === 0 ? (
                  <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">
                    Places you inspect will appear here for quick access.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recentlyViewed.slice(0, 4).map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => openPlace(p)}
                        className="flex w-full items-center justify-between rounded-[14px] border border-black/[0.06] p-3 text-left text-sm transition hover:border-[#2563EB]/40 dark:border-white/[0.08]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#141416] dark:text-[#F4F4F5]">{p.name}</div>
                          <div className="truncate text-xs text-[#5C5C58] dark:text-[#9095A2]">
                            {p.subcategoryLabel || p.categoryLabel}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#14B8A6]">View →</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
}
