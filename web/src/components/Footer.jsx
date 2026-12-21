import { Link } from 'react-router-dom';
import Logo from './Logo';

export default function Footer() {
  return (
    <footer className="border-t border-black/[0.06] bg-[#141416] text-[#9095A2] dark:border-white/[0.08] dark:bg-[#09090B]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo light />
            <p className="mt-4 max-w-md text-sm leading-relaxed text-[#9095A2]">
              An open-source location-based resource discovery platform helping you find healthcare, food,
              banking, transit, education, government offices, and local services around you — with zero
              Google Maps API keys.
            </p>
            <p className="mt-3 text-xs text-[#5A6070]">
              Map data &copy;{' '}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className="text-[#9095A2] underline hover:text-white"
              >
                OpenStreetMap contributors
              </a>
              . Geocoding by Nominatim, nearby places via Overpass API, routing via OSRM.
            </p>
          </div>
          <div>
            <h4 className="font-display text-xs font-bold uppercase tracking-[0.08em] text-white">Explore</h4>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/dashboard" className="transition hover:text-white">Home Dashboard</Link></li>
              <li><Link to="/explore" className="transition hover:text-white">Interactive Map</Link></li>
              <li><Link to="/assistant" className="transition hover:text-white">NearNest AI</Link></li>
              <li><Link to="/favourites" className="transition hover:text-white">Saved Places</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-display text-xs font-bold uppercase tracking-[0.08em] text-white">Platform</h4>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/auth" className="transition hover:text-white">Sign In / Register</Link></li>
              <li><Link to="/profile" className="transition hover:text-white">Account Profile</Link></li>
              <li><Link to="/admin" className="transition hover:text-white">Admin Dashboard</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-white/[0.08] pt-6 text-xs text-[#5A6070] sm:flex-row">
          <span>&copy; {new Date().getFullYear()} NearNest. Discover Everything Around You.</span>
          <span>React · FastAPI · Firebase · OpenStreetMap</span>
        </div>
      </div>
    </footer>
  );
}
