import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { haversineKm, reverseGeocodeCoords } from '../maps/mapProvider';

const LocationContext = createContext(null);

const UNKNOWN_LOCATION = {
  lat: null,
  lon: null,
  label: 'Locating you...',
  fullAddress: 'Waiting for real-time GPS location...',
  source: 'pending',
  accuracyMeters: null,
  updatedAt: null,
};

async function fetchApproximateIpLocation() {
  try {
    const resp = await fetch('https://get.geojs.io/v1/ip/geo.json');
    if (!resp.ok) return null;
    const data = await resp.json();
    const lat = Number(data.latitude);
    const lon = Number(data.longitude);
    if (Number.isNaN(lat) || Number.isNaN(lon)) return null;
    const parts = [data.city, data.region, data.country].filter(Boolean);
    return {
      lat,
      lon,
      label: parts.slice(0, 2).join(', ') || `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
      fullAddress: `${parts.join(', ')} (Approximate IP location — tap GPS for exact position)`,
      source: 'ip_approx',
      accuracyMeters: null,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function LocationProvider({ children }) {
  const [location, setLocationState] = useState(() => {
    try {
      const saved = localStorage.getItem('nearnest-location');
      if (saved) {
        const parsed = JSON.parse(saved);
        // Ignore legacy hardcoded Bengaluru default so real-time GPS takes over immediately
        if (parsed && parsed.source !== 'default' && parsed.lat != null && parsed.lon != null) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return UNKNOWN_LOCATION;
  });

  const [radiusKm, setRadiusKm] = useState(5);
  const [detecting, setDetecting] = useState(false);
  const [isLiveTracking, setIsLiveTracking] = useState(false);
  const [geoError, setGeoError] = useState(null);

  const watchIdRef = useRef(null);
  const lastRevGeoRef = useRef({ lat: null, lon: null, label: null, fullAddress: null });
  const initialStartedRef = useRef(false);

  const persistLocation = useCallback((next) => {
    setLocationState(next);
    try {
      localStorage.setItem('nearnest-location', JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
    return next;
  }, []);

  const stopLiveTracking = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsLiveTracking(false);
  }, []);

  const applyCoordsWithReverseGeocode = useCallback(
    async (lat, lon, source = 'gps_live', accuracyMeters = null, forceGeocode = false) => {
      const prev = lastRevGeoRef.current;
      const movedKm =
        prev.lat != null && prev.lon != null ? haversineKm(prev.lat, prev.lon, lat, lon) : Infinity;

      // Throttle Nominatim reverse geocoding: only re-fetch when moved >150 m or forced
      let label = prev.label;
      let fullAddress = prev.fullAddress;

      // Immediately update coordinates so map & distances react in real time
      setLocationState((curr) => ({
        lat: Number(lat),
        lon: Number(lon),
        label: label || (curr.lat != null && curr.source === 'gps_live' ? curr.label : 'Current GPS Location'),
        fullAddress: fullAddress || `${Number(lat).toFixed(5)}, ${Number(lon).toFixed(5)}`,
        source,
        accuracyMeters: accuracyMeters != null ? Math.round(accuracyMeters) : null,
        updatedAt: new Date().toISOString(),
      }));

      if (forceGeocode || movedKm > 0.15 || !label) {
        try {
          const rev = await reverseGeocodeCoords(lat, lon);
          label = rev.shortAddress || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
          fullAddress = rev.displayName || label;
          lastRevGeoRef.current = { lat, lon, label, fullAddress };
        } catch {
          label = label || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
          fullAddress = fullAddress || label;
        }
      }

      const next = {
        lat: Number(lat),
        lon: Number(lon),
        label,
        fullAddress,
        source,
        accuracyMeters: accuracyMeters != null ? Math.round(accuracyMeters) : null,
        updatedAt: new Date().toISOString(),
      };
      setGeoError(null);
      return persistLocation(next);
    },
    [persistLocation]
  );

  const setLocation = useCallback(
    async (lat, lon, label, fullAddress, source = 'manual') => {
      // Manual pin/search overrides live GPS watch until user clicks GPS again
      stopLiveTracking();
      let resolvedLabel = label;
      let resolvedFull = fullAddress;
      if (!resolvedLabel) {
        try {
          const rev = await reverseGeocodeCoords(lat, lon);
          resolvedLabel = rev.shortAddress;
          resolvedFull = rev.displayName;
        } catch {
          resolvedLabel = `${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`;
          resolvedFull = resolvedLabel;
        }
      }
      lastRevGeoRef.current = { lat: Number(lat), lon: Number(lon), label: resolvedLabel, fullAddress: resolvedFull || resolvedLabel };
      setGeoError(null);
      return persistLocation({
        lat: Number(lat),
        lon: Number(lon),
        label: resolvedLabel,
        fullAddress: resolvedFull || resolvedLabel,
        source,
        accuracyMeters: null,
        updatedAt: new Date().toISOString(),
      });
    },
    [persistLocation, stopLiveTracking]
  );

  const startLiveTracking = useCallback(() => {
    if (!navigator.geolocation) return;
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    setIsLiveTracking(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        applyCoordsWithReverseGeocode(latitude, longitude, 'gps_live', accuracy, false);
      },
      (err) => {
        setGeoError(err.message || 'Live GPS tracking interrupted.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  }, [applyCoordsWithReverseGeocode]);

  const detectGPS = useCallback(
    (fallbackToIp = false) => {
      if (!navigator.geolocation) {
        setGeoError('Geolocation is not supported by your browser.');
        if (fallbackToIp) {
          return fetchApproximateIpLocation().then((ipLoc) => {
            if (ipLoc) return persistLocation(ipLoc);
            return null;
          });
        }
        return Promise.resolve(null);
      }

      setDetecting(true);
      setGeoError(null);

      return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const { latitude, longitude, accuracy } = pos.coords;
            const updated = await applyCoordsWithReverseGeocode(latitude, longitude, 'gps_live', accuracy, true);
            setDetecting(false);
            startLiveTracking();
            resolve(updated);
          },
          async (err) => {
            setDetecting(false);
            if (fallbackToIp) {
              const ipLoc = await fetchApproximateIpLocation();
              if (ipLoc) {
                setGeoError(
                  'Exact GPS permission was denied or unavailable — showing your approximate city via IP. Click GPS to enable exact tracking.'
                );
                resolve(persistLocation(ipLoc));
                return;
              }
            }
            setGeoError(
              err.code === 1
                ? 'Location permission blocked. Allow location access in your browser address bar, then tap GPS.'
                : err.message || 'Unable to detect GPS location. Search or pick a location on the map.'
            );
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
        );
      });
    },
    [applyCoordsWithReverseGeocode, persistLocation, startLiveTracking]
  );

  // On app load: always request real-time GPS automatically unless user explicitly chose a manual pin
  useEffect(() => {
    if (initialStartedRef.current) return;
    initialStartedRef.current = true;
    if (location.source !== 'search' && location.source !== 'map_pick' && location.source !== 'manual') {
      detectGPS(true);
    }
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasResolvedLocation = location.lat != null && location.lon != null;
  const safeLocation = hasResolvedLocation
    ? location
    : { ...location, lat: 0, lon: 0 };

  return (
    <LocationContext.Provider
      value={{
        location: safeLocation,
        hasResolvedLocation,
        setLocation,
        radiusKm,
        setRadiusKm,
        detecting,
        isLiveTracking,
        startLiveTracking,
        stopLiveTracking,
        geoError,
        detectGPS,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocationContext() {
  return useContext(LocationContext);
}
