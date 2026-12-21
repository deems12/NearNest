import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Sparkles, Send, MapPin, Navigation, RotateCcw } from 'lucide-react';
import { useLocationContext } from '../hooks/useLocation';
import { api } from '../services/api';
import { fetchNearbyPlaces } from '../maps/mapProvider';
import { LivePulseDot, SPRINGS } from '../components/MotionPrimitives';

const STARTERS = [
  'Find the nearest hospital',
  'Show restaurants within 3 km',
  'Find ATMs near me',
  'Find petrol pumps within 5 km',
  'Compare nearby pharmacies',
  'Find cafes within 2 km',
];

function localParseFallback(query) {
  const q = query.toLowerCase();
  const radiusMatch = q.match(/(\d+(?:\.\d+)?)\s*km/);
  const radiusKm = radiusMatch ? Math.min(Math.max(parseFloat(radiusMatch[1]), 0.5), 20) : 5;
  let category = 'all';
  let subcategory;
  if (q.includes('hospital')) { category = 'healthcare'; subcategory = 'hospitals'; }
  else if (q.includes('pharmac') || q.includes('chemist')) { category = 'healthcare'; subcategory = 'pharmacies'; }
  else if (q.includes('restaurant') || q.includes('food')) { category = 'food'; subcategory = 'restaurants'; }
  else if (q.includes('cafe') || q.includes('coffee')) { category = 'food'; subcategory = 'cafes'; }
  else if (q.includes('atm')) { category = 'banking'; subcategory = 'atms'; }
  else if (q.includes('petrol') || q.includes('fuel')) { category = 'transportation'; subcategory = 'petrol_pumps'; }
  else if (q.includes('ev') || q.includes('charg')) { category = 'transportation'; subcategory = 'ev_charging'; }
  else if (q.includes('school')) { category = 'education'; subcategory = 'schools'; }
  else if (q.includes('police')) { category = 'government'; subcategory = 'police'; }
  return { category, subcategory, radiusKm };
}

