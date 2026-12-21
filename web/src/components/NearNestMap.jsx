import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { Navigation, ExternalLink, BadgeCheck } from 'lucide-react';
import { MAP_CONFIG } from '../maps/mapProvider';
import {
  createCategoryMarkerIcon,
  createNavigationArrowIcon,
  createUserLocationIcon,
} from '../maps/mapIcons';

function MapViewportSync({ lat, lon, routeGeometry, isNavigating, followUser }) {
  const map = useMap();
  useEffect(() => {
    if (isNavigating && followUser && lat != null && lon != null) {
      // Real-time navigation camera: zoom in closely and smoothly track moving user
      map.flyTo([lat, lon], Math.max(map.getZoom(), 17), {
        animate: true,
        duration: 0.65,
      });
    } else if (routeGeometry && routeGeometry.length > 1) {
      map.fitBounds(routeGeometry, { padding: [50, 50], maxZoom: 16 });
    } else if (lat != null && lon != null) {
      map.flyTo([lat, lon], map.getZoom() < 12 ? 13 : map.getZoom(), { duration: 0.6 });
    }
  }, [lat, lon, routeGeometry, isNavigating, followUser, map]);
  return null;
}

function MapInteractionHandler({ enabled, onPickLocation, onUserPan }) {
  useMapEvents({
    click(e) {
      if (enabled && onPickLocation) {
        onPickLocation(e.latlng.lat, e.latlng.lng);
      }
    },
    dragstart() {
      if (onUserPan) onUserPan();
    },
  });
  return null;
}

export default function NearNestMap({
  center,
  radiusKm = 5,
  places = [],
  activePlaceId = null,
  route = null,
  pickMode = false,
  isNavigating = false,
  navHeading = 0,
  navPosition = null,
  followUser = true,
  traveledPath = [],
  remainingPath = null,
  onUserPan,
  onPickLocation,
  onSelectPlace,
  onRequestDirections,
  className = 'h-[520px]',
}) {
  const userLat = isNavigating && navPosition ? navPosition.lat : center.lat;
  const userLon = isNavigating && navPosition ? navPosition.lon : center.lon;
  const latLngCenter = [userLat, userLon];

  const activeRoutePoints =
    remainingPath && remainingPath.length > 1 ? remainingPath : route?.geometry;

  return (
    <div className={`nn-card relative overflow-hidden rounded-[24px] ${className}`}>
      <MapContainer center={latLngCenter} zoom={14} className="h-full w-full z-0" scrollWheelZoom>
        <TileLayer
          url={MAP_CONFIG.tileUrl}
          attribution={MAP_CONFIG.tileAttribution}
          maxZoom={19}
        />
        <MapViewportSync
          lat={userLat}
          lon={userLon}
          routeGeometry={isNavigating ? null : route?.geometry}
          isNavigating={isNavigating}
          followUser={followUser}
        />
        <MapInteractionHandler
          enabled={pickMode && !isNavigating}
          onPickLocation={onPickLocation}
          onUserPan={isNavigating ? onUserPan : undefined}
        />

        {/* Search radius ring */}
        {radiusKm > 0 && !route && !isNavigating && (
          <Circle
            center={latLngCenter}
            radius={radiusKm * 1000}
            pathOptions={{
              color: '#2563EB',
              weight: 1.5,
              opacity: 0.45,
              fillColor: '#2563EB',
              fillOpacity: 0.06,
              dashArray: '6 6',
            }}
          />
        )}

        {/* Already traveled path (faded slate) during live navigation */}
        {isNavigating && traveledPath.length > 1 && (
          <Polyline
            positions={traveledPath}
            pathOptions={{ color: '#94A3B8', weight: 5, opacity: 0.7 }}
          />
        )}

        {/* Active remaining route polyline */}
        {activeRoutePoints && activeRoutePoints.length > 1 && (
          <Polyline
            positions={activeRoutePoints}
            pathOptions={{ color: '#2563EB', weight: isNavigating ? 6 : 5, opacity: 0.9 }}
          />
        )}

        {/* User marker: rotating directional arrow during navigation, pulse dot otherwise */}
        <Marker
          position={latLngCenter}
          icon={isNavigating ? createNavigationArrowIcon(navHeading) : createUserLocationIcon()}
          zIndexOffset={1000}
        >
          <Popup className="nearnest-popup">
            <div className="min-w-[160px]">
              <div className="text-xs font-bold text-[#2563EB]">
                {isNavigating ? 'Live Navigation Position' : 'Your Search Location'}
              </div>
              <div className="mt-0.5 text-xs text-slate-600">{center.label}</div>
            </div>
          </Popup>
        </Marker>

        {/* Nearby place markers */}
        {places.map((place) => (
          <Marker
            key={place.id}
            position={[place.lat, place.lon]}
            icon={createCategoryMarkerIcon(place.category, place.id === activePlaceId, place.verified)}
            eventHandlers={{
              click: () => onSelectPlace?.(place),
            }}
          >
            <Popup className="nearnest-popup">
              <div className="min-w-[210px] space-y-1.5">
                <div className="flex items-center gap-1">
                  <span className="font-display text-sm font-bold text-[#141416] dark:text-[#F4F4F5]">{place.name}</span>
                  {place.verified && <BadgeCheck className="h-4 w-4 text-[#14B8A6]" />}
                </div>
                <div className="tnum text-xs font-medium text-[#5C5C58] dark:text-[#9095A2]">
                  {place.subcategoryLabel || place.categoryLabel}
                  {place.distanceKm != null ? ` · ${place.distanceKm.toFixed(2)} km` : ''}
                </div>
                {place.address && <div className="text-[11px] text-[#5C5C58] dark:text-[#9095A2]">{place.address}</div>}
                {place.openingHours && <div className="text-[11px] text-[#0D9488] dark:text-teal-300">Hours: {place.openingHours}</div>}
                <div className="flex items-center gap-2 pt-2">
                  {onRequestDirections && (
                    <button
                      type="button"
                      onClick={() => onRequestDirections(place)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#2563EB] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      <Navigation className="h-3 w-3" />
                      Directions
                    </button>
                  )}
                  <Link
                    to={`/place/${encodeURIComponent(place.id)}`}
                    state={{ place }}
                    className="inline-flex items-center justify-center gap-1 rounded-full border border-black/10 px-3 py-1.5 text-[11px] font-semibold text-[#141416] hover:bg-black/[0.04] dark:border-white/15 dark:text-[#F4F4F5] dark:hover:bg-white/[0.08]"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Details
                  </Link>
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {pickMode && !isNavigating && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-[400] -translate-x-1/2 rounded-full bg-[#172554]/90 px-4 py-1.5 text-xs font-semibold text-white shadow-lg">
          Click anywhere on the map to move your search center
        </div>
      )}
    </div>
  );
}
