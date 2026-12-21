import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/models.dart';
import '../services/api_service.dart';
import '../services/location_service.dart';

class AppState extends ChangeNotifier {
  double lat = 0.0;
  double lon = 0.0;
  bool locationResolved = false;
  bool isLiveTracking = false;
  String locationLabel = 'Locating you...';
  double radiusKm = 5.0;
  bool darkMode = false;
  bool isGuest = false;
  bool detectingLocation = false;
  String selectedCategory = 'all';
  PlaceModel? pendingRouteTarget;
  List<PlaceModel> favourites = [];
  List<PlaceModel> recentlyViewed = [];
  StreamSubscription<Position>? _posSub;

  AppState() {
    _loadLocal();
    detectGps(startLive: true);
  }

  Future<void> _loadLocal() async {
    final prefs = await SharedPreferences.getInstance();
    darkMode = prefs.getBool('nn_dark') ?? false;
    radiusKm = prefs.getDouble('nn_radius') ?? 5.0;
    final favRaw = prefs.getString('nn_favourites');
    if (favRaw != null) {
      final list = jsonDecode(favRaw) as List;
      favourites = list.map((e) => PlaceModel.fromJson(e as Map<String, dynamic>)).toList();
    }
    notifyListeners();
  }

  void setSelectedCategory(String catId) {
    selectedCategory = catId;
    notifyListeners();
  }

  void setPendingRouteTarget(PlaceModel? target) {
    pendingRouteTarget = target;
    notifyListeners();
  }

  void toggleTheme() async {
    darkMode = !darkMode;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('nn_dark', darkMode);
  }

  void setRadius(double r) async {
    radiusKm = r;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setDouble('nn_radius', r);
  }

  void setLocation(double newLat, double newLon, String label) {
    _posSub?.cancel();
    isLiveTracking = false;
    lat = newLat;
    lon = newLon;
    locationLabel = label;
    locationResolved = true;
    notifyListeners();
  }

  Future<bool>? _gpsInFlight;

  Future<bool> detectGps({bool startLive = true}) {
    if (_gpsInFlight != null) return _gpsInFlight!;
    _gpsInFlight = _detectGpsImpl(startLive: startLive).whenComplete(() {
      _gpsInFlight = null;
    });
    return _gpsInFlight!;
  }

  Future<bool> _detectGpsImpl({bool startLive = true}) async {
    detectingLocation = true;
    notifyListeners();
    try {
      // 1. Instant last-known position (<50ms) so UI renders immediately
      if (!locationResolved) {
        final last = await LocationService.getLastKnownPosition();
        if (last != null) {
          lat = last.latitude;
          lon = last.longitude;
          locationResolved = true;
          locationLabel = '${lat.toStringAsFixed(3)}, ${lon.toStringAsFixed(3)}';
          notifyListeners();
          NearNestApiService.reverseGeocode(lat, lon).then((name) {
            locationLabel = name;
            notifyListeners();
          });
        }
      }

      // 2. Refine with fresh GPS fix
      final pos = await LocationService.getCurrentPosition();
      if (pos != null) {
        lat = pos.latitude;
        lon = pos.longitude;
        locationResolved = true;
        locationLabel = await NearNestApiService.reverseGeocode(lat, lon);
        if (startLive) _startLiveStream();
        return true;
      }
      if (!locationResolved) {
        locationLabel = 'Tap GPS or Search Location';
      }
      return locationResolved;
    } finally {
      detectingLocation = false;
      notifyListeners();
    }
  }

  void _startLiveStream() {
    _posSub?.cancel();
    isLiveTracking = true;
    _posSub = LocationService.positionStream(distanceFilterMeters: 75).listen(
      (pos) async {
        lat = pos.latitude;
        lon = pos.longitude;
        locationResolved = true;
        locationLabel = await NearNestApiService.reverseGeocode(lat, lon);
        notifyListeners();
      },
      onError: (_) {
        isLiveTracking = false;
        notifyListeners();
      },
    );
  }

  bool isFavourite(String id) => favourites.any((f) => f.id == id);

  void toggleFavourite(PlaceModel place) async {
    if (isFavourite(place.id)) {
      favourites.removeWhere((f) => f.id == place.id);
    } else {
      favourites.insert(0, place);
    }
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('nn_favourites', jsonEncode(favourites.map((f) => f.toJson()).toList()));
  }

  void recordView(PlaceModel place) {
    recentlyViewed.removeWhere((p) => p.id == place.id);
    recentlyViewed.insert(0, place);
    if (recentlyViewed.length > 15) recentlyViewed.removeLast();
    notifyListeners();
  }

  void setGuest(bool val) {
    isGuest = val;
    notifyListeners();
  }

  @override
  void dispose() {
    _posSub?.cancel();
    super.dispose();
  }
}
