# NearNest — Nearby Resource Finder

**Tagline:** *Discover Everything Around You.*

[![Live Website](https://img.shields.io/badge/Live_Website-deems12.github.io%2FNearNest-2563EB?style=for-the-badge&logo=googlechrome&logoColor=white)](https://deems12.github.io/NearNest/)
[![CI Tests](https://github.com/deems12/NearNest/actions/workflows/ci.yml/badge.svg)](https://github.com/deems12/NearNest/actions)

### 🌐 Live Website
**[Open NearNest Web App → https://deems12.github.io/NearNest/](https://deems12.github.io/NearNest/)**

NearNest is a complete, modern, responsive location-based resource discovery platform built **without Google Maps API keys**. It combines OpenStreetMap tiles, Nominatim geocoding, Overpass API nearby discovery, and OSRM route directions with Firebase Authentication/Firestore and a Python FastAPI backend across:

1. **React Website** (`web/`) — Vite, Tailwind CSS, React Router, Lucide React, Framer Motion, React Leaflet
2. **React Admin Dashboard** (`web/src/admin/`) — Separate admin shell at `/admin`
3. **Python FastAPI Backend** (`backend/`) — Modular API with caching, throttling, rate limiting, Firebase Admin SDK, and NearNest AI
4. **Flutter Mobile App** (`mobile/`) — Android & iOS Material 3 app with `flutter_map`, `geolocator`, `latlong2`, and Firebase

---

## Project Structure

```text
NearNest/
├── web/
│   ├── src/
│   │   ├── components/   # Logo, Navbar, Footer, PlaceCard, NearNestMap, LocationPickerModal
│   │   ├── pages/        # Landing, HomeDashboard, Explore, PlaceDetails, Auth, Favourites, AI, Profile
│   │   ├── maps/         # Reusable OSM service layer (Nominatim, Overpass, OSRM) & Leaflet icons
│   │   ├── services/     # FastAPI client with Firebase ID token injection
│   │   ├── firebase/     # Firebase Auth, Firestore, Storage, FCM initialization
│   │   ├── hooks/        # useAuth, useLocation, useTheme, useUserData
│   │   ├── data/         # 8 canonical categories & 31 OSM-tagged subcategories
│   │   └── admin/        # Separate React Admin Dashboard (/admin)
│   └── .env.example
├── mobile/
│   ├── lib/
│   │   ├── screens/      # Splash, Onboarding, Auth, Home, ExploreMap, Search, Details, AI, Favourites, Notifications, Profile
│   │   ├── widgets/      # BrandLogo, PlaceCard
│   │   ├── models/       # PlaceModel, CategoryModel, RouteResult
│   │   ├── services/     # NearNestApiService (FastAPI + OSM fallback), LocationService (Geolocator)
│   │   ├── providers/    # AppState (ChangeNotifier)
│   │   └── firebase/     # FirebaseBootstrap
│   └── pubspec.yaml
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── routes/       # discovery.py, user_actions.py, admin.py
│   │   ├── services/     # osm_service.py, firestore_service.py, geo.py, cache_and_limits.py
│   │   ├── models/       # categories.py
│   │   ├── schemas/      # common.py
│   │   ├── database/     # firebase.py
│   │   └── ai/           # assistant.py (NearNest AI)
│   ├── tests/            # test_api.py
│   ├── requirements.txt
│   └── .env.example
├── firestore.rules
├── firestore.indexes.json
├── storage.rules
└── README.md
```

---

## Color Palette & Branding

| Token | Hex |
|---|---|
| Primary | `#2563EB` |
| Secondary | `#14B8A6` |
| Background | `#F8FAFC` |
| Dark Navy | `#172554` |
| Text | `#1E293B` |
| Secondary Text | `#64748B` |

Light and dark themes are supported across both React and Flutter.

---

## Zero Google Maps API Key Architecture

| Capability | Open-Source Service |
|---|---|
| Map Tiles | OpenStreetMap (`tile.openstreetmap.org`) |
| Web Interactive Map | Leaflet + React Leaflet |
| Mobile Interactive Map | `flutter_map` + `latlong2` |
| Address Search & Reverse Geocoding | Nominatim |
| Nearby Places & Facilities | Overpass API (with fallback mirror) |
| Route Directions & Travel Time | OSRM |

> **Important Usage Policy Notice:** Public OpenStreetMap tile, Nominatim, Overpass, and OSRM instances are shared community services with rate limits and usage policies. NearNest implements response caching, request throttling, and configurable provider URLs via environment variables. For high-traffic commercial deployments, self-host these services or configure a commercial OSM-compatible provider. Always preserve `© OpenStreetMap contributors` attribution.
>
> **Data Integrity:** NearNest never fabricates business listings or invents ratings for OpenStreetMap places. Ratings appear strictly from genuine user reviews stored in Firestore.

---

## Installation & Local Development

### 1. Python FastAPI Backend

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Interactive OpenAPI docs: `http://localhost:8000/docs`

Key endpoints:
- `GET /api/health`
- `GET /api/categories`
- `GET /api/nearby?lat=&lon=&radius=&category=&subcategory=&sort=&has_hours=`
- `GET /api/search?q=&lat=&lon=&radius=&category=`
- `GET /api/businesses/{id}`
- `GET /api/geocode?q=`
- `GET /api/reverse-geocode?lat=&lon=`
- `GET /api/directions?start_lat=&start_lon=&end_lat=&end_lon=&profile=driving|walking|cycling`
- `GET /api/recommendations?lat=&lon=&radius=`
- `POST /api/ai-assistant`
- `POST /api/reviews` · `PATCH /api/reviews/{id}` · `DELETE /api/reviews/{id}` (Protected)
- `GET /api/favourites` · `POST /api/favourites` · `DELETE /api/favourites/{id}` (Protected)
- `POST /api/reports` (Protected)
- `GET /api/admin/analytics` + full CRUD for verified businesses, reviews, reports, settings (Admin only)

Run backend tests:
```bash
cd backend
pytest
```

### 2. React Website & Admin Dashboard

```bash
cd web
npm install
cp .env.example .env
npm run dev
```

- Website: `http://localhost:5173`
- Explore Map: `http://localhost:5173/explore`
- Home Dashboard: `http://localhost:5173/dashboard`
- NearNest AI: `http://localhost:5173/assistant`
- Admin Dashboard: `http://localhost:5173/admin`

> Note: Public OpenStreetMap discovery works out of the box (even before adding Firebase keys!). Add your `VITE_FIREBASE_*` keys to `web/.env` to enable Email/Google/Phone OTP auth, Firestore reviews/favourites, and the Admin Console.

### 3. Firebase Setup

1. Create a Firebase project at [https://console.firebase.google.com](https://console.firebase.google.com).
2. Enable **Authentication** (Email/Password, Google, Phone).
3. Create **Cloud Firestore** database and deploy rules & indexes:
   ```bash
   firebase deploy --only firestore:rules,firestore.indexes,storage
   ```
4. Enable **Firebase Storage** (for review images) and **Cloud Messaging** (optional notifications).
5. Generate a service account key for FastAPI and set `FIREBASE_SERVICE_ACCOUNT_PATH` (or inline JSON) in `backend/.env`.
6. To grant Admin Dashboard access, add your Firebase Auth `uid` as a document in the `adminUsers` collection (`{ "active": true, "email": "you@domain.com" }`) OR add your email to `ADMIN_EMAILS` in `backend/.env`.

### 4. Flutter Mobile App (Android & iOS)

```bash
cd mobile
flutter pub get
# Optional: connect Firebase project
flutterfire configure
# Run on emulator/device (override API_BASE_URL for physical devices)
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8000
```

Required platform permissions:
- **Android (`AndroidManifest.xml`)**: `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `INTERNET`
- **iOS (`Info.plist`)**: `NSLocationWhenInUseUsageDescription`

---

## Deployment

- **Backend**: Deploy `backend/` to Cloud Run, Render, Fly.io, or Railway using `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set `CORS_ORIGINS` to your production web URL.
- **Website & Admin**: Run `npm run build` inside `web/` and deploy `web/dist/` to Firebase Hosting, Vercel, or Netlify with SPA fallback routing to `index.html`.
- **Mobile**: Build release artifacts with `flutter build appbundle` (Google Play) or `flutter build ipa` (App Store).

---

## License & Attribution

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Geocoding powered by Nominatim, nearby POI discovery powered by Overpass API, and routing powered by OSRM.
