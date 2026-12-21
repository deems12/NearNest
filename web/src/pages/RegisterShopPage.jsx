import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { Store, Search, CheckCircle2, AlertCircle, Navigation, ArrowRight } from 'lucide-react';
import { CATEGORIES } from '../data/categories';
import { useAuth } from '../hooks/useAuth';
import { useLocationContext } from '../hooks/useLocation';
import { geocodeAddress, reverseGeocodeCoords, MAP_CONFIG } from '../maps/mapProvider';
import { createUserLocationIcon } from '../maps/mapIcons';
import { marketplaceApi } from '../services/marketplaceApi';

function MapMove({ center }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: true });
  }, [center, map]);
  return null;
}

function PinDropper({ onPick }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function RegisterShopPage() {
  const { user, registerEmail, setRole } = useAuth();
  const { location, hasResolvedLocation } = useLocationContext();
  const navigate = useNavigate();

  const initialLat = hasResolvedLocation ? location.lat : 20.5937;
  const initialLon = hasResolvedLocation ? location.lon : 78.9629;

  const [form, setForm] = useState({
    ownerName: user?.displayName || '',
    email: user?.email || '',
    phone: user?.phoneNumber || '',
    password: '',
    businessName: '',
    category: 'shopping',
    description: '',
    address: '',
    city: '',
    postalCode: '',
    openingHours: 'Mon-Sat 09:00-21:00',
    logoUrl: '',
    coverImageUrl: '',
    photosText: '',
    verificationDocsText: '',
  });
  const [pin, setPin] = useState([initialLat, initialLon]);
  const [addrQuery, setAddrQuery] = useState('');
  const [addrMatches, setAddrMatches] = useState([]);
  const [locating, setLocating] = useState(false);
  const [uploadedPhotos, setUploadedPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (hasResolvedLocation) setPin([location.lat, location.lon]);
  }, [hasResolvedLocation, location.lat, location.lon]);

  const handleAddrSearch = async () => {
    if (addrQuery.trim().length < 2) return;
    const rows = await geocodeAddress(addrQuery, 5);
    setAddrMatches(rows);
  };

  const fillAddressFromPin = async (lat, lon) => {
    try {
      const rev = await reverseGeocodeCoords(lat, lon);
      const a = rev.address || {};
      const street = [a.house_number, a.road || a.pedestrian, a.neighbourhood || a.suburb].filter(Boolean).join(', ');
      setForm((prev) => ({
        ...prev,
        address: street || rev.shortAddress || prev.address,
        city: a.city || a.town || a.village || a.state_district || prev.city,
        postalCode: a.postcode || prev.postalCode,
      }));
    } catch {
      // Ignore reverse-geocode hiccups
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        setPin([lat, lon]);
        await fillAddressFromPin(lat, lon);
        setLocating(false);
      },
      () => {
        setError('Could not access current GPS location. Check browser permissions.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 2 - uploadedPhotos.length);
    for (const file of files) {
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 800;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.7));
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
      setUploadedPhotos((prev) => [...prev, dataUrl].slice(0, 2));
    }
    e.target.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      // If not signed in yet, create the Firebase Auth account immediately
      if (!user) {
        if (!form.password || form.password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        await registerEmail(form.ownerName, form.email, form.password);
      }

      await marketplaceApi.registerShopOwner({
        ownerName: form.ownerName.trim(),
        email: (user?.email || form.email).trim(),
        phone: form.phone.trim(),
        businessName: form.businessName.trim(),
        category: form.category,
        description: form.description.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        postalCode: form.postalCode.trim(),
        lat: Number(pin[0]),
        lon: Number(pin[1]),
        openingHours: form.openingHours.trim() || null,
        logoUrl: form.logoUrl.trim() || null,
        coverImageUrl: form.coverImageUrl.trim() || null,
        photos: [
          ...uploadedPhotos,
          ...form.photosText.split(',').map((s) => s.trim()).filter(Boolean),
        ],
        verificationDocs: form.verificationDocsText.split(',').map((s) => s.trim()).filter(Boolean),
      });

      setRole('shop_owner');
      setSuccess(true);
      setTimeout(() => navigate('/seller'), 1400);
    } catch (err) {
      setError(err.message || 'Could not complete shop registration.');
    } finally {
      setBusy(false);
    }
  };

  if (success) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <div className="nn-card rounded-[28px] p-10">
          <CheckCircle2 className="mx-auto h-12 w-12 text-[#14B8A6]" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Shop Registered!</h1>
          <p className="mt-2 text-sm text-[#5C5C58] dark:text-[#9095A2]">
            Your shop-owner account is active immediately and your business is now <strong>pending admin approval</strong>. Redirecting to your Seller Dashboard...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#141416] text-[#14B8A6]">
          <Store className="h-6 w-6" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
            Register Your Shop
          </h1>
          <p className="text-sm text-[#5C5C58] dark:text-[#9095A2]">
            Immediate access to your Shop Owner Dashboard. Shops, products, and services go live after admin verification.
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-[14px] bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-12">
        {/* Left: Details */}
        <div className="nn-card space-y-4 rounded-[28px] p-6 lg:col-span-7">
          <h2 className="font-display text-base font-bold">Owner &amp; Business Details</h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <input required placeholder="Owner full name" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <input required type="tel" placeholder="Phone number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="tnum rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input required type="email" disabled={Boolean(user?.email)} placeholder="Email address" value={user?.email || form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] disabled:opacity-70 dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            {!user && (
              <input required type="password" minLength={6} placeholder="Password (min 6 chars)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input required placeholder="Business / Shop name" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]">
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          <textarea rows={3} placeholder="Business description & specialties..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">Shop Address &amp; Location</span>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locating}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#14B8A6]/15 px-3 py-1.5 text-xs font-bold text-[#0D9488] transition hover:bg-[#14B8A6]/25 disabled:opacity-60"
            >
              <Navigation className="h-3.5 w-3.5" />
              {locating ? 'Detecting GPS...' : 'Use Current Location'}
            </button>
          </div>
          <input required placeholder="Street address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />

          <div className="grid gap-3 sm:grid-cols-3">
            <input required placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <input required placeholder="Postal code" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} className="tnum rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <input placeholder="Opening hours" value={form.openingHours} onChange={(e) => setForm({ ...form, openingHours: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB] dark:border-white/[0.1] dark:bg-[#1C1C20]" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input placeholder="Shop logo URL (optional)" value={form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]" />
            <input placeholder="Cover image URL (optional)" value={form.coverImageUrl} onChange={(e) => setForm({ ...form, coverImageUrl: e.target.value })} className="rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">Shop Photos (up to 2 photos)</span>
              {uploadedPhotos.length < 2 && (
                <label className="cursor-pointer rounded-full bg-[#2563EB]/10 px-3 py-1 text-xs font-bold text-[#2563EB] hover:bg-[#2563EB]/20">
                  + Upload Photo
                  <input type="file" accept="image/*" multiple onChange={handlePhotoUpload} className="hidden" />
                </label>
              )}
            </div>
            {uploadedPhotos.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {uploadedPhotos.map((src, idx) => (
                  <div key={idx} className="relative overflow-hidden rounded-[12px] border border-black/[0.1] dark:border-white/[0.1]">
                    <img src={src} alt={`Shop ${idx + 1}`} className="h-24 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setUploadedPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute right-1.5 top-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
            <input placeholder="Additional shop photo URLs (comma-separated, optional)" value={form.photosText} onChange={(e) => setForm({ ...form, photosText: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]" />
          </div>
          <input placeholder="Verification document URLs or GST/license IDs (comma-separated)" value={form.verificationDocsText} onChange={(e) => setForm({ ...form, verificationDocsText: e.target.value })} className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] px-3.5 py-2.5 text-sm outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]" />

          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#2563EB] py-3 text-sm font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {busy ? 'Registering Shop...' : 'Register Shop & Open Seller Dashboard'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {/* Right: OpenStreetMap Location Selector */}
        <div className="nn-card flex flex-col gap-3 rounded-[28px] p-5 lg:col-span-5">
          <h2 className="font-display text-base font-bold">Select Shop Location (OSM)</h2>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8B8B87]" />
              <input
                value={addrQuery}
                onChange={(e) => setAddrQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddrSearch();
                  }
                }}
                placeholder="Search address (Nominatim)..."
                className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] py-2 pl-9 pr-3 text-xs outline-none dark:border-white/[0.1] dark:bg-[#1C1C20]"
              />
            </div>
            <button type="button" onClick={handleAddrSearch} className="rounded-[12px] bg-[#141416] px-3 py-2 text-xs font-semibold text-white dark:bg-[#2563EB]">
              Find
            </button>
          </div>

          {addrMatches.length > 0 && (
            <div className="max-h-32 divide-y divide-black/[0.06] overflow-y-auto rounded-[12px] border border-black/[0.08] dark:divide-white/[0.08] dark:border-white/[0.1]">
              {addrMatches.map((m, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => {
                    setPin([m.lat, m.lon]);
                    setForm((f) => ({ ...f, address: f.address || m.displayName.split(',').slice(0, 3).join(', ') }));
                    setAddrMatches([]);
                  }}
                  className="block w-full px-3 py-2 text-left text-[11px] hover:bg-[#2563EB]/10"
                >
                  {m.displayName}
                </button>
              ))}
            </div>
          )}

          <div className="h-80 overflow-hidden rounded-[16px] border border-black/[0.08] dark:border-white/[0.1]">
            <MapContainer center={pin} zoom={14} className="h-full w-full">
              <TileLayer url={MAP_CONFIG.tileUrl} attribution={MAP_CONFIG.tileAttribution} />
              <MapMove center={pin} />
              <PinDropper onPick={(lat, lon) => setPin([lat, lon])} />
              <Marker position={pin} icon={createUserLocationIcon()} />
            </MapContainer>
          </div>

          <div className="flex items-center justify-between text-xs text-[#5C5C58] dark:text-[#9095A2]">
            <span className="tnum font-mono">
              {pin[0].toFixed(5)}, {pin[1].toFixed(5)}
            </span>
            {hasResolvedLocation && (
              <button
                type="button"
                onClick={() => setPin([location.lat, location.lon])}
                className="inline-flex items-center gap-1 font-semibold text-[#14B8A6]"
              >
                <Navigation className="h-3 w-3" /> Use My GPS
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#8B8B87]">
            Click anywhere on the map to adjust your shop marker. Only admin-approved shops appear publicly.
          </p>
        </div>
      </form>
    </div>
  );
}
