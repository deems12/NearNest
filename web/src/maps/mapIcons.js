import L from 'leaflet';
import { getCategoryMeta } from '../data/categories';

export function createUserLocationIcon() {
  return L.divIcon({
    className: '',
    html: '<div class="nn-user-pulse" title="Your location"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export function createNavigationArrowIcon(headingDeg = 0) {
  const angle = Number.isFinite(headingDeg) ? headingDeg : 0;
  return L.divIcon({
    className: '',
    html: `<div class="nn-nav-arrow" style="transform: rotate(${angle}deg)"><div class="nn-nav-arrow-inner"></div></div>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
}

export function createCategoryMarkerIcon(categoryId, isActive = false, isVerified = false) {
  const meta = getCategoryMeta(categoryId);
  const bg = isVerified ? '#14B8A6' : meta.color;
  return L.divIcon({
    className: '',
    html: `<div class="nn-marker-pin ${isActive ? 'is-active' : ''}" style="background:${bg}"><span>${meta.emoji}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    popupAnchor: [0, -34],
  });
}
