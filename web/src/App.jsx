import { useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import Navbar from './components/Navbar';
import LocationPickerModal from './components/LocationPickerModal';
import CommandPalette from './components/CommandPalette';
import LandingPage from './pages/LandingPage';
import HomeDashboard from './pages/HomeDashboard';
import ExplorePage from './pages/ExplorePage';
import PlaceDetailsPage from './pages/PlaceDetailsPage';
import AuthPage from './pages/AuthPage';
import FavouritesPage from './pages/FavouritesPage';
import AIAssistantPage from './pages/AIAssistantPage';
import ProfilePage from './pages/ProfilePage';
import NearbyShopsPage from './pages/NearbyShopsPage';
import SellerDashboardPage from './pages/SellerDashboardPage';
import RegisterShopPage from './pages/RegisterShopPage';
import MarketplacePage from './pages/MarketplacePage';
import AdminDashboard from './admin/AdminDashboard';

export default function App() {
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F7F7F5] text-[#141416] transition-colors dark:bg-[#09090B] dark:text-[#F4F4F5]">
        {!isAdminRoute && (
          <Navbar
            onOpenLocationPicker={() => setLocationPickerOpen(true)}
            onOpenCommandPalette={() => setCommandOpen(true)}
          />
        )}

        <Routes>
          <Route path="/" element={<LandingPage onOpenLocationPicker={() => setLocationPickerOpen(true)} />} />
          <Route path="/dashboard" element={<HomeDashboard onOpenLocationPicker={() => setLocationPickerOpen(true)} />} />
          <Route path="/explore" element={<ExplorePage onOpenLocationPicker={() => setLocationPickerOpen(true)} />} />
          <Route path="/nearby-shops" element={<NearbyShopsPage onOpenLocationPicker={() => setLocationPickerOpen(true)} />} />
          <Route path="/marketplace" element={<MarketplacePage />} />
          <Route path="/register-shop" element={<RegisterShopPage />} />
          <Route path="/seller" element={<SellerDashboardPage />} />
          <Route path="/place/:id" element={<PlaceDetailsPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/favourites" element={<FavouritesPage />} />
          <Route path="/assistant" element={<AIAssistantPage />} />
          <Route path="/profile" element={<ProfilePage onOpenLocationPicker={() => setLocationPickerOpen(true)} />} />
          <Route path="/admin/*" element={<AdminDashboard />} />
          <Route path="*" element={<LandingPage onOpenLocationPicker={() => setLocationPickerOpen(true)} />} />
        </Routes>

        {!isAdminRoute && (
          <>
            <LocationPickerModal open={locationPickerOpen} onClose={() => setLocationPickerOpen(false)} />
            <CommandPalette
              open={commandOpen}
              onClose={() => setCommandOpen(false)}
              onOpenLocationPicker={() => setLocationPickerOpen(true)}
            />
          </>
        )}
      </div>
    </MotionConfig>
  );
}
