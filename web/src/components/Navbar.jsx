import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  MapPin,
  Search,
  Sparkles,
  Heart,
  Moon,
  Sun,
  Menu,
  X,
  User,
  LogOut,
  ShieldCheck,
  Compass,
  LayoutDashboard,
  Store,
} from 'lucide-react';
import Logo from './Logo';
import { useTheme } from '../hooks/useTheme';
import { useAuth } from '../hooks/useAuth';
import { useLocationContext } from '../hooks/useLocation';
import { LivePulseDot, SPRINGS } from './MotionPrimitives';

export default function Navbar({ onOpenLocationPicker, onOpenCommandPalette }) {
  const { dark, toggleTheme } = useTheme();
  const { user, isGuest, isAdmin, logout } = useAuth();
  const { location, isLiveTracking } = useLocationContext();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const navItems = [
    { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/nearby-shops', label: 'Shops', icon: Store },
    { to: '/marketplace', label: 'Market', icon: Store },
    { to: '/favourites', label: 'Saved', icon: Heart },
    { to: '/assistant', label: 'AI', icon: Sparkles },
  ];

  const handleLogout = async () => {
    await logout();
    setMenuOpen(false);
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-white/85 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#0F0F12]/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Link to="/" className="shrink-0">
            <Logo compact />
          </Link>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onOpenLocationPicker}
            className="hidden items-center gap-2 rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3 py-1.5 text-xs font-semibold text-[#141416] transition hover:border-black/20 dark:border-white/[0.1] dark:bg-[#1C1C20] dark:text-[#F4F4F5] dark:hover:border-white/25 lg:flex"
            title={
              isLiveTracking
                ? `Live GPS tracking active${location.accuracyMeters ? ` (±${location.accuracyMeters} m)` : ''} · ${location.fullAddress}`
                : location.fullAddress
            }
          >
            <LivePulseDot
              color={
                isLiveTracking
                  ? '#14B8A6'
                  : location.source === 'ip_approx'
                  ? '#F59E0B'
                  : location.source === 'pending'
                  ? '#8B8B87'
                  : '#2563EB'
              }
            />
            <span className="max-w-[160px] truncate">{location.label}</span>
            {isLiveTracking && (
              <span className="rounded-full bg-[#14B8A6]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#0D9488] dark:text-teal-300">
                Live
              </span>
            )}
          </motion.button>
        </div>

        {/* Rubber-dock style shared-element pill navigation */}
        <nav className="hidden items-center gap-0.5 rounded-full border border-black/[0.06] bg-[#EEEEEA]/80 p-1 dark:border-white/[0.08] dark:bg-[#141417] md:flex">
          {navItems.map(({ to, label, icon: Icon }) => {
            const active = pathname === to || (to === '/explore' && pathname.startsWith('/place/'));
            return (
              <NavLink
                key={to}
                to={to}
                className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                  active
                    ? 'text-[#141416] dark:text-[#F4F4F5]'
                    : 'text-[#5C5C58] hover:text-[#141416] dark:text-[#9095A2] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active-pill"
                    transition={SPRINGS.settle}
                    className="absolute inset-0 -z-0 rounded-full bg-white shadow-sm dark:bg-[#1C1C20]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="hidden h-9 items-center gap-2 rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3 text-xs font-medium text-[#5C5C58] transition hover:border-black/20 hover:text-[#141416] dark:border-white/[0.1] dark:bg-[#1C1C20] dark:text-[#9095A2] dark:hover:text-[#F4F4F5] sm:inline-flex"
            title="Quick Command Palette (Ctrl+K)"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Search</span>
            <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5C5C58] shadow-sm dark:bg-[#0F0F12] dark:text-[#9095A2]">
              ⌘K
            </kbd>
          </button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={toggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.08] bg-white text-[#5C5C58] transition hover:border-black/20 hover:text-[#141416] dark:border-white/[0.1] dark:bg-[#1C1C20] dark:text-[#9095A2] dark:hover:text-[#F4F4F5]"
            title="Toggle light/dark theme"
            aria-label="Toggle theme"
          >
            <AnimatePresence mode="wait" initial={false}>
              {dark ? (
                <motion.span
                  key="sun"
                  initial={{ opacity: 0, rotate: -45, scale: 0.7 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 45, scale: 0.7 }}
                  transition={{ duration: 0.16 }}
                >
                  <Sun className="h-4 w-4 text-amber-400" />
                </motion.span>
              ) : (
                <motion.span
                  key="moon"
                  initial={{ opacity: 0, rotate: 45, scale: 0.7 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: -45, scale: 0.7 }}
                  transition={{ duration: 0.16 }}
                >
                  <Moon className="h-4 w-4" />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>

          {isAdmin && (
            <Link
              to="/admin"
              className="hidden h-9 items-center gap-1.5 rounded-full bg-[#141416] px-3.5 text-xs font-semibold text-white transition hover:bg-black/80 dark:bg-white dark:text-[#141416] sm:inline-flex"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#14B8A6]" />
              Admin
            </Link>
          )}

          {user ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                to="/profile"
                className="flex h-9 items-center gap-2 rounded-full border border-black/[0.08] bg-white pl-1.5 pr-3 text-xs font-semibold transition hover:border-black/20 dark:border-white/[0.1] dark:bg-[#1C1C20]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2563EB] text-[11px] font-bold text-white">
                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                </span>
                <span className="max-w-[90px] truncate">{user.displayName || 'Profile'}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.08] text-[#5C5C58] transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-white/[0.1] dark:text-[#9095A2] dark:hover:bg-red-500/15 dark:hover:text-red-400"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              {isGuest && (
                <span className="rounded-full bg-teal-500/10 px-2.5 py-1 text-[11px] font-semibold text-[#0D9488] dark:text-teal-300">
                  Guest
                </span>
              )}
              <Link
                to="/auth"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#141416] px-4 text-xs font-semibold text-white transition hover:bg-[#2563EB] dark:bg-[#F4F4F5] dark:text-[#141416] dark:hover:bg-[#3B82F6] dark:hover:text-white"
              >
                <User className="h-3.5 w-3.5" />
                Sign In
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.08] text-[#141416] dark:border-white/[0.1] dark:text-[#F4F4F5] md:hidden"
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-t border-black/[0.06] bg-white dark:border-white/[0.08] dark:bg-[#0F0F12] md:hidden"
          >
            <div className="space-y-1 px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenLocationPicker();
                }}
                className="mb-2 flex w-full items-center gap-2 rounded-[12px] border border-black/[0.08] bg-[#F7F7F5] px-3 py-2.5 text-left text-xs font-semibold dark:border-white/[0.1] dark:bg-[#1C1C20]"
              >
                <MapPin className="h-4 w-4 text-[#2563EB]" />
                <span className="truncate">{location.label}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenCommandPalette();
                }}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-sm font-semibold text-[#5C5C58] hover:bg-black/[0.04] dark:text-[#9095A2] dark:hover:bg-white/[0.06]"
              >
                <Search className="h-4 w-4 text-[#2563EB]" />
                Quick Search (⌘K)
              </button>
              {navItems.map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-sm font-semibold text-[#141416] hover:bg-black/[0.04] dark:text-[#F4F4F5] dark:hover:bg-white/[0.06]"
                >
                  <Icon className="h-4 w-4 text-[#2563EB]" />
                  {label}
                </Link>
              ))}
              <Link
                to="/admin"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-sm font-semibold text-[#141416] hover:bg-black/[0.04] dark:text-[#F4F4F5] dark:hover:bg-white/[0.06]"
              >
                <ShieldCheck className="h-4 w-4 text-[#14B8A6]" />
                Admin Dashboard
              </Link>
              <Link
                to={user ? '/profile' : '/auth'}
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-sm font-bold text-[#2563EB] hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-white/[0.06]"
              >
                <User className="h-4 w-4" />
                {user ? 'Profile & Settings' : 'Sign In / Register'}
              </Link>
              {user && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
