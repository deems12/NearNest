import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ShieldCheck, X, CheckCircle2, AlertCircle, Store } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { shopsApi } from '../services/shopsApi';
import { SPRINGS } from './MotionPrimitives';

export default function ClaimBusinessModal({ shop, onClose, onClaimed }) {
  const { user } = useAuth();
  const [ownerPhone, setOwnerPhone] = useState(user?.phoneNumber || '');
  const [verificationMethod, setVerificationMethod] = useState('phone_verification');
  const [verificationProof, setVerificationProof] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!shop) return;
    setSubmitted(false);
    setError(null);
    setVerificationProof('');
    setNotes('');
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shop, onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await shopsApi.submitClaim({
        osmId: shop.claimedOsmId || shop.id,
        shopName: shop.name,
        category: shop.category || 'local_services',
        subcategory: shop.subcategory || null,
        address: shop.address || null,
        lat: Number(shop.lat),
        lon: Number(shop.lon),
        phone: shop.phone || null,
        website: shop.website || null,
        openingHours: shop.openingHours || null,
        ownerPhone: ownerPhone.trim(),
        verificationMethod,
        verificationProof: verificationProof.trim(),
        notes: notes.trim() || null,
      });
      setSubmitted(true);
      onClaimed?.(shop);
    } catch (err) {
      setError(err.message || 'Could not submit ownership claim.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {shop && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={SPRINGS.soft}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-[24px] border border-black/10 bg-white shadow-elevated dark:border-white/10 dark:bg-[#141417]"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#14B8A6]/15 text-[#0D9488]">
                  <Store className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                    Claim This Business
                  </h3>
                  <p className="text-[11px] text-[#5C5C58] dark:text-[#9095A2]">{shop.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close claim dialog"
                className="rounded-full p-1.5 text-[#8B8B87] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5">
              {!user ? (
                <div className="space-y-4 text-center py-4">
                  <ShieldCheck className="mx-auto h-10 w-10 text-[#2563EB]" />
                  <div>
                    <p className="font-display text-sm font-bold text-[#141416] dark:text-[#F4F4F5]">
                      Sign in required to verify ownership
                    </p>
                    <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#9095A2]">
                      To protect real businesses, claims must be linked to a verified NearNest account and approved by an admin.
                    </p>
                  </div>
                  <Link
                    to="/auth"
                    onClick={onClose}
                    className="inline-block rounded-full bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    Sign In / Register as Owner
                  </Link>
                </div>
              ) : submitted ? (
                <div className="space-y-3 py-4 text-center">
                  <CheckCircle2 className="mx-auto h-11 w-11 text-[#14B8A6]" />
                  <h4 className="font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                    Claim submitted for admin verification!
                  </h4>
                  <p className="text-xs text-[#5C5C58] dark:text-[#9095A2]">
                    This shop remains visible as a <strong>Discovered Nearby Shop</strong> until an admin approves your ownership proof. Track status anytime in your Seller Dashboard.
                  </p>
                  <div className="flex justify-center gap-2 pt-2">
                    <Link
                      to="/seller"
                      onClick={onClose}
                      className="rounded-full bg-[#141416] px-5 py-2 text-xs font-semibold text-white dark:bg-[#2563EB]"
                    >
                      Open Seller Dashboard
                    </Link>
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-full border border-black/10 px-4 py-2 text-xs font-semibold dark:border-white/10"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div className="rounded-[14px] bg-[#F7F7F5] p-3 text-xs text-[#5C5C58] dark:bg-[#1C1C20] dark:text-[#9095A2]">
                    <div className="font-semibold text-[#141416] dark:text-[#F4F4F5]">{shop.name}</div>
                    <div className="mt-0.5">{shop.address || 'Address: Not available'}</div>
                    <div className="tnum mt-0.5 font-mono text-[10px]">
                      GPS: {Number(shop.lat).toFixed(5)}, {Number(shop.lon).toFixed(5)} · Ref: {shop.claimedOsmId || shop.id}
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 rounded-[12px] bg-red-50 p-3 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">
                      Owner Contact Phone
                    </label>
                    <input
                      type="tel"
                      required
                      value={ownerPhone}
                      onChange={(e) => setOwnerPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="tnum mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">
                      Ownership Verification Method
                    </label>
                    <select
                      value={verificationMethod}
                      onChange={(e) => setVerificationMethod(e.target.value)}
                      className="mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
                    >
                      <option value="phone_verification">Business Phone Verification</option>
                      <option value="business_license">GST / Trade License Number</option>
                      <option value="domain_email">Official Business Domain Email</option>
                      <option value="storefront_photo">Storefront Signage / Photo URL</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">
                      Verification Proof Details
                    </label>
                    <input
                      type="text"
                      required
                      value={verificationProof}
                      onChange={(e) => setVerificationProof(e.target.value)}
                      placeholder={
                        verificationMethod === 'business_license'
                          ? 'Enter GSTIN or trade license ID'
                          : verificationMethod === 'domain_email'
                          ? 'owner@yourbusiness.com'
                          : verificationMethod === 'storefront_photo'
                          ? 'Paste link to storefront signage photo'
                          : 'Enter official phone number listed for the shop'
                      }
                      className="mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">
                      Additional Notes (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Any helpful details for NearNest admins verifying ownership..."
                      className="mt-1 w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3 py-2 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]"
                    />
                  </div>

                  <p className="text-[11px] text-[#8B8B87]">
                    Ownership is manually verified before this shop is linked to your Seller Dashboard and upgraded to a <strong>Registered NearNest Shop</strong>.
                  </p>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-full border border-black/10 px-4 py-2 text-xs font-semibold dark:border-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-full bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                    >
                      {busy ? 'Submitting...' : 'Submit Claim for Review'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
