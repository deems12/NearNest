import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapPin, Navigation, Search, X, Loader2 } from 'lucide-react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { geocodeAddress, MAP_CONFIG } from '../maps/mapProvider';
import { createUserLocationIcon } from '../maps/mapIcons';
import { useLocationContext } from '../hooks/useLocation';
import { SPRINGS } from './MotionPrimitives';

function MapSync({ center }) {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => {
      map.invalidateSize();
      map.setView(center, map.getZoom(), { animate: true });
    }, 120);
    return () => clearTimeout(t);
  }, [center, map]);
  return null;
}

function ClickPicker({ onPick }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function LocationPickerModal({ open, onClose }) {
  const { location, hasResolvedLocation, setLocation, detectGPS, detecting, geoError } = useLocationContext();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [pin, setPin] = useState(hasResolvedLocation ? [location.lat, location.lon] : [20.5937, 78.9629]);

  useEffect(() => {
    if (open && hasResolvedLocation) {
      setPin([location.lat, location.lon]);
      setResults([]);
      setSearchError(null);
    }
  }, [open, hasResolvedLocation, location.lat, location.lon]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const rows = await geocodeAddress(query, 6);
      setResults(rows);
      if (rows.length === 0) setSearchError('No matching locations found. Try a broader city or area name.');
    } catch {
      setSearchError('Geocoding service unavailable. Please click directly on the map instead.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectResult = async (r) => {
    setPin([r.lat, r.lon]);
    const shortLabel = r.displayName.split(',').slice(0, 2).join(', ');
    await setLocation(r.lat, r.lon, shortLabel, r.displayName, 'search');
    onClose();
  };

  const handleDetect = async () => {
    const updated = await detectGPS();
    if (updated) {
      setPin([updated.lat, updated.lon]);
      onClose();
    }
  };

  const handleConfirmPin = async () => {
    await setLocation(pin[0], pin[1], null, null, 'map_pick');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={SPRINGS.soft}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-[24px] border border-black/10 bg-white shadow-elevated dark:border-white/10 dark:bg-[#141417]"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#2563EB]/10 text-[#2563EB]">
                  <MapPin className="h-4 w-4" />
                </span>
                <h3 className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                  Choose Your Location
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close location picker"
                className="rounded-full p-1.5 text-[#8B8B87] transition hover:bg-black/[0.05] hover:text-[#141416] dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="flex flex-col gap-2 sm:flex-row">
                <form onSubmit={handleSearch} className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B8B87]" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search city, neighbourhood, or address (Nominatim)..."
                    className="w-full rounded-[12px] border border-black/10 bg-[#F7F7F5] py-2.5 pl-10 pr-24 text-sm outline-none transition focus:border-[#2563EB] focus:bg-white dark:border-white/10 dark:bg-[#1C1C20] dark:text-[#F4F4F5] dark:focus:bg-[#101014]"
                  />
                  <button
                    type="submit"
                    disabled={searching}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-[8px] bg-[#141416] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2563EB] disabled:opacity-60 dark:bg-[#F4F4F5] dark:text-[#141416]"
                  >
                    {searching ? 'Searching...' : 'Search'}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={handleDetect}
                  disabled={detecting}
                  className="inline-flex items-center justify-center gap-2 rounded-[12px] bg-[#14B8A6] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0D9488] disabled:opacity-60"
                >
                  {detecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
                  Detect GPS
                </button>
              </div>

              {(geoError || searchError) && (
                <p className="rounded-[12px] bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                  {geoError || searchError}
                </p>
              )}

              {results.length > 0 && (
                <div className="max-h-40 divide-y divide-black/[0.05] overflow-y-auto rounded-[14px] border border-black/[0.08] dark:divide-white/[0.06] dark:border-white/[0.1]">
                  {results.map((r, i) => (
                    <button
                      type="button"
                      key={`${r.lat}-${r.lon}-${i}`}
                      onClick={() => handleSelectResult(r)}
                      className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left text-xs transition hover:bg-[#2563EB]/10"
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                      <span className="line-clamp-2 text-[#141416] dark:text-[#F4F4F5]">{r.displayName}</span>
                    </button>
                  ))}
                </div>
              )}

              <div>
                <p className="mb-1.5 text-xs font-medium text-[#5C5C58] dark:text-[#9095A2]">
                  Or click anywhere on the OpenStreetMap to drop a pin:
                </p>
                <div className="h-64 overflow-hidden rounded-[14px] border border-black/[0.08] dark:border-white/[0.1]">
                  <MapContainer center={pin} zoom={13} className="h-full w-full">
                    <TileLayer url={MAP_CONFIG.tileUrl} attribution={MAP_CONFIG.tileAttribution} />
                    <MapSync center={pin} />
                    <ClickPicker onPick={(lat, lng) => setPin([lat, lng])} />
                    <Marker position={pin} icon={createUserLocationIcon()} />
                  </MapContainer>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="tnum font-mono text-[11px] text-[#5C5C58] dark:text-[#9095A2]">
                  {pin[0].toFixed(4)}, {pin[1].toFixed(4)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full border border-black/10 px-4 py-2 text-xs font-semibold text-[#5C5C58] transition hover:bg-black/[0.04] dark:border-white/10 dark:text-[#9095A2]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmPin}
                    className="rounded-full bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
                  >
                    Use This Location
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
