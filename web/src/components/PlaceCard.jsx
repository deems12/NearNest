import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MapPin, Clock, Phone, Navigation, BadgeCheck, Star } from 'lucide-react';
import { getCategoryMeta, ICON_MAP } from '../data/categories';
import { useUserData } from '../hooks/useUserData';
import { LikeBurstButton, SPRINGS } from './MotionPrimitives';

export default function PlaceCard({ place, onSelect, onDirections, compact = false, isActive = false }) {
  const { isFavourite, toggleFavourite } = useUserData();
  const fav = isFavourite(place.id);
  const meta = getCategoryMeta(place.category);
  const Icon = ICON_MAP[meta.icon] || MapPin;

  return (
    <motion.div
      layout
      whileHover={{ y: -2 }}
      transition={SPRINGS.soft}
      onClick={() => onSelect?.(place)}
      className={`nn-card group cursor-pointer rounded-[22px] p-4 transition-colors ${
        isActive
          ? '!border-[#2563EB] ring-2 ring-[#2563EB]/20'
          : 'hover:!border-black/15 dark:hover:!border-white/20'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {/* Concentric inner tile radius: 22 - 8 = 14px */}
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] transition-transform duration-200 group-hover:scale-105"
            style={{ backgroundColor: meta.bgColor, color: meta.color }}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate font-display text-[14px] font-bold text-[#141416] dark:text-[#F4F4F5]">
                {place.name}
              </h3>
              {place.verified && (
                <BadgeCheck className="h-4 w-4 shrink-0 text-[#14B8A6]" title="Verified NearNest listing" />
              )}
            </div>
            <p className="mt-0.5 text-xs font-medium text-[#5C5C58] dark:text-[#9095A2]">
              {place.subcategoryLabel || place.categoryLabel || meta.name}
              {place.cuisine ? ` · ${place.cuisine.replace(/_/g, ' ')}` : ''}
            </p>
          </div>
        </div>

        <LikeBurstButton
          size="sm"
          active={fav}
          onClick={() => toggleFavourite(place)}
        />
      </div>

      <div className="mt-3 space-y-1.5 text-xs text-[#5C5C58] dark:text-[#9095A2]">
        {place.address && (
          <div className="flex items-center gap-1.5 truncate">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#8B8B87]" />
            <span className="truncate">{place.address}</span>
          </div>
        )}
        {!compact && place.openingHours && (
          <div className="flex items-center gap-1.5 truncate">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[#14B8A6]" />
            <span className="truncate">{place.openingHours}</span>
          </div>
        )}
        {!compact && place.phone && (
          <div className="flex items-center gap-1.5 truncate">
            <Phone className="h-3.5 w-3.5 shrink-0 text-[#8B8B87]" />
            <span className="tnum truncate">{place.phone}</span>
          </div>
        )}
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.06]">
        <div className="flex items-center gap-2 text-xs">
          {place.distanceKm != null && (
            <span className="tnum rounded-full bg-[#2563EB]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
              {place.distanceKm < 1 ? `${Math.round(place.distanceKm * 1000)} m` : `${place.distanceKm.toFixed(2)} km`}
            </span>
          )}
          {place.rating != null ? (
            <span className="tnum inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {Number(place.rating).toFixed(1)} ({place.reviewCount})
            </span>
          ) : (
            <span className="text-[11px] text-[#8B8B87]">OSM</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onDirections && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDirections(place);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[#14B8A6]/12 px-3 py-1 text-[11px] font-semibold text-[#0D9488] transition hover:bg-[#14B8A6] hover:text-white dark:text-teal-300"
            >
              <Navigation className="h-3 w-3" />
              Route
            </button>
          )}
          <Link
            to={`/place/${encodeURIComponent(place.id)}`}
            state={{ place }}
            onClick={(e) => e.stopPropagation()}
            className="rounded-full bg-[#141416] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#2563EB] dark:bg-white/[0.1] dark:text-[#F4F4F5] dark:hover:bg-[#3B82F6]"
          >
            Details
          </Link>
        </div>
      </div>
    </motion.div>
  );
}
