import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, MapPin, Moon, Sun, LogOut, Trash2, ShieldCheck, AlertCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { useLocationContext } from '../hooks/useLocation';

export default function ProfilePage({ onOpenLocationPicker }) {
  const { user, profile, isGuest, isAdmin, logout, deleteAccount } = useAuth();
  const { dark, toggleTheme } = useTheme();
  const { location, radiusKm, setRadiusKm } = useLocationContext();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState(null);

  const handleDelete = async () => {
    setError(null);
    try {
      await deleteAccount();
      navigate('/');
    } catch (err) {
      setError(err.message || 'Could not delete account. Please sign in again and retry.');
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
        Profile &amp; Settings
      </h1>

      <div className="nn-card mt-6 rounded-[28px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-[16px] bg-[#141416] text-xl font-bold text-white dark:bg-[#2563EB]">
              {user ? (user.displayName || user.email || 'U')[0].toUpperCase() : <User className="h-7 w-7" />}
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F4F4F5]">
                {user ? user.displayName || profile?.displayName || 'NearNest User' : isGuest ? 'Guest Explorer' : 'Not Signed In'}
              </h2>
              <p className="text-sm text-[#5C5C58] dark:text-[#9095A2]">
                {user?.email || user?.phoneNumber || 'Sign in to sync favourites and post reviews'}
              </p>
            </div>
          </div>

          {!user ? (
            <Link to="/auth" className="rounded-full bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]">
              Sign In / Register
            </Link>
          ) : (
            <button
              type="button"
              onClick={async () => { await logout(); navigate('/'); }}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] px-4 py-2 text-sm font-semibold hover:bg-black/[0.04] dark:border-white/[0.12]"
            >
              <LogOut className="h-4 w-4" /> Logout
            </button>
          )}
        </div>

        {isAdmin && (
          <Link
            to="/admin"
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#141416] px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-[#141416]"
          >
            <ShieldCheck className="h-4 w-4 text-[#14B8A6]" /> Open Admin Dashboard
          </Link>
        )}
      </div>

      {/* Preferences */}
      <div className="nn-card mt-6 space-y-4 rounded-[28px] p-6">
        <h3 className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">Preferences</h3>

        <div className="flex items-center justify-between border-b border-black/[0.06] pb-4 dark:border-white/[0.08]">
          <div>
            <div className="text-sm font-semibold">Appearance</div>
            <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">Switch between light and dark theme</div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] px-4 py-2 text-xs font-semibold hover:bg-black/[0.03] dark:border-white/[0.12]"
          >
            {dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-[#2563EB]" />}
            {dark ? 'Light Mode' : 'Dark Mode'}
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-black/[0.06] pb-4 dark:border-white/[0.08]">
          <div>
            <div className="text-sm font-semibold">Default Location</div>
            <div className="flex items-center gap-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">
              <MapPin className="h-3.5 w-3.5" /> {location.label}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenLocationPicker}
            className="rounded-full border border-black/[0.1] px-4 py-2 text-xs font-semibold hover:border-[#2563EB] dark:border-white/[0.12]"
          >
            Change
          </button>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">Default Search Radius</div>
            <div className="text-xs text-[#5C5C58] dark:text-[#9095A2]">Applied across dashboard and explore map</div>
          </div>
          <select
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            aria-label="Default search radius"
            className="tnum rounded-full border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2 text-xs font-semibold outline-none dark:border-white/[0.12] dark:bg-[#1C1C20]"
          >
            {[1, 2, 5, 10, 20].map((r) => (
              <option key={r} value={r}>{r} km</option>
            ))}
          </select>
        </div>
      </div>

      {/* Danger Zone */}
      {user && (
        <div className="mt-6 rounded-[28px] border border-red-200 bg-red-50/40 p-6 dark:border-red-500/30 dark:bg-red-500/10">
          <h3 className="font-display text-base font-bold text-red-700 dark:text-red-400">Delete Account</h3>
          <p className="mt-1 text-xs text-red-600/80 dark:text-red-300/80">
            Permanently remove your Firebase Authentication account.
          </p>
          {error && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4" /> {error}
            </p>
          )}
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-600 hover:text-white dark:bg-[#141417]"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete My Account
            </button>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Confirm Permanent Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-full border border-black/[0.15] bg-white px-4 py-2 text-xs font-semibold text-[#5C5C58] dark:bg-[#141417] dark:text-[#9095A2]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
