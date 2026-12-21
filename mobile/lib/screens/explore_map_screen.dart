import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import '../services/location_service.dart';
import '../widgets/place_card.dart';
import 'place_details_screen.dart';
import 'search_screen.dart';

class ExploreMapScreen extends StatefulWidget {
  const ExploreMapScreen({super.key});

  @override
  State<ExploreMapScreen> createState() => _ExploreMapScreenState();
}

class _ExploreMapScreenState extends State<ExploreMapScreen> {
  final MapController _mapCtrl = MapController();
  String _selectedCategory = 'all';
  bool _showList = false;
  bool _loading = false;
  List<PlaceModel> _places = [];
  double? _lastLat;
  double? _lastLon;
  RouteResult? _route;
  String _routeProfile = 'driving';
  PlaceModel? _selectedPlace;

  // Live moving turn-by-turn navigation state
  bool _isNavigating = false;
  bool _followUser = true;
  LatLng? _navPos;
  double _navHeadingDeg = 0.0;
  double? _navSpeedKmh;
  final List<LatLng> _traveledPath = [];
  StreamSubscription<Position>? _navSub;
  int _currentStepIndex = 0;
  int _lastAlertedStep = -1;
  bool _soundAlerts = true;

  @override
  void initState() {
    super.initState();
    _selectedCategory = context.read<AppState>().selectedCategory;
    _fetchPlaces();
  }

  @override
  void dispose() {
    _navSub?.cancel();
    super.dispose();
  }

