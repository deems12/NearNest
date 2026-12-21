import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  Compass,
  LayoutDashboard,
  Sparkles,
  Heart,
  MapPin,
  Navigation,
  Moon,
  Sun,
  User,
  ShieldCheck,
  CornerDownLeft,
  Store,
} from 'lucide-react';
import { CATEGORIES, ICON_MAP } from '../data/categories';
import { useTheme } from '../hooks/useTheme';
import { useLocationContext } from '../hooks/useLocation';
import { SPRINGS } from './MotionPrimitives';

export default function CommandPalette({ open, onClose, onOpenLocationPicker }) {
  const navigate = useNavigate();
  const { dark, toggleTheme } = useTheme();
  const { detectGPS } = useLocationContext();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef(null);

  const actions = useMemo(
    () => [
      { id: 'nav-explore', group: 'Navigate', label: 'Open Interactive Map', icon: Compass, run: () => navigate('/explore') },
      { id: 'nav-shops', group: 'Navigate', label: 'Nearby Shops (Auto-Discovery)', icon: Store, run: () => navigate('/nearby-shops') },
      { id: 'nav-market', group: 'Navigate', label: 'Marketplace (Approved Products & Services)', icon: Store, run: () => navigate('/marketplace') },
      { id: 'nav-reg-shop', group: 'Navigate', label: 'Register Your Shop (Become a Partner)', icon: Store, run: () => navigate('/register-shop') },
      { id: 'nav-seller', group: 'Navigate', label: 'Seller Dashboard (Claimed & Owned Shops)', icon: Store, run: () => navigate('/seller') },
      { id: 'nav-dashboard', group: 'Navigate', label: 'Home Dashboard', icon: LayoutDashboard, run: () => navigate('/dashboard') },
      { id: 'nav-ai', group: 'Navigate', label: 'Ask NearNest AI', icon: Sparkles, run: () => navigate('/assistant') },
      { id: 'nav-favs', group: 'Navigate', label: 'Saved Places & Collections', icon: Heart, run: () => navigate('/favourites') },
      { id: 'nav-profile', group: 'Navigate', label: 'Profile & Settings', icon: User, run: () => navigate('/profile') },
      { id: 'nav-admin', group: 'Navigate', label: 'Admin Dashboard', icon: ShieldCheck, run: () => navigate('/admin') },
      { id: 'act-loc', group: 'Quick Actions', label: 'Change Search Location', icon: MapPin, run: () => onOpenLocationPicker?.() },
      { id: 'act-gps', group: 'Quick Actions', label: 'Detect Current GPS Location', icon: Navigation, run: async () => { await detectGPS(); navigate('/explore'); } },
      { id: 'act-theme', group: 'Quick Actions', label: dark ? 'Switch to Light Mode' : 'Switch to Dark Mode', icon: dark ? Sun : Moon, run: () => toggleTheme() },
      ...CATEGORIES.map((c) => ({
        id: `cat-${c.id}`,
        group: 'Categories',
        label: `Find nearby ${c.name}`,
        sub: c.subcategories.map((s) => s.name).join(', '),
        icon: ICON_MAP[c.icon] || MapPin,
        color: c.color,
        run: () => navigate(`/explore?category=${c.id}`),
      })),
    ],
    [navigate, onOpenLocationPicker, detectGPS, dark, toggleTheme]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        (a.sub || '').toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIdx]) {
        e.preventDefault();
        filtered[activeIdx].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIdx, onClose]);

  const execute = (item) => {
    item.run();
    onClose();
  };

  const searchDirectly = () => {
    if (query.trim()) {
      navigate(`/explore?q=${encodeURIComponent(query.trim())}`);
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[60] flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -6 }}
            transition={SPRINGS.soft}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl overflow-hidden rounded-[24px] border border-black/10 bg-white shadow-elevated dark:border-white/10 dark:bg-[#141417]"
          >
            <div className="flex items-center gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.08]">
              <Search className="h-4.5 w-4.5 shrink-0 text-[#8B8B87]" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a page, category, action, or place search..."
                className="flex-1 bg-transparent text-sm text-[#141416] outline-none placeholder:text-[#8B8B87] dark:text-[#F4F4F5]"
              />
              <kbd className="rounded-md border border-black/10 bg-[#F7F7F5] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5C5C58] dark:border-white/10 dark:bg-[#1C1C20] dark:text-[#9095A2]">
                ESC
              </kbd>
            </div>

            <div className="max-h-[54vh] overflow-y-auto p-2">
              {query.trim() && (
                <button
                  onClick={searchDirectly}
                  className="mb-1 flex w-full items-center justify-between rounded-[12px] bg-[#2563EB]/10 px-3 py-2.5 text-left text-sm font-semibold text-[#2563EB] transition hover:bg-[#2563EB]/15 dark:text-blue-400"
                >
                  <span className="inline-flex items-center gap-2">
                    <Search className="h-4 w-4" />
                    Search &ldquo;{query.trim()}&rdquo; on OpenStreetMap
                  </span>
                  <CornerDownLeft className="h-3.5 w-3.5" />
                </button>
              )}

              {filtered.length === 0 ? (
                <p className="px-3 py-8 text-center text-xs text-[#8B8B87]">
                  No quick commands match. Press Enter or click above to search nearby places.
                </p>
              ) : (
                filtered.map((item, idx) => {
                  const Icon = item.icon;
                  const isActive = idx === activeIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => execute(item)}
                      className="relative flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-sm transition-colors"
                    >
                      {isActive && (
                        <motion.span
                          layoutId="cmd-active-pill"
                          transition={SPRINGS.follow}
                          className="absolute inset-0 -z-0 rounded-[12px] bg-black/[0.05] dark:bg-white/[0.07]"
                        />
                      )}
                      <span
                        className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-black/[0.04] text-[#141416] dark:bg-white/[0.06] dark:text-[#F4F4F5]"
                        style={item.color ? { color: item.color } : undefined}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="relative z-10 flex-1 min-w-0">
                        <span className="block truncate font-semibold text-[#141416] dark:text-[#F4F4F5]">
                          {item.label}
                        </span>
                        {item.sub && (
                          <span className="block truncate text-[11px] text-[#8B8B87]">{item.sub}</span>
                        )}
                      </span>
                      <span className="relative z-10 rounded-full border border-black/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#8B8B87] dark:border-white/[0.08]">
                        {item.group}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