export default function AIAssistantPage() {
  const { location } = useLocationContext();
  const welcomeMessage = () => [
    {
      role: 'assistant',
      text: `Hi! I'm **NearNest AI**. Ask me anything about real places around **${location.label}** — I query live OpenStreetMap and verified NearNest listings, and never invent business information.`,
      places: [],
      suggestions: STARTERS.slice(0, 4),
    },
  ];

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState(welcomeMessage);

  const sendMessage = async (text) => {
    const query = (text ?? input).trim();
    if (!query || loading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: query }]);
    setLoading(true);
    try {
      let data;
      try {
        data = await api.askAssistant({ query, lat: location.lat, lon: location.lon });
      } catch {
        const parsed = localParseFallback(query);
        const res = await fetchNearbyPlaces({
          lat: location.lat,
          lon: location.lon,
          radius: parsed.radiusKm,
          category: parsed.category,
          subcategory: parsed.subcategory,
          limit: 6,
        });
        const places = (res.places || []).slice(0, 8);
        const wantsRating = /\b(best|top|star|5|rating|rated|recommend)\b/i.test(query);
        if (wantsRating) {
          places.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
        }
        const summaryLines = places.slice(0, 5).map((p) =>
          `• **${p.name}** — ${p.rating ? `★ ${p.rating}/5` : 'Not rated yet'} (${p.distanceKm?.toFixed(2) ?? '?'} km)`
        ).join('\n');
        data = {
          reply: places.length
            ? `${wantsRating ? 'Recommended places based on 5-star ratings & distance' : `I found **${places.length}** real places`} within ${parsed.radiusKm} km of ${location.label}:\n${summaryLines}`
            : `No matching places found within ${parsed.radiusKm} km of ${location.label}.`,
          places,
          suggestions: STARTERS.slice(0, 4),
        };
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply,
          places: data.places || [],
          suggestions: data.suggestions || [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Sorry, I couldn't complete that search: ${err.message}`, places: [] },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-4xl flex-col px-4 py-5 sm:px-6">
      <div className="nn-card mb-4 flex items-center justify-between rounded-[20px] px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#141416] text-white dark:bg-[#2563EB]">
            <Sparkles className="h-5 w-5 text-[#14B8A6] dark:text-white" />
          </div>
          <div>
            <h1 className="font-display text-base font-extrabold text-[#141416] dark:text-[#F4F4F5]">NearNest AI</h1>
            <p className="flex items-center gap-1.5 text-xs text-[#5C5C58] dark:text-[#9095A2]">
              <LivePulseDot color="#14B8A6" />
              Grounded discovery near {location.label}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full bg-teal-500/12 px-3 py-1 text-[11px] font-semibold text-[#0D9488] dark:text-teal-300 sm:inline-block">
            100% Real OSM Data
          </span>
          <button
            type="button"
            onClick={() => setMessages(welcomeMessage())}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] text-[#5C5C58] transition hover:bg-black/[0.04] dark:border-white/[0.1] dark:text-[#9095A2]"
            title="Clear chat"
            aria-label="Clear chat"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Chat Area */}
      <div className="nn-card flex-1 space-y-4 overflow-y-auto rounded-[24px] p-4 sm:p-5">
        {messages.map((m, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRINGS.soft}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-[20px] px-4 py-3 text-sm leading-relaxed sm:max-w-[82%] ${
                m.role === 'user'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#F7F7F5] text-[#141416] dark:bg-[#1C1C20] dark:text-[#F4F4F5]'
              }`}
            >
              <div
                className="whitespace-pre-line"
                dangerouslySetInnerHTML={{
                  __html: m.text
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>'),
                }}
              />

              {m.places?.length > 0 && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {m.places.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-[14px] border border-black/[0.08] bg-white p-3 text-xs text-[#141416] dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F4F4F5]"
                    >
                      <div className="font-display font-bold">{p.name}</div>
                      <div className="tnum mt-0.5 text-[11px] text-[#5C5C58] dark:text-[#9095A2]">
                        {p.subcategoryLabel || p.categoryLabel}
                        {p.distanceKm != null ? ` · ${p.distanceKm.toFixed(2)} km` : ''}
                      </div>
                      {p.address && (
                        <div className="mt-1 flex items-center gap-1 truncate text-[11px] text-[#8B8B87]">
                          <MapPin className="h-3 w-3 shrink-0" /> {p.address}
                        </div>
                      )}
                      <div className="mt-2.5 flex gap-1.5">
                        <Link
                          to={`/explore?routeTo=${encodeURIComponent(p.id)}&rLat=${p.lat}&rLon=${p.lon}&rName=${encodeURIComponent(p.name)}`}
                          className="inline-flex items-center gap-1 rounded-full bg-[#2563EB] px-2.5 py-1 text-[10px] font-semibold text-white"
                        >
                          <Navigation className="h-3 w-3" /> Route
                        </Link>
                        <Link
                          to={`/place/${encodeURIComponent(p.id)}`}
                          state={{ place: p }}
                          className="rounded-full border border-black/[0.1] px-2.5 py-1 text-[10px] font-semibold dark:border-white/[0.12]"
                        >
                          Details
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {m.suggestions?.length > 0 && idx === messages.length - 1 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {m.suggestions.map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => sendMessage(s)}
                      className="rounded-full border border-black/[0.1] bg-white px-3 py-1 text-[11px] font-semibold text-[#2563EB] transition hover:bg-[#2563EB] hover:text-white dark:border-white/[0.12] dark:bg-[#141417] dark:text-blue-400"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        ))}

        {/* Shimmer Live Activity Thinking Indicator */}
        {loading && (
          <div className="flex justify-start">
            <div className="nn-shimmer inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-[#5C5C58] dark:text-[#9095A2]">
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
              Querying live OpenStreetMap places...
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask NearNest AI: e.g. 'Find pharmacies within 2 km'..."
          className="nn-card flex-1 rounded-full px-5 py-3 text-sm outline-none focus:!border-[#2563EB]"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-2 rounded-full bg-[#141416] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#2563EB] disabled:opacity-50 dark:bg-[#2563EB]"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