  double _bearingDeg(LatLng from, LatLng to) {
    final lat1 = from.latitudeInRad;
    final lon1 = from.longitudeInRad;
    final lat2 = to.latitudeInRad;
    final lon2 = to.longitudeInRad;
    final dLon = lon2 - lon1;
    final y = math.sin(dLon) * math.cos(lat2);
    final x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dLon);
    return (math.atan2(y, x) * 180.0 / math.pi + 360.0) % 360.0;
  }

  Future<void> _fetchPlaces({bool forceRefresh = false}) async {
    final st = context.read<AppState>();
    if (!st.locationResolved) {
      final ok = await st.detectGps(startLive: true);
      if (!ok || !mounted) return;
    }
    _lastLat = st.lat;
    _lastLon = st.lon;
    setState(() => _loading = true);
    final results = await NearNestApiService.fetchNearby(
      lat: st.lat,
      lon: st.lon,
      radiusKm: st.radiusKm,
      category: _selectedCategory,
      limit: 50,
      forceRefresh: forceRefresh,
    );
    if (!mounted) return;
    setState(() {
      _places = results;
      _loading = false;
    });
  }

  Future<void> _showRoute(PlaceModel target) async {
    final st = context.read<AppState>();
    final res = await NearNestApiService.getDirections(
      startLat: st.lat,
      startLon: st.lon,
      endLat: target.lat,
      endLon: target.lon,
      profile: _routeProfile,
    );
    if (!mounted) return;
    if (res == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not fetch route right now. Try again.')),
      );
      return;
    }
    _stopNavigation();
    setState(() {
      _route = res;
      _selectedPlace = target;
      _showList = false;
    });
    final bounds = LatLngBounds.fromPoints([
      LatLng(st.lat, st.lon),
      LatLng(target.lat, target.lon),
      ...res.geometry.map((p) => LatLng(p[0], p[1])),
    ]);
    _mapCtrl.fitCamera(CameraFit.bounds(bounds: bounds, padding: const EdgeInsets.all(56)));
  }

  Future<void> _startNavigation() async {
    if (_route == null || _selectedPlace == null) return;
    final ok = await LocationService.ensurePermission();
    if (!ok || !mounted) return;

    final st = context.read<AppState>();
    final startPos = LatLng(st.lat, st.lon);
    final destPos = LatLng(_selectedPlace!.lat, _selectedPlace!.lon);
    final initialHeading = _route!.geometry.length > 1
        ? _bearingDeg(startPos, LatLng(_route!.geometry[1][0], _route!.geometry[1][1]))
        : _bearingDeg(startPos, destPos);

    _navSub?.cancel();
    setState(() {
      _isNavigating = true;
      _followUser = true;
      _showList = false;
      _navPos = startPos;
      _navHeadingDeg = initialHeading;
      _currentStepIndex = _route!.steps.length > 1 ? 1 : 0;
      _lastAlertedStep = -1;
      _traveledPath
        ..clear()
        ..add(startPos);
    });
    _mapCtrl.move(startPos, 17.2);

    _navSub = Geolocator.getPositionStream(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.bestForNavigation,
        distanceFilter: 5,
      ),
    ).listen((pos) {
      if (!mounted) return;
      final next = LatLng(pos.latitude, pos.longitude);
      final prev = _navPos;
      double heading = pos.heading;
      if (heading <= 0 && prev != null && const Distance().as(LengthUnit.Meter, prev, next) > 4) {
        heading = _bearingDeg(prev, next);
      } else if (heading <= 0) {
        heading = _bearingDeg(next, destPos);
      }

      // Advance turn-by-turn step & fire real-time turn alert
      int nextStepIdx = _currentStepIndex;
      if (_route != null && _route!.steps.isNotEmpty) {
        while (nextStepIdx < _route!.steps.length - 1) {
          final step = _route!.steps[nextStepIdx];
          final distToTurn = const Distance().as(LengthUnit.Meter, next, LatLng(step.lat, step.lon));
          if (distToTurn <= 25) {
            nextStepIdx++;
          } else {
            break;
          }
        }
        final activeStep = _route!.steps[nextStepIdx];
        final distToActive = const Distance().as(LengthUnit.Meter, next, LatLng(activeStep.lat, activeStep.lon));
        if (_soundAlerts && distToActive <= 70 && _lastAlertedStep != nextStepIdx) {
          _lastAlertedStep = nextStepIdx;
          HapticFeedback.mediumImpact();
          SystemSound.play(SystemSoundType.alert);
        }
      }

      setState(() {
        _navPos = next;
        _navHeadingDeg = heading;
        _currentStepIndex = nextStepIdx;
        _navSpeedKmh = pos.speed > 0.5 ? pos.speed * 3.6 : null;
        if (_traveledPath.isEmpty || const Distance().as(LengthUnit.Meter, _traveledPath.last, next) > 5) {
          _traveledPath.add(next);
        }
      });

      if (_followUser) {
        _mapCtrl.move(next, math.max(_mapCtrl.camera.zoom, 17.0));
      }
    });
  }

  void _stopNavigation() {
    _navSub?.cancel();
    _navSub = null;
    if (mounted) {
      setState(() {
        _isNavigating = false;
        _followUser = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final st = context.watch<AppState>();
    if ((_lastLat != st.lat || _lastLon != st.lon) && !_isNavigating && !_loading) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _mapCtrl.move(LatLng(st.lat, st.lon), 14.5);
        _fetchPlaces(forceRefresh: true);
      });
    }
    if (st.selectedCategory != _selectedCategory && !_isNavigating) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        setState(() => _selectedCategory = st.selectedCategory);
        _fetchPlaces();
      });
    }
    if (st.pendingRouteTarget != null) {
      final target = st.pendingRouteTarget!;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        st.setPendingRouteTarget(null);
        _showRoute(target);
      });
    }
    final center = _isNavigating && _navPos != null ? _navPos! : LatLng(st.lat, st.lon);

    double? remainingKm;
    int? etaMin;
    bool arrived = false;
    final defaultModeSpeed = _routeProfile == 'walking'
        ? 4.8
        : _routeProfile == 'cycling'
            ? 14.0
            : 32.0;
    final activeSpeedKmh = (_navSpeedKmh != null && _navSpeedKmh! > 1.8) ? _navSpeedKmh! : defaultModeSpeed;

    if (_isNavigating && _selectedPlace != null) {
      final directMeters = const Distance().as(
        LengthUnit.Meter,
        center,
        LatLng(_selectedPlace!.lat, _selectedPlace!.lon),
      );
      final roadKm = _remainingRouteKm(center);
      remainingKm = roadKm ?? (directMeters / 1000.0);
      arrived = directMeters <= 40;
      if (arrived) {
        etaMin = 0;
      } else if (_navSpeedKmh != null && _navSpeedKmh! > 2.5) {
        etaMin = math.max(1, ((remainingKm / _navSpeedKmh!) * 60).round());
      } else if (_route != null && _route!.distanceKm > 0) {
        final ratio = (remainingKm / _route!.distanceKm).clamp(0.05, 1.5);
        etaMin = math.max(1, (_route!.durationMinutes * ratio).round());
      } else {
        etaMin = math.max(1, ((remainingKm / activeSpeedKmh) * 60).round());
      }
    }

    final previewEtaMin = _route != null ? math.max(1, _route!.durationMinutes.round()) : null;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _isNavigating ? 'Live Navigation' : 'Explore Nearby Map',
          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18),
        ),
        actions: [
          if (!_isNavigating)
            IconButton(
              icon: const Icon(Icons.search_rounded),
              tooltip: 'Search places',
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const SearchScreen()),
              ),
            ),
          if (!_isNavigating)
            IconButton(
              icon: _loading
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.refresh_rounded),
              tooltip: 'Refresh nearby',
              onPressed: _loading ? null : () => _fetchPlaces(forceRefresh: true),
            ),
          if (!_isNavigating)
            DropdownButtonHideUnderline(
              child: DropdownButton<double>(
                value: const [1.0, 2.0, 5.0, 10.0, 20.0, 50.0].contains(st.radiusKm) ? st.radiusKm : 5.0,
                items: const [1.0, 2.0, 5.0, 10.0, 20.0, 50.0]
                    .map((r) => DropdownMenuItem(
                          value: r,
                          child: Text(r >= 50 ? 'All' : '${r.toInt()} km', style: const TextStyle(fontSize: 13)),
                        ))
                    .toList(),
                onChanged: (v) {
                  if (v != null) {
                    st.setRadius(v);
                    _fetchPlaces(forceRefresh: true);
                  }
                },
              ),
            ),
          if (!_isNavigating)
            IconButton(
              icon: Icon(_showList ? Icons.map_rounded : Icons.list_rounded),
              tooltip: _showList ? 'Map View' : 'List View',
              onPressed: () => setState(() => _showList = !_showList),
            ),
        ],
      ),
      body: Column(
        children: [
          if (!_isNavigating)
            SizedBox(
              height: 48,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                children: [
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: const Text('All'),
                      selected: _selectedCategory == 'all',
                      onSelected: (_) {
                        st.setSelectedCategory('all');
                        setState(() => _selectedCategory = 'all');
                        _fetchPlaces();
                      },
                    ),
                  ),
                  ...kCategories.map(
                    (c) => Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        avatar: Icon(c.icon, size: 15, color: c.color),
                        label: Text(c.name),
                        selected: _selectedCategory == c.id,
                        onSelected: (_) {
                          st.setSelectedCategory(c.id);
                          setState(() => _selectedCategory = c.id);
                          _fetchPlaces();
                        },
                      ),
                    ),
                  ),
                ],
              ),
            ),

          if (_route != null && !_isNavigating)
            Container(
              color: _isNavigating ? const Color(0xFF141417) : const Color(0xFFDBEAFE),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Row(
                children: [
                  Icon(
                    _isNavigating ? Icons.navigation_rounded : Icons.directions_rounded,
                    color: _isNavigating ? const Color(0xFF14B8A6) : const Color(0xFF2563EB),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _isNavigating
                              ? (arrived ? 'Arrived at ${_selectedPlace?.name ?? "destination"}!' : 'Heading to ${_selectedPlace?.name ?? "destination"}')
                              : '${_route!.distanceKm} km · ${_formatDuration(previewEtaMin ?? 1)} · Arrive ${_formatClockEta(previewEtaMin ?? 1)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: _isNavigating ? Colors.white : const Color(0xFF172554),
                          ),
                        ),
                        if (!_isNavigating && _selectedPlace != null)
                          Text(
                            'To ${_selectedPlace!.name}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11, color: Color(0xFF2563EB), fontWeight: FontWeight.w600),
                          ),
                        if (_isNavigating && remainingKm != null)
                          Text(
                            '${remainingKm < 1 ? "${(remainingKm * 1000).round()} m" : "${remainingKm.toStringAsFixed(2)} km"} left · ${_formatDuration(etaMin ?? 1)} · Arrive ${_formatClockEta(etaMin ?? 0)}',
                            style: const TextStyle(fontSize: 11.5, color: Color(0xFF5EEAD4), fontWeight: FontWeight.w700),
                          ),
                      ],
                    ),
                  ),
                  if (!_isNavigating)
                    PopupMenuButton<String>(
                      tooltip: 'Route Mode',
                      initialValue: _routeProfile,
                      icon: Icon(
                        _routeProfile == 'walking'
                            ? Icons.directions_walk_rounded
                            : _routeProfile == 'cycling'
                                ? Icons.directions_bike_rounded
                                : Icons.directions_car_rounded,
                        size: 20,
                        color: const Color(0xFF2563EB),
                      ),
                      onSelected: (v) {
                        setState(() => _routeProfile = v);
                        if (_selectedPlace != null) _showRoute(_selectedPlace!);
                      },
                      itemBuilder: (_) => const [
                        PopupMenuItem(value: 'driving', child: Text('Driving')),
                        PopupMenuItem(value: 'walking', child: Text('Walking')),
                        PopupMenuItem(value: 'cycling', child: Text('Cycling')),
                      ],
                    ),
                  if (!_isNavigating)
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF14B8A6),
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        visualDensity: VisualDensity.compact,
                      ),
                      onPressed: _startNavigation,
                      icon: const Icon(Icons.play_arrow_rounded, size: 16),
                      label: const Text('Start', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                    )
                  else
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.redAccent,
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        visualDensity: VisualDensity.compact,
                      ),
                      onPressed: _stopNavigation,
                      icon: const Icon(Icons.stop_rounded, size: 16),
                      label: const Text('Stop', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                    ),
                  if (!_isNavigating)
                    IconButton(
                      icon: const Icon(Icons.close_rounded, size: 18),
                      onPressed: () {
                        _stopNavigation();
                        setState(() => _route = null);
                      },
                    ),
                ],
              ),
            ),

          Expanded(
            child: _showList && !_isNavigating
                ? _loading
                    ? const Center(child: CircularProgressIndicator())
                    : ListView.builder(
                        padding: const EdgeInsets.all(14),
                        itemCount: _places.length,
                        itemBuilder: (_, i) => PlaceCard(
                          place: _places[i],
                          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: _places[i]))),
                          onRoute: () => _showRoute(_places[i]),
                        ),
                      )
                : Stack(
                    children: [
                      FlutterMap(
                        mapController: _mapCtrl,
                        options: MapOptions(
                          initialCenter: center,
                          initialZoom: 13.8,
                          onPositionChanged: (pos, hasGesture) {
                            if (hasGesture && _isNavigating && _followUser) {
                              setState(() => _followUser = false);
                            }
                          },
                          onTap: (_, latLng) {
                            if (_isNavigating) return;
                            st.setLocation(latLng.latitude, latLng.longitude, 'Selected Point');
                            _fetchPlaces();
                          },
                        ),
                        children: [
                          TileLayer(
                            urlTemplate: NearNestApiService.osmTileUrl,
                            userAgentPackageName: 'app.nearnest.mobile',
                          ),
                          if (!_isNavigating && st.radiusKm < 50)
                            CircleLayer(
                              circles: [
                                CircleMarker(
                                  point: center,
                                  radius: st.radiusKm * 1000,
                                  useRadiusInMeter: true,
                                  color: const Color(0xFF2563EB).withValues(alpha: 0.08),
                                  borderColor: const Color(0xFF2563EB).withValues(alpha: 0.45),
                                  borderStrokeWidth: 1.5,
                                ),
                              ],
                            ),
                          if (_isNavigating && _traveledPath.length > 1)
                            PolylineLayer(
                              polylines: [
                                Polyline(
                                  points: _traveledPath,
                                  color: Colors.blueGrey.shade300,
                                  strokeWidth: 5,
                                ),
                              ],
                            ),
                          if (_route != null)
                            PolylineLayer(
                              polylines: [
                                Polyline(
                                  points: _route!.geometry.map((p) => LatLng(p[0], p[1])).toList(),
                                  color: const Color(0xFF2563EB),
                                  strokeWidth: _isNavigating ? 6.0 : 4.5,
                                ),
                              ],
                            ),
                          MarkerLayer(
                            markers: [
                              // Nearby places markers with distinct category/subcategory symbols & name labels
                              ..._places.map((p) {
                                final meta = getCategoryMeta(p.category);
                                final iconData = _markerIconForPlace(p, meta.icon);
                                final isSelected = _selectedPlace?.id == p.id;
                                return Marker(
                                  point: LatLng(p.lat, p.lon),
                                  width: 124,
                                  height: 62,
                                  alignment: Alignment.topCenter,
                                  child: GestureDetector(
                                    onTap: () {
                                      if (isSelected) {
                                        st.recordView(p);
                                        Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: p)));
                                      } else {
                                        setState(() => _selectedPlace = p);
                                      }
                                    },
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Container(
                                          width: isSelected ? 40 : 34,
                                          height: isSelected ? 40 : 34,
                                          decoration: BoxDecoration(
                                            color: p.verified ? const Color(0xFF14B8A6) : meta.color,
                                            shape: BoxShape.circle,
                                            border: Border.all(color: isSelected ? const Color(0xFF172554) : Colors.white, width: isSelected ? 2.8 : 2),
                                            boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 6)],
                                          ),
                                          child: Icon(iconData, color: Colors.white, size: isSelected ? 20 : 17),
                                        ),
                                        const SizedBox(height: 2),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: isSelected ? const Color(0xFF172554) : Colors.white.withValues(alpha: 0.94),
                                            borderRadius: BorderRadius.circular(8),
                                            boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 4)],
                                          ),
                                          child: Text(
                                            p.name,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w800,
                                              color: isSelected ? Colors.white : const Color(0xFF1E293B),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              }),
                              // Current location / rotating navigation arrow marker
                              Marker(
                                point: center,
                                width: _isNavigating ? 44 : 28,
                                height: _isNavigating ? 44 : 28,
                                child: _isNavigating
                                    ? Transform.rotate(
                                        angle: _navHeadingDeg * math.pi / 180.0,
                                        child: Container(
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: const Color(0xFF2563EB).withValues(alpha: 0.2),
                                            border: Border.all(color: const Color(0xFF2563EB), width: 2),
                                          ),
                                          child: const Icon(Icons.navigation_rounded, color: Color(0xFF2563EB), size: 24),
                                        ),
                                      )
                                    : Container(
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          color: const Color(0xFF2563EB),
                                          border: Border.all(color: Colors.white, width: 3),
                                          boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 8)],
                                        ),
                                      ),
                              ),
                            ],
                          ),
                          const SizedBox.shrink(),
                        ],
                      ),
                      if (_loading)
                        const Positioned(
                          top: 12,
                          left: 0,
                          right: 0,
                          child: Center(
                            child: Chip(
                              avatar: SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
                              label: Text('Finding nearby places...', style: TextStyle(fontSize: 12)),
                            ),
                          ),
                        ),
                      if (!_loading && _places.isEmpty && !_isNavigating)
                        Positioned(
                          top: 12,
                          left: 16,
                          right: 64,
                          child: Center(
                            child: ActionChip(
                              avatar: const Icon(Icons.zoom_out_map_rounded, size: 16, color: Color(0xFF2563EB)),
                              label: Text(
                                st.radiusKm < 10
                                    ? 'No places in ${st.radiusKm.toInt()} km · Tap for 10 km'
                                    : 'No places found · Tap to refresh',
                                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                              ),
                              onPressed: () {
                                if (st.radiusKm < 10) st.setRadius(10.0);
                                _fetchPlaces(forceRefresh: true);
                              },
                            ),
                          ),
                        ),
                      if (_selectedPlace != null && !_isNavigating)
                        Positioned(
                          left: 12,
                          right: 12,
                          bottom: 12,
                          child: PlaceCard(
                            place: _selectedPlace!,
                            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: _selectedPlace!))),
                            onRoute: () => _showRoute(_selectedPlace!),
                          ),
                        ),
                      if (_isNavigating && _route != null)
                        Positioned(
                          top: 12,
                          left: 12,
                          right: 12,
                          child: Builder(builder: (_) {
                            final steps = _route!.steps;
                            final activeStep = steps.isNotEmpty
                                ? steps[_currentStepIndex.clamp(0, steps.length - 1)]
                                : null;
                            final nextStep = (steps.isNotEmpty && _currentStepIndex + 1 < steps.length)
                                ? steps[_currentStepIndex + 1]
                                : null;
                            final distToTurnM = activeStep != null
                                ? const Distance().as(LengthUnit.Meter, center, LatLng(activeStep.lat, activeStep.lon)).round()
                                : ((remainingKm ?? 0) * 1000).round();
                            final distText = arrived
                                ? 'Arrived'
                                : distToTurnM <= 25
                                    ? 'Now'
                                    : distToTurnM < 1000
                                        ? 'In $distToTurnM m'
                                        : 'In ${(distToTurnM / 1000).toStringAsFixed(1)} km';
                            final instructionText = arrived
                                ? 'Arrived at ${_selectedPlace?.name ?? "destination"}'
                                : (activeStep?.instruction ?? 'Follow route');

                            return Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              decoration: BoxDecoration(
                                color: const Color(0xFF141417),
                                borderRadius: BorderRadius.circular(18),
                                boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 12, offset: Offset(0, 4))],
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    width: 38,
                                    height: 38,
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF2563EB).withValues(alpha: 0.2),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Icon(
                                      arrived
                                          ? Icons.flag_rounded
                                          : _maneuverIcon(activeStep?.type ?? '', activeStep?.modifier ?? ''),
                                      color: const Color(0xFF60A5FA),
                                      size: 24,
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Text(
                                          '$distText · $instructionText',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Colors.white),
                                        ),
                                        if (nextStep != null && !arrived)
                                          Text(
                                            'Then: ${nextStep.instruction}',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(fontSize: 11.5, color: Colors.white70, fontWeight: FontWeight.w500),
                                          ),
                                      ],
                                    ),
                                  ),
                                  IconButton(
                                    visualDensity: VisualDensity.compact,
                                    tooltip: _soundAlerts ? 'Mute alerts' : 'Enable alerts',
                                    icon: Icon(
                                      _soundAlerts ? Icons.notifications_active_rounded : Icons.notifications_off_rounded,
                                      color: Colors.white70,
                                      size: 20,
                                    ),
                                    onPressed: () => setState(() => _soundAlerts = !_soundAlerts),
                                  ),
                                ],
                              ),
                            );
                          }),
                        ),
                      if (_isNavigating && remainingKm != null)
                        Positioned(
                          left: 12,
                          right: 12,
                          bottom: 12,
                          child: Container(
                            padding: const EdgeInsets.fromLTRB(16, 14, 14, 14),
                            decoration: BoxDecoration(
                              color: const Color(0xFF141417),
                              borderRadius: BorderRadius.circular(22),
                              boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 14, offset: Offset(0, 6))],
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Row(
                                        children: [
                                          Text(
                                            arrived ? 'Arrived!' : _formatDuration(etaMin ?? 1),
                                            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: Color(0xFF5EEAD4)),
                                          ),
                                          const SizedBox(width: 8),
                                          Container(
                                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF2563EB).withValues(alpha: 0.22),
                                              borderRadius: BorderRadius.circular(999),
                                            ),
                                            child: Text(
                                              _routeProfile == 'walking'
                                                  ? 'Walk'
                                                  : _routeProfile == 'cycling'
                                                      ? 'Bike'
                                                      : 'Drive',
                                              style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: Color(0xFF93C5FD)),
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 2),
                                      if (_selectedPlace != null)
                                        Text(
                                          _selectedPlace!.name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(fontSize: 12.5, color: Colors.white, fontWeight: FontWeight.w700),
                                        ),
                                      const SizedBox(height: 2),
                                      Text(
                                        '${remainingKm < 1 ? "${(remainingKm * 1000).round()} m" : "${remainingKm.toStringAsFixed(1)} km"} · Arrive ${_formatClockEta(etaMin ?? 0)} · ${activeSpeedKmh.round()} km/h',
                                        style: const TextStyle(fontSize: 11.5, color: Colors.white70, fontWeight: FontWeight.w600),
                                      ),
                                    ],
                                  ),
                                ),
                                FilledButton.icon(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: Colors.redAccent,
                                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                  ),
                                  onPressed: _stopNavigation,
                                  icon: const Icon(Icons.close_rounded, size: 18),
                                  label: const Text('Exit', style: TextStyle(fontWeight: FontWeight.w700)),
                                ),
                              ],
                            ),
                          ),
                        ),
                      if (_isNavigating && !_followUser)
                        Positioned(
                          right: 12,
                          bottom: 102,
                          child: FloatingActionButton.extended(
                            heroTag: 'recenter_btn',
                            backgroundColor: const Color(0xFF141417),
                            onPressed: () {
                              setState(() => _followUser = true);
                              _mapCtrl.move(center, 17.2);
                            },
                            icon: const Icon(Icons.my_location_rounded, color: Color(0xFF14B8A6)),
                            label: const Text('Re-center', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
                          ),
                        ),
                      if (!_isNavigating)
                        Positioned(
                          right: 12,
                          top: 12,
                          child: FloatingActionButton.small(
                            heroTag: 'gps_btn',
                            backgroundColor: const Color(0xFF14B8A6),
                            onPressed: () async {
                              final ok = await st.detectGps();
                              if (ok) {
                                _mapCtrl.move(LatLng(st.lat, st.lon), 14.5);
                                _fetchPlaces();
                              }
                            },
                            child: const Icon(Icons.my_location_rounded, color: Colors.white),
                          ),
                        ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  IconData _markerIconForPlace(PlaceModel p, IconData fallback) {
    final sub = (p.subcategory ?? '').toLowerCase();
    if (sub.contains('hospital')) return Icons.local_hospital_rounded;
    if (sub.contains('clinic') || sub.contains('doctor')) return Icons.medical_services_rounded;
    if (sub.contains('pharmac') || sub.contains('chemist')) return Icons.local_pharmacy_rounded;
    if (sub.contains('lab') || sub.contains('diag')) return Icons.biotech_rounded;
    if (sub.contains('restaurant') || sub.contains('fast_food')) return Icons.restaurant_rounded;
    if (sub.contains('cafe')) return Icons.local_cafe_rounded;
    if (sub.contains('bakery')) return Icons.bakery_dining_rounded;
    if (sub.contains('hotel') || sub.contains('guest')) return Icons.hotel_rounded;
    if (sub.contains('supermarket') || sub.contains('convenience') || sub.contains('grocery')) {
      return Icons.local_grocery_store_rounded;
    }
    if (sub.contains('mall') || sub.contains('department')) return Icons.local_mall_rounded;
    if (sub.contains('electronic') || sub.contains('mobile')) return Icons.devices_rounded;
    if (sub.contains('atm')) return Icons.atm_rounded;
    if (sub.contains('bank')) return Icons.account_balance_rounded;
    if (sub.contains('fuel')) return Icons.local_gas_station_rounded;
    if (sub.contains('ev') || sub.contains('charging')) return Icons.ev_station_rounded;
    if (sub.contains('bus')) return Icons.directions_bus_rounded;
    if (sub.contains('train') || sub.contains('rail')) return Icons.train_rounded;
    if (sub.contains('parking')) return Icons.local_parking_rounded;
    if (sub.contains('school') || sub.contains('college') || sub.contains('university')) return Icons.school_rounded;
    if (sub.contains('library')) return Icons.local_library_rounded;
    if (sub.contains('police')) return Icons.local_police_rounded;
    if (sub.contains('post')) return Icons.local_post_office_rounded;
    if (sub.contains('repair') || sub.contains('mechanic') || sub.contains('car')) return Icons.build_rounded;
    return fallback;
  }

  String _formatDuration(int totalMinutes) {
    if (totalMinutes < 60) return '$totalMinutes min';
    final hrs = totalMinutes ~/ 60;
    final mins = totalMinutes % 60;
    return mins == 0 ? '$hrs hr' : '$hrs hr $mins min';
  }

  String _formatClockEta(int minutesFromNow) {
    final eta = DateTime.now().add(Duration(minutes: minutesFromNow));
    final h12 = eta.hour % 12 == 0 ? 12 : eta.hour % 12;
    final m = eta.minute.toString().padLeft(2, '0');
    final ampm = eta.hour >= 12 ? 'PM' : 'AM';
    return '$h12:$m $ampm';
  }

  double? _remainingRouteKm(LatLng current) {
    final pts = _route?.geometry;
    if (pts == null || pts.length < 2) return null;
    const dist = Distance();
    int nearestIdx = 0;
    double bestM = double.infinity;
    for (int i = 0; i < pts.length; i++) {
      final m = dist.as(LengthUnit.Meter, current, LatLng(pts[i][0], pts[i][1]));
      if (m < bestM) {
        bestM = m;
        nearestIdx = i;
      }
    }
    double totalM = bestM;
    for (int i = nearestIdx; i < pts.length - 1; i++) {
      totalM += dist.as(
        LengthUnit.Meter,
        LatLng(pts[i][0], pts[i][1]),
        LatLng(pts[i + 1][0], pts[i + 1][1]),
      );
    }
    return totalM / 1000.0;
  }

  IconData _maneuverIcon(String type, String modifier) {
    if (type == 'arrive') return Icons.flag_rounded;
    if (type == 'roundabout' || type == 'rotary') return Icons.roundabout_left_rounded;
    switch (modifier) {
      case 'left':
        return Icons.turn_left_rounded;
      case 'right':
        return Icons.turn_right_rounded;
      case 'slight left':
        return Icons.turn_slight_left_rounded;
      case 'slight right':
        return Icons.turn_slight_right_rounded;
      case 'sharp left':
        return Icons.turn_sharp_left_rounded;
      case 'sharp right':
        return Icons.turn_sharp_right_rounded;
      case 'uturn':
        return Icons.u_turn_left_rounded;
      default:
        return Icons.straight_rounded;
    }
  }
}
