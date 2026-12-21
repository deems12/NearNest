import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search,
  MapPin,
  Navigation,
  Sparkles,
  ShieldCheck,
  Smartphone,
  Compass,
  Route,
  Heart,
  Layers,
  ArrowRight,
  CheckCircle2,
  Globe,
  Clock,
} from 'lucide-react';
import { CATEGORIES, ICON_MAP } from '../data/categories';
import { useLocationContext } from '../hooks/useLocation';
import { useUserData } from '../hooks/useUserData';
import Footer from '../components/Footer';
import { LivePulseDot, MagneticButton, SPRINGS } from '../components/MotionPrimitives';

export default function LandingPage({ onOpenLocationPicker }) {
  const [searchQuery, setSearchQuery] = useState('');
  const { location, detectGPS, detecting } = useLocationContext();
  const { addSearchHistory } = useUserData();
  const navigate = useNavigate();

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      addSearchHistory(searchQuery.trim());
      navigate(`/explore?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/explore');
    }
  };

  const features = [
    {
      icon: Globe,
      title: '100% OpenStreetMap',
      desc: 'Powered by Leaflet, Nominatim, Overpass API, and OSRM — zero Google Maps API keys or vendor lock-in.',
      accent: '#2563EB',
    },
    {
      icon: Route,
      title: 'Live Routes & Travel Time',
      desc: 'Calculate driving, walking, or cycling routes with distance, step-by-step guidance, and travel estimates.',
      accent: '#0D9488',
    },
    {
      icon: Sparkles,
      title: 'NearNest AI Assistant',
      desc: 'Ask naturally like "Find pharmacies within 2 km" and get factual results pulled from real nearby places.',
      accent: '#4F46E5',
    },
    {
      icon: Heart,
      title: 'Collections & Reviews',
      desc: 'Save favourites into custom lists, track recently viewed places, and share community reviews via Firebase.',
      accent: '#E11D48',
    },
    {
      icon: ShieldCheck,
      title: 'Verified Local Listings',
      desc: 'Admins can add and verify local businesses while clearly distinguishing community listings from OSM data.',
      accent: '#059669',
    },
    {
      icon: Layers,
      title: 'Fast & Privacy-First',
      desc: 'Smart caching, throttling, dark mode, guest browsing, and responsive web + Flutter Android/iOS apps.',
      accent: '#D97706',
    },
  ];

  const steps = [
    { num: '01', title: 'Set Your Location', desc: 'Auto-detect with GPS, search any address with Nominatim, or drop a pin right on the map.' },
    { num: '02', title: 'Discover Real Places', desc: 'Filter 8 categories and 31 services within 1 to 20 km using live OpenStreetMap Overpass data.' },
    { num: '03', title: 'Navigate & Save', desc: 'View verified details, compute OSRM routes, ask NearNest AI, and save places for later.' },
  ];

  return (
    <div className="min-h-screen">
      {/* Editorial Bento Hero — crisp light/dark neutral studio surface */}
      <section className="mx-auto max-w-7xl px-4 pb-14 pt-10 sm:px-6 sm:pt-14">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* Left Hero Card */}
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={SPRINGS.soft}
            className="nn-card flex flex-col justify-between rounded-[28px] p-7 sm:p-10 lg:col-span-7"
          >
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-[#F7F7F5] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-[#141416] dark:border-white/[0.1] dark:bg-[#1C1C20] dark:text-[#F4F4F5]">
                <LivePulseDot color="#14B8A6" />
                Live OpenStreetMap · Zero API Keys
              </div>

              <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.06] tracking-[-0.035em] text-[#141416] dark:text-[#F4F4F5] sm:text-5xl lg:text-[56px]">
                Discover Everything{' '}
                <span className="text-[#2563EB] dark:text-[#3B82F6]">Around You.</span>
              </h1>

              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#5C5C58] dark:text-[#9095A2] sm:text-base">
                Find real hospitals, restaurants, ATMs, EV chargers, pharmacies, schools, and local
                experts around you with live OpenStreetMap maps, OSRM routes, and NearNest AI.
              </p>

              {/* Search Bar */}
              <form
                onSubmit={handleSearch}
                className="mt-7 flex flex-col gap-2 rounded-[18px] border border-black/[0.08] bg-[#F7F7F5] p-2 dark:border-white/[0.1] dark:bg-[#0F0F12] sm:flex-row sm:items-center"
              >
                <button
                  type="button"
                  onClick={onOpenLocationPicker}
                  className="flex items-center gap-2 rounded-[12px] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#141416] shadow-sm transition hover:border-[#2563EB] dark:bg-[#1C1C20] dark:text-[#F4F4F5] sm:max-w-[175px] sm:shrink-0"
                  title="Change search location"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                  <span className="truncate">{location.label}</span>
                </button>
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B8B87]" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Hospitals, cafes, ATMs, mechanics..."
                    className="w-full rounded-[12px] bg-transparent py-2.5 pl-9 pr-3 text-sm text-[#141416] outline-none placeholder:text-[#8B8B87] dark:text-[#F4F4F5]"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-[12px] bg-[#141416] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2563EB] dark:bg-[#F4F4F5] dark:text-[#141416] dark:hover:bg-[#3B82F6] dark:hover:text-white"
                >
                  Search
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <MagneticButton
                onClick={() => navigate('/explore')}
                className="inline-flex items-center justify-center rounded-full bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-[#1D4ED8]"
              >
                <Compass className="h-4 w-4" />
                Explore Nearby Services
              </MagneticButton>

              <button
                type="button"
                onClick={async () => {
                  await detectGPS();
                  navigate('/explore');
                }}
                disabled={detecting}
                className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] bg-white px-5 py-3 text-sm font-semibold text-[#141416] transition hover:bg-black/[0.03] disabled:opacity-60 dark:border-white/[0.12] dark:bg-[#1C1C20] dark:text-[#F4F4F5] dark:hover:bg-white/[0.08]"
              >
                <Navigation className="h-4 w-4 text-[#14B8A6]" />
                {detecting ? 'Detecting GPS...' : 'Use GPS'}
              </button>

              <Link
                to="/assistant"
                className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] bg-white px-5 py-3 text-sm font-semibold text-[#141416] transition hover:bg-black/[0.03] dark:border-white/[0.12] dark:bg-[#1C1C20] dark:text-[#F4F4F5] dark:hover:bg-white/[0.08]"
              >
                <Sparkles className="h-4 w-4 text-[#4F46E5]" />
                NearNest AI
              </Link>
            </div>
          </motion.div>

          {/* Right Live Bento Grid */}
          <div className="grid grid-cols-2 gap-4 lg:col-span-5">
            {/* Dark Telemetry Radar Card */}
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ ...SPRINGS.soft, delay: 0.08 }}
              onClick={() => navigate('/explore')}
              className="col-span-2 flex cursor-pointer items-center justify-between overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#141417] p-6 text-white shadow-soft transition hover:border-[#2563EB]/50"
            >
              <div>
                <span className="nn-section-tag border-white/10 text-[#9095A2]">01 · LIVE RADAR</span>
                <div className="mt-3 font-display text-2xl font-extrabold tracking-tight">
                  8 Categories · <span className="tnum font-mono text-[#14B8A6]">31</span> Services
                </div>
                <p className="mt-1 text-xs text-[#9095A2]">
                  Real-time Overpass queries centered on {location.label}
                </p>
              </div>
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
                <span className="nn-radar-ring absolute h-16 w-16 rounded-full border border-[#14B8A6]/50" />
                <span className="absolute h-10 w-10 rounded-full border border-[#2563EB]/40" />
                <span className="relative flex h-4 w-4 items-center justify-center rounded-full bg-[#2563EB] shadow-lg shadow-blue-500/60">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                </span>
              </div>
            </motion.div>

            {/* Quick Category Bento Tiles */}
            {[
              { title: 'Healthcare', sub: 'Hospitals & Rx', color: '#E11D48', bg: '#FFE4E6', cat: 'healthcare', metric: 'ER' },
              { title: 'Food & Cafes', sub: 'Dining nearby', color: '#EA580C', bg: '#FFEDD5', cat: 'food', metric: '24/7' },
              { title: 'Transit & EV', sub: 'Fuel & Charging', color: '#0D9488', bg: '#CCFBF1', cat: 'transportation', metric: 'OSRM' },
              { title: 'Banking', sub: 'ATMs & Banks', color: '#2563EB', bg: '#DBEAFE', cat: 'banking', metric: 'LIVE' },
            ].map((tile, idx) => (
              <motion.button
                key={tile.title}
                type="button"
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...SPRINGS.soft, delay: 0.14 + idx * 0.05 }}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate(`/explore?category=${tile.cat}`)}
                className="nn-card flex flex-col justify-between rounded-[24px] p-5 text-left"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-[12px]"
                    style={{ backgroundColor: tile.bg, color: tile.color }}
                  >
                    <MapPin className="h-5 w-5" />
                  </span>
                  <span className="tnum font-mono text-[10px] font-bold tracking-wider text-[#8B8B87]">
                    {tile.metric}
                  </span>
                </div>
                <div className="mt-4">
                  <div className="font-display text-[15px] font-bold text-[#141416] dark:text-[#F4F4F5]">
                    {tile.title}
                  </div>
                  <div className="mt-0.5 text-xs text-[#5C5C58] dark:text-[#9095A2]">{tile.sub}</div>
                </div>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      {/* Popular Categories */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <span className="nn-section-tag text-[#2563EB]">02 · Resource Categories</span>
            <h2 className="mt-3 font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5] sm:text-3xl">
              Everything you need, mapped live
            </h2>
          </div>
          <Link
            to="/explore"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#141416] transition hover:text-[#2563EB] dark:text-[#F4F4F5]"
          >
            Open Interactive Map <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((cat, idx) => {
            const Icon = ICON_MAP[cat.icon] || MapPin;
            return (
              <motion.div
                key={cat.id}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ ...SPRINGS.soft, delay: idx * 0.03 }}
                whileHover={{ y: -3 }}
              >
                <Link
                  to={`/explore?category=${cat.id}`}
                  className="nn-card group flex h-full flex-col rounded-[24px] p-5 transition-colors hover:!border-black/15 dark:hover:!border-white/20"
                >
                  <div
                    className="flex h-11 w-11 items-center justify-center rounded-[12px] transition-transform duration-200 group-hover:scale-105"
                    style={{ backgroundColor: cat.bgColor, color: cat.color }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">
                    {cat.name}
                  </h3>
                  <p className="mt-1 flex-1 text-xs leading-relaxed text-[#5C5C58] dark:text-[#9095A2]">
                    {cat.description}
                  </p>
                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    {cat.subcategories.slice(0, 3).map((sub) => (
                      <span
                        key={sub.id}
                        className="rounded-full bg-[#F7F7F5] px-2.5 py-0.5 text-[10px] font-semibold text-[#5C5C58] dark:bg-[#1C1C20] dark:text-[#9095A2]"
                      >
                        {sub.name}
                      </span>
                    ))}
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Real-time discovery showcase */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="nn-card grid items-center gap-8 rounded-[28px] p-7 sm:p-10 lg:grid-cols-2">
          <div>
            <span className="nn-section-tag text-[#0D9488]">03 · Factual &amp; Verified</span>
            <h2 className="mt-3 font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5] sm:text-3xl">
              Real OpenStreetMap discovery, zero fake listings
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#5C5C58] dark:text-[#9095A2]">
              NearNest never shows fabricated placeholder businesses. Jump straight to your Home
              Dashboard to view verified Firestore listings alongside real hospitals, restaurants,
              pharmacies, and services around{' '}
              <strong className="text-[#141416] dark:text-[#F4F4F5]">{location.label}</strong>.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-[#141416] dark:text-[#F4F4F5]">
              {[
                'Real-time Overpass API queries with smart caching & rate-limit protection',
                'Clear badge separation between OSM community data and verified listings',
                'No invented ratings — ratings appear only from genuine NearNest reviews',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#14B8A6]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-full bg-[#141416] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2563EB] dark:bg-[#F4F4F5] dark:text-[#141416] dark:hover:bg-[#3B82F6] dark:hover:text-white"
              >
                Open Home Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/explore"
                className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] px-5 py-2.5 text-sm font-semibold text-[#141416] transition hover:bg-black/[0.03] dark:border-white/[0.12] dark:text-[#F4F4F5]"
              >
                Browse Live Map
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            {[
              { label: 'Radius Presets', value: '1–20 km', icon: Compass },
              { label: 'Route Profiles', value: '3 Modes', icon: Route },
              { label: 'Response Cache', value: 'TTL + Limit', icon: Clock },
              { label: 'Google API Key', value: 'Not Used', icon: ShieldCheck },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded-[18px] border border-black/[0.06] bg-[#F7F7F5] p-5 dark:border-white/[0.08] dark:bg-[#1C1C20]"
              >
                <m.icon className="h-4 w-4 text-[#2563EB]" />
                <div className="tnum mt-3 font-display text-xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
                  {m.value}
                </div>
                <div className="mt-0.5 text-xs font-medium text-[#5C5C58] dark:text-[#9095A2]">{m.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="text-center">
          <span className="nn-section-tag text-[#2563EB]">04 · How It Works</span>
          <h2 className="mt-3 font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5] sm:text-3xl">
            From search to doorstep in seconds
          </h2>
        </div>
        <div className="mt-9 grid gap-4 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.num} className="nn-card rounded-[24px] p-6">
              <span className="tnum inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#141416] font-mono text-xs font-bold text-white dark:bg-[#2563EB]">
                {s.num}
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-[#141416] dark:text-[#F4F4F5]">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C5C58] dark:text-[#9095A2]">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Platform Features */}
      <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6">
        <div className="text-center">
          <span className="nn-section-tag text-[#0D9488]">05 · Capabilities</span>
          <h2 className="mt-3 font-display text-2xl font-extrabold text-[#141416] dark:text-[#F4F4F5] sm:text-3xl">
            Built for real-world local discovery
          </h2>
        </div>
        <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, desc, accent }) => (
            <div key={title} className="nn-card rounded-[24px] p-6">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-[12px]"
                style={{ backgroundColor: `${accent}18`, color: accent }}
              >
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-base font-bold text-[#141416] dark:text-[#F4F4F5]">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5C5C58] dark:text-[#9095A2]">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Mobile App Promo */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#141417] p-8 text-white shadow-elevated sm:p-12">
          <div className="grid items-center gap-8 md:grid-cols-2">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold">
                <Smartphone className="h-3.5 w-3.5 text-[#14B8A6]" />
                Android &amp; iOS Ready · Flutter
              </div>
              <h2 className="mt-4 font-display text-2xl font-extrabold sm:text-3xl">
                Carry NearNest everywhere you go
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#9095A2]">
                Our companion Flutter mobile app brings Material 3 polish, native GPS via Geolocator,
                interactive flutter_map tiles, Firebase sync, and NearNest AI right to your pocket.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/explore"
                  className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#141416] transition hover:bg-[#2563EB] hover:text-white"
                >
                  Try Web App Now
                </Link>
                <Link
                  to="/auth"
                  className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  Create Free Account
                </Link>
              </div>
            </div>
            <div className="flex justify-center md:justify-end">
              <div className="w-64 rounded-[28px] border border-white/15 bg-[#09090B] p-4 shadow-2xl">
                <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-white/20" />
                <div className="space-y-2.5 rounded-[18px] border border-white/[0.08] bg-[#141417] p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs font-bold text-white">NearNest Mobile</span>
                    <LivePulseDot color="#14B8A6" />
                  </div>
                  <div className="font-mono text-[10px] text-[#9095A2]">flutter_map · geolocator · M3</div>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[10px] font-semibold">
                    <Link to="/explore?category=healthcare" className="rounded-[10px] bg-white/[0.06] px-2.5 py-2 text-center hover:bg-white/15">🏥 Hospitals</Link>
                    <Link to="/explore?category=food" className="rounded-[10px] bg-white/[0.06] px-2.5 py-2 text-center hover:bg-white/15">🍽️ Food</Link>
                    <Link to="/explore?category=transportation" className="rounded-[10px] bg-white/[0.06] px-2.5 py-2 text-center hover:bg-white/15">⛽ Fuel &amp; EV</Link>
                    <Link to="/assistant" className="rounded-[10px] bg-white/[0.06] px-2.5 py-2 text-center hover:bg-white/15">✨ AI Help</Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
