import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import { api } from '../services/api';

const UserDataContext = createContext(null);

export function UserDataProvider({ children }) {
  const { user } = useAuth();
  const [favourites, setFavourites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nearnest-favourites') || '[]');
    } catch {
      return [];
    }
  });
  const [recentlyViewed, setRecentlyViewed] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nearnest-recent') || '[]');
    } catch {
      return [];
    }
  });
  const [searchHistory, setSearchHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nearnest-search-history') || '[]');
    } catch {
      return [];
    }
  });

  // Sync favourites from Firestore backend when signed in
  useEffect(() => {
    if (!user) return;
    api.listFavourites()
      .then((res) => {
        if (Array.isArray(res.favourites)) setFavourites(res.favourites);
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    try {
      localStorage.setItem('nearnest-favourites', JSON.stringify(favourites));
    } catch { /* ignore */ }
  }, [favourites]);

  useEffect(() => {
    try {
      localStorage.setItem('nearnest-recent', JSON.stringify(recentlyViewed.slice(0, 12)));
    } catch { /* ignore */ }
  }, [recentlyViewed]);

  useEffect(() => {
    try {
      localStorage.setItem('nearnest-search-history', JSON.stringify(searchHistory.slice(0, 12)));
    } catch { /* ignore */ }
  }, [searchHistory]);

  const isFavourite = useCallback(
    (placeId) => favourites.some((f) => (f.placeId || f.id) === placeId),
    [favourites]
  );

  const toggleFavourite = useCallback(
    async (place, collection = 'Saved Places') => {
      const pid = place.placeId || place.id;
      const existing = favourites.find((f) => (f.placeId || f.id) === pid);
      if (existing) {
        setFavourites((prev) => prev.filter((f) => (f.placeId || f.id) !== pid));
        if (user && existing.id) {
          api.removeFavourite(existing.id).catch(() => {});
        }
        return false;
      }
      const entry = {
        id: existing?.id || `local:${pid}`,
        placeId: pid,
        name: place.name,
        category: place.category,
        subcategory: place.subcategory || null,
        address: place.address || null,
        lat: place.lat,
        lon: place.lon,
        collection,
        source: place.source || 'openstreetmap',
        createdAt: new Date().toISOString(),
      };
      setFavourites((prev) => [entry, ...prev]);
      if (user) {
        try {
          const res = await api.addFavourite({
            placeId: pid,
            name: place.name,
            category: place.category,
            subcategory: place.subcategory,
            address: place.address,
            lat: place.lat,
            lon: place.lon,
            collection,
            source: place.source || 'openstreetmap',
          });
          if (res.favourite) {
            setFavourites((prev) => prev.map((f) => (f.placeId === pid ? res.favourite : f)));
          }
        } catch {
          // keep local optimistic copy
        }
      }
      return true;
    },
    [favourites, user]
  );

  const addRecentlyViewed = useCallback((place) => {
    if (!place?.id) return;
    setRecentlyViewed((prev) => {
      const filtered = prev.filter((p) => p.id !== place.id);
      return [{ ...place, viewedAt: new Date().toISOString() }, ...filtered].slice(0, 12);
    });
  }, []);

  const addSearchHistory = useCallback((term) => {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory((prev) => [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 12));
  }, []);

  const clearSearchHistory = useCallback(() => setSearchHistory([]), []);

  const collections = Array.from(new Set(['Saved Places', 'Favorites', 'Emergency', ...favourites.map((f) => f.collection || 'Saved Places')]));

  return (
    <UserDataContext.Provider
      value={{
        favourites,
        collections,
        recentlyViewed,
        searchHistory,
        isFavourite,
        toggleFavourite,
        addRecentlyViewed,
        addSearchHistory,
        clearSearchHistory,
      }}
    >
      {children}
    </UserDataContext.Provider>
  );
}

export function useUserData() {
  return useContext(UserDataContext);
}
