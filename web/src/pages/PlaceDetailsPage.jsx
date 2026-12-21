import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  BadgeCheck,
  Clock,
  Flag,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Star,
  Store,
  Trash2,
} from 'lucide-react';
import { getCategoryMeta, ICON_MAP } from '../data/categories';
import { useLocationContext } from '../hooks/useLocation';
import { useUserData } from '../hooks/useUserData';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { haversineKm } from '../maps/mapProvider';
import NearNestMap from '../components/NearNestMap';
import ClaimBusinessModal from '../components/ClaimBusinessModal';
import { CopyMorphButton, LikeBurstButton, SPRINGS } from '../components/MotionPrimitives';

export default function PlaceDetailsPage() {
  const { id } = useParams();
  const decodedId = decodeURIComponent(id || '');
  const routerState = useLocation().state;
  const navigate = useNavigate();
  const { location } = useLocationContext();
  const { isFavourite, toggleFavourite, collections, addRecentlyViewed } = useUserData();
  const { user } = useAuth();

  const [place, setPlace] = useState(routerState?.place || null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(!routerState?.place);
  const [error, setError] = useState(null);
  const [selectedCollection, setSelectedCollection] = useState('Saved Places');
  const [toast, setToast] = useState(null);

  // Review create/edit
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  // Report modal
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Incorrect opening hours');
  const [reportDetails, setReportDetails] = useState('');
  const [claimOpen, setClaimOpen] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    if (!reportOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setReportOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reportOpen]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await api.business(decodedId);
        if (!active) return;
        const b = res.business;
        if (b) {
          b.distanceKm = b.distanceKm ?? haversineKm(location.lat, location.lon, b.lat, b.lon);
          setPlace(b);
          addRecentlyViewed(b);
        }
        setReviews(res.reviews || []);
      } catch (err) {
        if (!routerState?.place && active) setError(err.message || 'Could not load place details.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [decodedId, location.lat, location.lon, addRecentlyViewed, routerState?.place]);

  const handleShare = async () => {
    const shareData = {
      title: place?.name || 'NearNest Place',
      text: `Check out ${place?.name} on NearNest`,
      url: window.location.href,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // fall through to copy
      }
    }
    try {
      await navigator.clipboard?.writeText(window.location.href);
      showToast('Link copied to clipboard!');
    } catch {
      showToast('Copy the browser URL to share.');
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    setSubmittingReview(true);
    try {
      if (editingId) {
        await api.updateReview(editingId, { rating, comment });
        setReviews((prev) =>
          prev.map((r) => (r.id === editingId ? { ...r, rating, comment } : r))
        );
        setEditingId(null);
        setComment('');
        showToast('Review updated!');
      } else {
        const res = await api.createReview({
          placeId: place.id,
          placeName: place.name,
          category: place.category,
          rating,
          comment,
        });
        setReviews((prev) => [res.review, ...prev]);
        setComment('');
        showToast('Review submitted to Firestore!');
      }
    } catch (err) {
      showToast(err.message);
    } finally {
      setSubmittingReview(false);
    }
  };

  const startEditReview = (r) => {
    setEditingId(r.id);
    setRating(r.rating || 5);
    setComment(r.comment || '');
  };

  const handleDeleteReview = async (reviewId) => {
    try {
      await api.deleteReview(reviewId);
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      if (editingId === reviewId) {
        setEditingId(null);
        setComment('');
      }
      showToast('Review deleted.');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    try {
      await api.submitReport({
        targetType: 'incorrect_info',
        targetId: place.id,
        targetName: place.name,
        reason: reportReason,
        details: reportDetails,
      });
      setReportOpen(false);
      setReportDetails('');
      showToast('Thank you! Report sent to NearNest admins.');
    } catch (err) {
      showToast(err.message);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  if (error || !place) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="font-display text-lg font-bold text-[#141416] dark:text-[#F4F4F5]">Place not found</p>
        <p className="mt-2 text-sm text-[#5C5C58] dark:text-[#9095A2]">
          {error || 'This place could not be loaded.'}
        </p>
        <Link to="/explore" className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white">
          <ArrowLeft className="h-4 w-4" /> Back to Explore
        </Link>
      </div>
    );
  }

  const meta = getCategoryMeta(place.category);
  const Icon = ICON_MAP[meta.icon] || MapPin;
  const fav = isFavourite(place.id);
  const dist = place.distanceKm ?? haversineKm(location.lat, location.lon, place.lat, place.lon);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-5 right-5 z-50 rounded-full bg-[#141416] px-5 py-3 text-xs font-semibold text-white shadow-elevated dark:bg-white dark:text-[#141416]"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/explore'))}
        className="mb-4 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-[#5C5C58] transition hover:text-[#2563EB] dark:text-[#9095A2]"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Header Card */}
          <div className="nn-card rounded-[28px] p-6">
            <div className="flex flex-wrap items-start gap-4">
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[16px]"
                style={{ backgroundColor: meta.bgColor, color: meta.color }}
              >
                <Icon className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
                    {place.name}
                  </h1>
                  {place.verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/12 px-2.5 py-0.5 text-xs font-semibold text-[#0D9488] dark:text-teal-300">
                      <BadgeCheck className="h-3.5 w-3.5" /> Verified Listing
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#F7F7F5] px-2.5 py-0.5 text-xs font-semibold text-[#5C5C58] dark:bg-[#1C1C20] dark:text-[#9095A2]">
                      OpenStreetMap Data
                    </span>
                  )}
                </div>
                <p className="tnum mt-1 text-sm font-medium text-[#5C5C58] dark:text-[#9095A2]">
                  {place.subcategoryLabel || place.categoryLabel} · {dist.toFixed(2)} km away
                </p>
                <div className="mt-2 flex items-center gap-2 text-xs">
                  {place.rating != null ? (
                    <span className="tnum inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                      <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                      {Number(place.rating).toFixed(1)} ({place.reviewCount || reviews.length} NearNest reviews)
                    </span>
                  ) : (
                    <span className="text-[#8B8B87]">
                      No NearNest reviews yet (ratings are never invented for OSM listings)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <Link
                to={`/explore?routeTo=${encodeURIComponent(place.id)}&rLat=${place.lat}&rLon=${place.lon}&rName=${encodeURIComponent(place.name)}`}
                className="inline-flex items-center gap-2 rounded-full bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
              >
                <Navigation className="h-4 w-4" />
                Get Directions
              </Link>
              <LikeBurstButton
                active={fav}
                label={fav ? 'Saved' : 'Save'}
                onClick={() => toggleFavourite(place, selectedCollection)}
              />
              <select
                value={selectedCollection}
                onChange={(e) => setSelectedCollection(e.target.value)}
                aria-label="Choose collection"
                className="rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3.5 py-2.5 text-xs font-semibold outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
              >
                {collections.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <CopyMorphButton onCopy={handleShare} label="Share" copiedLabel="Copied" />
              {!place.verified && place.source !== 'verified_firestore' && (
                <button
                  type="button"
                  onClick={() => setClaimOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#14B8A6]/15 px-4 py-2.5 text-xs font-semibold text-[#0D9488] transition hover:bg-[#14B8A6] hover:text-white dark:text-teal-300"
                >
                  <Store className="h-3.5 w-3.5" /> Claim This Business
                </button>
              )}
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] px-3.5 py-2.5 text-xs font-semibold text-[#5C5C58] transition hover:border-amber-300 hover:text-amber-700 dark:border-white/[0.1] dark:text-[#9095A2]"
              >
                <Flag className="h-3.5 w-3.5" /> Report Info
              </button>
            </div>

            {/* Verified vs Unavailable Details */}
            <div className="mt-6 grid gap-3 border-t border-black/[0.06] pt-6 text-sm dark:border-white/[0.08] sm:grid-cols-2">
              <DetailRow icon={MapPin} label="Address" value={place.address} />
              <DetailRow icon={Phone} label="Phone" value={place.phone} href={place.phone ? `tel:${place.phone}` : null} />
              <DetailRow icon={Clock} label="Opening Hours" value={place.openingHours} />
              <DetailRow icon={Globe} label="Website" value={place.website} href={place.website} external />
            </div>

            {place.description && (
              <p className="mt-4 rounded-[14px] bg-[#F7F7F5] p-4 text-sm text-[#5C5C58] dark:bg-[#1C1C20] dark:text-[#9095A2]">
                {place.description}
              </p>
            )}
          </div>

          {/* Reviews Section */}
          <div className="nn-card rounded-[28px] p-6">
            <h2 className="tnum font-display text-lg font-bold text-[#141416] dark:text-[#F4F4F5]">
              Community Reviews ({reviews.length})
            </h2>

            <form
              onSubmit={handleSubmitReview}
              className="mt-4 space-y-3 rounded-[18px] bg-[#F7F7F5] p-4 dark:bg-[#1C1C20]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="mr-1 text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">
                    {editingId ? 'Edit rating:' : 'Your rating:'}
                  </span>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      aria-label={`Rate ${n} stars`}
                      className="p-0.5 transition hover:scale-110"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          n <= rating ? 'fill-amber-400 text-amber-400' : 'text-black/15 dark:text-white/20'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setComment('');
                    }}
                    className="text-xs font-semibold text-[#5C5C58] hover:text-[#141416]"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                required
                placeholder={user ? 'Share your honest experience about this place...' : 'Sign in to leave a review stored in Firebase...'}
                className="w-full rounded-[12px] border border-black/[0.08] bg-white p-3 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#141417]"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="rounded-full bg-[#141416] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#2563EB] disabled:opacity-60 dark:bg-[#2563EB]"
              >
                {user
                  ? submittingReview
                    ? 'Saving...'
                    : editingId
                    ? 'Update Review'
                    : 'Post Review'
                  : 'Sign In to Review'}
              </button>
            </form>

            <div className="mt-5 space-y-3">
              {reviews.length === 0 ? (
                <p className="text-sm text-[#5C5C58] dark:text-[#9095A2]">
                  No reviews yet. Be the first to review this place!
                </p>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="rounded-[16px] border border-black/[0.06] p-4 dark:border-white/[0.08]">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-bold text-[#141416] dark:text-[#F4F4F5]">
                          {r.userName || 'NearNest User'}
                        </div>
                        <div className="mt-0.5 flex items-center gap-0.5">
                          {Array.from({ length: r.rating || 5 }).map((_, i) => (
                            <Star key={i} className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          ))}
                        </div>
                      </div>
                      {user?.uid === r.userId && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditReview(r)}
                            className="rounded-full p-1.5 text-[#8B8B87] hover:bg-black/[0.05] hover:text-[#2563EB] dark:hover:bg-white/[0.08]"
                            title="Edit your review"
                            aria-label="Edit review"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteReview(r.id)}
                            className="rounded-full p-1.5 text-[#8B8B87] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15"
                            title="Delete your review"
                            aria-label="Delete review"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-[#5C5C58] dark:text-[#9095A2]">{r.comment}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Map Sidebar */}
        <div className="space-y-4">
          <div className="nn-card rounded-[28px] p-4">
            <h3 className="mb-3 px-1 font-display text-sm font-bold text-[#141416] dark:text-[#F4F4F5]">
              Map Location
            </h3>
            <NearNestMap
              center={{ lat: place.lat, lon: place.lon, label: place.name }}
              radiusKm={0}
              places={[place]}
              activePlaceId={place.id}
              className="h-72"
            />
            <p className="tnum mt-3 px-1 font-mono text-[11px] text-[#5C5C58] dark:text-[#9095A2]">
              {place.lat.toFixed(5)}, {place.lon.toFixed(5)}
            </p>
            <p className="px-1 text-[11px] text-[#8B8B87]">
              {place.attribution || '© OpenStreetMap contributors'}
            </p>
          </div>
        </div>
      </div>

      <ClaimBusinessModal shop={claimOpen ? place : null} onClose={() => setClaimOpen(false)} />

      {/* Report Modal */}
      <AnimatePresence>
        {reportOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setReportOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={SPRINGS.soft}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSubmitReport}
              className="w-full max-w-md space-y-4 rounded-[24px] border border-black/10 bg-white p-6 shadow-elevated dark:border-white/10 dark:bg-[#141417]"
            >
              <h3 className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                Report Incorrect Information
              </h3>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] p-2.5 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
              >
                <option>Incorrect opening hours</option>
                <option>Wrong phone number or website</option>
                <option>Permanently closed</option>
                <option>Wrong map location</option>
                <option>Inappropriate content</option>
              </select>
              <textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
                placeholder="Optional details to help moderators verify..."
                className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] p-3 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="rounded-full border border-black/10 px-4 py-2 text-xs font-semibold dark:border-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  Submit Report
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DetailRow({ icon: Icon, label, value, href, external }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[14px] bg-[#F7F7F5] p-3.5 dark:bg-[#1C1C20]">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
      <div className="min-w-0">
        <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#8B8B87]">{label}</div>
        {value ? (
          href ? (
            <a
              href={href}
              target={external ? '_blank' : undefined}
              rel={external ? 'noreferrer' : undefined}
              className="tnum block truncate font-medium text-[#2563EB] hover:underline dark:text-blue-400"
            >
              {value}
            </a>
          ) : (
            <div className="font-medium text-[#141416] dark:text-[#F4F4F5]">{value}</div>
          )
        ) : (
          <div className="text-xs italic text-[#8B8B87]">Not available</div>
        )}
      </div>
    </div>
  );
}
