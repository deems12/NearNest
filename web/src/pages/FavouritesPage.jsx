import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Heart, Clock, Trash2, MapPin, Navigation } from 'lucide-react';
import { useUserData } from '../hooks/useUserData';
import { getCategoryMeta } from '../data/categories';
import { SPRINGS } from '../components/MotionPrimitives';

export default function FavouritesPage() {
  const { favourites, collections, recentlyViewed, toggleFavourite } = useUserData();
  const [tab, setTab] = useState('saved');
  const [selectedCollection, setSelectedCollection] = useState('All');

  const visibleFavs =
    selectedCollection === 'All'
      ? favourites
      : favourites.filter((f) => (f.collection || 'Saved Places') === selectedCollection);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
            Saved Places &amp; History
          </h1>
          <p className="mt-1 text-sm text-[#5C5C58] dark:text-[#9095A2]">
            Your favourite locations, custom collections, and recently viewed places.
          </p>
        </div>

        <div className="inline-flex rounded-full border border-black/[0.08] bg-[#EEEEEA] p-1 dark:border-white/[0.1] dark:bg-[#141417]">
          {[
            { id: 'saved', label: `Saved (${favourites.length})`, icon: Heart },
            { id: 'recent', label: `Recent (${recentlyViewed.length})`, icon: Clock },
          ].map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              onClick={() => setTab(id)}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                tab === id ? 'text-white' : 'text-[#5C5C58] dark:text-[#9095A2]'
              }`}
            >
              {tab === id && (
                <motion.span
                  layoutId="fav-tab-pill"
                  transition={SPRINGS.settle}
                  className="absolute inset-0 rounded-full bg-[#141416] dark:bg-[#2563EB]"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" />
              <span className="tnum relative z-10">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {tab === 'saved' ? (
        <div className="mt-6">
          <div className="mb-5 flex flex-wrap gap-2">
            {['All', ...collections].map((col) => (
              <button
                type="button"
                key={col}
                onClick={() => setSelectedCollection(col)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  selectedCollection === col
                    ? 'bg-[#2563EB] text-white'
                    : 'border border-black/[0.08] bg-white text-[#5C5C58] hover:border-black/20 dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#9095A2]'
                }`}
              >
                {col}
              </button>
            ))}
          </div>

          {visibleFavs.length === 0 ? (
            <div className="nn-card rounded-[28px] p-12 text-center">
              <Heart className="mx-auto h-10 w-10 text-[#8B8B87]" />
              <p className="mt-3 font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                No saved places yet
              </p>
              <p className="mt-1 text-sm text-[#5C5C58] dark:text-[#9095A2]">
                Explore the map and tap the heart icon on places you want to save.
              </p>
              <Link
                to="/explore"
                className="mt-5 inline-block rounded-full bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Explore Nearby
              </Link>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleFavs.map((f) => {
                const meta = getCategoryMeta(f.category);
                return (
                  <div key={f.placeId || f.id} className="nn-card rounded-[22px] p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                          style={{ backgroundColor: meta.bgColor, color: meta.color }}
                        >
                          {f.collection || 'Saved Places'}
                        </span>
                        <h3 className="mt-2 truncate font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                          {f.name}
                        </h3>
                        {f.address && (
                          <p className="mt-1 flex items-center gap-1 truncate text-xs text-[#5C5C58] dark:text-[#9095A2]">
                            <MapPin className="h-3.5 w-3.5 shrink-0" /> {f.address}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFavourite(f)}
                        className="rounded-full p-1.5 text-[#8B8B87] transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/15"
                        title="Remove favourite"
                        aria-label="Remove favourite"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-4 flex items-center gap-2">
                      <Link
                        to={`/explore?routeTo=${encodeURIComponent(f.placeId || f.id)}&rLat=${f.lat}&rLon=${f.lon}&rName=${encodeURIComponent(f.name)}`}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                      >
                        <Navigation className="h-3.5 w-3.5" /> Directions
                      </Link>
                      <Link
                        to={`/place/${encodeURIComponent(f.placeId || f.id)}`}
                        className="rounded-full border border-black/[0.1] px-4 py-2 text-xs font-semibold transition hover:bg-black/[0.04] dark:border-white/[0.12]"
                      >
                        Details
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {recentlyViewed.length === 0 ? (
            <div className="nn-card col-span-full rounded-[24px] p-10 text-center text-sm text-[#5C5C58] dark:text-[#9095A2]">
              No recently viewed places yet.
            </div>
          ) : (
            recentlyViewed.map((p) => (
              <Link
                key={p.id}
                to={`/place/${encodeURIComponent(p.id)}`}
                state={{ place: p }}
                className="nn-card rounded-[22px] p-5 transition hover:-translate-y-0.5 hover:!border-[#2563EB]/40"
              >
                <div className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">{p.name}</div>
                <div className="mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">{p.subcategoryLabel || p.categoryLabel}</div>
                {p.address && <div className="mt-2 truncate text-xs text-[#8B8B87]">{p.address}</div>}
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}
