import 'dart:async';
import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';
import '../firebase/firebase_bootstrap.dart';
import '../models/models.dart';

class _CacheEntry {
  final dynamic value;
  final DateTime expiresAt;
  _CacheEntry(this.value, Duration ttl) : expiresAt = DateTime.now().add(ttl);
  bool get isValid => DateTime.now().isBefore(expiresAt);
}

/// Fast, cached API & OpenStreetMap service layer for NearNest Flutter app.
/// Uses FastAPI backend when explicitly configured/reachable, and switches
/// immediately to direct Overpass / Nominatim / OSRM / Cloud Firestore on mobile
/// devices with zero 10-second timeout hangs.
class NearNestApiService {
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  static const String osmTileUrl = String.fromEnvironment(
    'OSM_TILE_URL',
    defaultValue: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  );

  static const String nominatimUrl = 'https://nominatim.openstreetmap.org';
  static const String overpassUrl = 'https://overpass-api.de/api/interpreter';
  static const String overpassFallbackUrl = 'https://overpass.kumi.systems/api/interpreter';
  static const String overpassThirdUrl = 'https://overpass.private.coffee/api/interpreter';
  static const String osrmUrl = 'https://router.project-osrm.org';

  static final Map<String, _CacheEntry> _cache = {};
  static bool? _backendAlive;

  static bool get _shouldTryBackend =>
      apiBaseUrl.isNotEmpty && _backendAlive != false;

  static void clearCache() => _cache.clear();

  static Future<Map<String, String>> _headers() async {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'User-Agent': 'NearNestMobile/1.0 (https://nearnest.app)',
    };
    try {
      final token = await FirebaseAuth.instance.currentUser?.getIdToken();
      if (token != null) headers['Authorization'] = 'Bearer $token';
    } catch (_) {}
    return headers;
  }

  static double _distanceKm(double lat1, double lon1, double lat2, double lon2) {
    final meters = const Distance().as(
      LengthUnit.Meter,
      LatLng(lat1, lon1),
      LatLng(lat2, lon2),
    );
    return double.parse((meters / 1000.0).toStringAsFixed(2));
  }

  static Future<List<PlaceModel>> fetchNearby({
    required double lat,
    required double lon,
    double radiusKm = 5.0,
    String category = 'all',
    String? subcategory,
    int limit = 45,
    bool forceRefresh = false,
  }) async {
    final key =
        'nearby:${lat.toStringAsFixed(3)}:${lon.toStringAsFixed(3)}:${radiusKm.toStringAsFixed(1)}:$category:${subcategory ?? ''}';
    if (!forceRefresh && _cache[key]?.isValid == true) {
      return (_cache[key]!.value as List<PlaceModel>);
    }

    if (_shouldTryBackend) {
      try {
        final uri = Uri.parse('$apiBaseUrl/api/nearby').replace(queryParameters: {
          'lat': lat.toString(),
          'lon': lon.toString(),
          'radius': radiusKm.toString(),
          'category': category,
          if (subcategory != null) 'subcategory': subcategory,
          'limit': limit.toString(),
        });
        final resp = await http.get(uri, headers: await _headers()).timeout(const Duration(seconds: 3));
        if (resp.statusCode == 200) {
          _backendAlive = true;
          final data = jsonDecode(resp.body) as Map<String, dynamic>;
          final list = (data['places'] as List?) ?? [];
          final parsed = list.map((e) => PlaceModel.fromJson(e as Map<String, dynamic>)).toList();
          _cache[key] = _CacheEntry(parsed, const Duration(minutes: 4));
          return parsed;
        }
      } catch (_) {
        _backendAlive = false;
      }
    }

    // Run Overpass + Firestore approved shops in parallel for maximum speed
    final results = await Future.wait([
      _fetchNearbyOverpassDirect(lat, lon, radiusKm, category, subcategory, limit),
      _fetchApprovedFirestoreShops(lat, lon, radiusKm, category),
    ]);

    final osmPlaces = results[0];
    final regShops = results[1];
    final merged = <PlaceModel>[...regShops];
    final claimedIds = regShops.map((s) => s.id).toSet();

    for (final p in osmPlaces) {
      if (!claimedIds.contains(p.id)) {
        merged.add(p);
      }
    }
    merged.sort((a, b) => (a.distanceKm ?? 9999).compareTo(b.distanceKm ?? 9999));
    final finalSlice = merged.take(limit).toList();
    if (finalSlice.isNotEmpty) {
      _cache[key] = _CacheEntry(finalSlice, const Duration(minutes: 4));
    }
    return finalSlice;
  }

  static bool _isBusinessApproved(Map<String, dynamic> d) {
    final st = d['status']?.toString().toLowerCase();
    final ap = d['approvalStatus']?.toString().toLowerCase();
    return st == 'approved' || (st == 'active' && ap == 'approved');
  }

  static Future<List<PlaceModel>> _fetchApprovedFirestoreShops(
    double lat,
    double lon,
    double radiusKm,
    String category,
  ) async {
    if (!FirebaseBootstrap.initialized) return [];
    try {
      final snap = await FirebaseFirestore.instance
          .collection('businesses')
          .where('status', whereIn: ['approved', 'active'])
          .get()
          .timeout(const Duration(seconds: 4));
      final list = <PlaceModel>[];
      for (final doc in snap.docs) {
        final d = doc.data();
        if (!_isBusinessApproved(d)) continue;
        final bLat = (d['lat'] as num?)?.toDouble();
        final bLon = (d['lon'] as num?)?.toDouble();
        if (bLat == null || bLon == null) continue;
        final cat = d['category']?.toString() ?? 'shopping';
        if (category != 'all' && cat != category) continue;
        final dist = _distanceKm(lat, lon, bLat, bLon);
        if (dist > radiusKm) continue;
        list.add(PlaceModel(
          id: 'fs:${doc.id}',
          name: d['name']?.toString() ?? 'NearNest Shop',
          category: cat,
          categoryLabel: getCategoryMeta(cat).name,
          lat: bLat,
          lon: bLon,
          distanceKm: dist,
          address: d['address']?.toString(),
          phone: d['phone']?.toString(),
          website: d['website']?.toString(),
          openingHours: d['openingHours']?.toString(),
          verified: true,
          rating: (d['avgRating'] as num?)?.toDouble(),
          reviewCount: (d['reviewCount'] as num?)?.toInt() ?? 0,
          source: 'verified_firestore',
        ));
      }
      return list;
    } catch (_) {
      return [];
    }
  }

  static Future<List<PlaceModel>> _fetchNearbyOverpassDirect(
    double lat,
    double lon,
    double radiusKm,
    String category,
    String? subcategory,
    int limit,
  ) async {
    final radiusM = (radiusKm * 1000).clamp(500, 50000).round();
    final latS = lat.toStringAsFixed(5);
    final lonS = lon.toStringAsFixed(5);
    final List<String> clauses = [];

    if (category == 'all') {
      clauses.add('nwr["shop"]["name"](around:$radiusM,$latS,$lonS);');
      clauses.add('nwr["amenity"~"hospital|clinic|pharmacy|doctors|restaurant|cafe|fast_food|bank|atm|fuel|school|college|police|post_office"]["name"](around:$radiusM,$latS,$lonS);');
      clauses.add('nwr["tourism"~"hotel|guest_house"]["name"](around:$radiusM,$latS,$lonS);');
    } else if (category == 'shopping' && subcategory == null) {
      clauses.add('nwr["shop"]["name"](around:$radiusM,$latS,$lonS);');
    } else {
      final cat = getCategoryMeta(category);
      for (final sub in cat.subcategories) {
        if (subcategory == null || sub.id == subcategory) {
          clauses.add('nwr["${sub.osmKey}"="${sub.osmValue}"](around:$radiusM,$latS,$lonS);');
        }
      }
    }
    final body = clauses.join('\n');
    final maxOut = category == 'all' ? (limit < 80 ? 80 : limit) : limit;
    final ql = '[out:json][timeout:10];($body);out center tags $maxOut;';

    final okResp = await _raceOverpass([overpassUrl, overpassFallbackUrl, overpassThirdUrl], ql);
    if (okResp == null) return [];

    final data = jsonDecode(okResp.body) as Map<String, dynamic>;
    final results = <PlaceModel>[];
    final seen = <String>{};
    for (final el in (data['elements'] as List? ?? [])) {
      final m = el as Map<String, dynamic>;
      final t = (m['tags'] as Map<String, dynamic>?) ?? {};
      final elLat = (m['lat'] ?? m['center']?['lat']) as num?;
      final elLon = (m['lon'] ?? m['center']?['lon']) as num?;
      if (elLat == null || elLon == null) continue;
      final name = (t['name'] ?? t['name:en'] ?? t['brand'] ?? t['operator'])?.toString();
      if (name == null || name.isEmpty) continue;
      final id = 'osm:${m['type']}:${m['id']}';
      if (!seen.add(id)) continue;

      final catId = category == 'all' ? _inferCat(t) : category;
      final meta = getCategoryMeta(catId);
      final pLat = elLat.toDouble();
      final pLon = elLon.toDouble();
      final addrParts = [t['addr:housenumber'], t['addr:street'], t['addr:suburb'], t['addr:city']]
          .where((v) => v != null && v.toString().isNotEmpty)
          .join(', ');

      final subTag = (t['amenity'] ?? t['shop'] ?? t['tourism'] ?? t['healthcare'])?.toString();
      results.add(PlaceModel(
        id: id,
        name: name,
        category: catId,
        categoryLabel: meta.name,
        subcategory: subTag,
        subcategoryLabel: subTag?.replaceAll('_', ' '),
        lat: pLat,
        lon: pLon,
        distanceKm: _distanceKm(lat, lon, pLat, pLon),
        address: addrParts.isNotEmpty ? addrParts : t['addr:full']?.toString(),
        phone: t['phone']?.toString() ?? t['contact:phone']?.toString(),
        website: t['website']?.toString() ?? t['contact:website']?.toString(),
        openingHours: t['opening_hours']?.toString(),
      ));
    }
    results.sort((a, b) => (a.distanceKm ?? 9999).compareTo(b.distanceKm ?? 9999));
    return results;
  }

  static String _inferCat(Map<String, dynamic> t) {
    final a = t['amenity']?.toString();
    final s = t['shop']?.toString();
    if (a == 'hospital' || a == 'clinic' || a == 'pharmacy' || a == 'doctors') return 'healthcare';
    if (a == 'restaurant' || a == 'cafe' || a == 'fast_food' || t['tourism'] == 'hotel') return 'food';
    if (a == 'atm' || a == 'bank') return 'banking';
    if (a == 'fuel' || a == 'charging_station' || a == 'parking' || t['highway'] == 'bus_stop') return 'transportation';
    if (a == 'school' || a == 'college' || a == 'university' || a == 'library') return 'education';
    if (a == 'police' || a == 'post_office' || t['office'] == 'government') return 'government';
    if (s == 'supermarket' || s == 'convenience' || s == 'mall' || s == 'electronics' || s == 'clothes') return 'shopping';
    return 'local_services';
  }

  static Future<http.Response?> _raceOverpass(List<String> endpoints, String ql) {
    final completer = Completer<http.Response?>();
    int remaining = endpoints.length;
    for (final endpoint in endpoints) {
      http
          .post(
            Uri.parse(endpoint),
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'User-Agent': 'NearNestMobile/1.0 (https://nearnest.app)',
            },
            body: 'data=${Uri.encodeQueryComponent(ql)}',
          )
          .timeout(const Duration(seconds: 9))
          .then((resp) {
        if (resp.statusCode == 200 && resp.body.trimLeft().startsWith('{')) {
          if (!completer.isCompleted) completer.complete(resp);
        } else {
          remaining--;
          if (remaining == 0 && !completer.isCompleted) completer.complete(null);
        }
      }).catchError((_) {
        remaining--;
        if (remaining == 0 && !completer.isCompleted) completer.complete(null);
      });
    }
    return completer.future;
  }

  /// Fast OpenStreetMap POI search using Photon (location-biased) + Nominatim viewbox fallback.
  static Future<List<PlaceModel>> searchOsmPoi({
    required String query,
    required double lat,
    required double lon,
    double radiusKm = 5.0,
  }) async {
    final q = query.trim();
    if (q.length < 2) return [];
    final isAll = radiusKm >= 50.0;
    final out = <PlaceModel>[];
    final seen = <String>{};

    // 1. Photon (fast OSM POI search biased around user's lat/lon)
    try {
      final uri = Uri.parse('https://photon.komoot.io/api/').replace(queryParameters: {
        'q': q,
        'lat': lat.toStringAsFixed(5),
        'lon': lon.toStringAsFixed(5),
        'limit': '20',
      });
      final resp = await http.get(uri, headers: {'User-Agent': 'NearNestMobile/1.0'}).timeout(const Duration(seconds: 4));
      if (resp.statusCode == 200) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        for (final f in (data['features'] as List? ?? [])) {
          final fm = f as Map<String, dynamic>;
          final coords = (fm['geometry']?['coordinates'] as List?) ?? [];
          if (coords.length < 2) continue;
          final pLon = (coords[0] as num).toDouble();
          final pLat = (coords[1] as num).toDouble();
          final dist = _distanceKm(lat, lon, pLat, pLon);
          if (!isAll && dist > radiusKm) continue;
          final props = (fm['properties'] as Map<String, dynamic>?) ?? {};
          final name = (props['name'] ?? props['street'] ?? props['city'])?.toString() ?? '';
          if (name.isEmpty) continue;
          final id = 'osm:${props['osm_type'] ?? 'N'}:${props['osm_id'] ?? name}';
          if (!seen.add(name.toLowerCase())) continue;

          final osmKey = props['osm_key']?.toString() ?? '';
          final osmVal = props['osm_value']?.toString() ?? '';
          final cat = _inferCat({osmKey: osmVal});
          final addr = [props['street'], props['district'], props['city'], props['state']]
              .where((e) => e != null && e.toString().isNotEmpty)
              .join(', ');

          out.add(PlaceModel(
            id: id,
            name: name,
            category: cat,
            categoryLabel: getCategoryMeta(cat).name,
            subcategory: osmVal,
            subcategoryLabel: osmVal.replaceAll('_', ' '),
            lat: pLat,
            lon: pLon,
            distanceKm: dist,
            address: addr.isNotEmpty ? addr : null,
            source: 'openstreetmap',
          ));
        }
      }
    } catch (_) {}

    // 2. Nominatim bounded viewbox fallback if Photon returned few local matches
    if (out.length < 5) {
      try {
        final delta = isAll ? 0.5 : (radiusKm / 111.0).clamp(0.03, 0.45);
        final viewbox = '${(lon - delta).toStringAsFixed(4)},${(lat + delta).toStringAsFixed(4)},${(lon + delta).toStringAsFixed(4)},${(lat - delta).toStringAsFixed(4)}';
        final uri = Uri.parse('$nominatimUrl/search').replace(queryParameters: {
          'q': q,
          'format': 'jsonv2',
          'addressdetails': '1',
          'viewbox': viewbox,
          'bounded': isAll ? '0' : '1',
          'limit': '12',
        });
        final resp = await http.get(uri, headers: {'User-Agent': 'NearNestMobile/1.0'}).timeout(const Duration(seconds: 4));
        if (resp.statusCode == 200) {
          for (final g in (jsonDecode(resp.body) as List? ?? [])) {
            final gm = g as Map<String, dynamic>;
            final pLat = double.tryParse(gm['lat'].toString());
            final pLon = double.tryParse(gm['lon'].toString());
            if (pLat == null || pLon == null) continue;
            final dist = _distanceKm(lat, lon, pLat, pLon);
            if (!isAll && dist > radiusKm) continue;
            final disp = gm['display_name']?.toString() ?? q;
            final shortName = disp.split(',').first.trim();
            if (!seen.add(shortName.toLowerCase())) continue;
            out.add(PlaceModel(
              id: 'nom:${gm['place_id'] ?? shortName}',
              name: shortName,
              category: 'shopping',
              categoryLabel: gm['type']?.toString().replaceAll('_', ' ') ?? 'Place',
              lat: pLat,
              lon: pLon,
              distanceKm: dist,
              address: disp.split(',').skip(1).take(3).join(', ').trim(),
              source: 'openstreetmap',
            ));
          }
        }
      } catch (_) {}
    }

    out.sort((a, b) => (a.distanceKm ?? 9999).compareTo(b.distanceKm ?? 9999));
    return out;
  }

  static Future<Map<String, String>> reverseGeocodeDetails(double lat, double lon) async {
    try {
      final uri = Uri.parse('$nominatimUrl/reverse').replace(queryParameters: {
        'lat': lat.toString(),
        'lon': lon.toString(),
        'format': 'jsonv2',
        'addressdetails': '1',
      });
      final resp = await http.get(uri, headers: {'User-Agent': 'NearNestMobile/1.0'}).timeout(const Duration(seconds: 6));
      if (resp.statusCode == 200) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        final a = (data['address'] as Map<String, dynamic>?) ?? {};
        final streetParts = [
          a['house_number'],
          a['road'] ?? a['pedestrian'],
          a['neighbourhood'] ?? a['suburb'] ?? a['quarter'],
        ].where((e) => e != null && e.toString().isNotEmpty).join(', ');
        final city = (a['city'] ?? a['town'] ?? a['village'] ?? a['state_district'] ?? a['county'] ?? '').toString();
        final postcode = (a['postcode'] ?? '').toString();
        final fallbackAddr = (data['display_name']?.toString() ?? '').split(',').take(3).join(', ').trim();
        return {
          'address': streetParts.isNotEmpty ? streetParts : fallbackAddr,
          'city': city,
          'postalCode': postcode,
        };
      }
    } catch (_) {}
    return {'address': '', 'city': '', 'postalCode': ''};
  }

  static Future<String> reverseGeocode(double lat, double lon) async {
    final key = 'rev:${lat.toStringAsFixed(3)}:${lon.toStringAsFixed(3)}';
    if (_cache[key]?.isValid == true) return _cache[key]!.value as String;
    try {
      final uri = Uri.parse('$nominatimUrl/reverse').replace(queryParameters: {
        'lat': lat.toString(),
        'lon': lon.toString(),
        'format': 'jsonv2',
        'addressdetails': '1',
      });
      final resp = await http.get(uri, headers: {'User-Agent': 'NearNestMobile/1.0'}).timeout(const Duration(seconds: 6));
      if (resp.statusCode == 200) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        final addr = (data['address'] as Map<String, dynamic>?) ?? {};
        final parts = [
          addr['neighbourhood'],
          addr['suburb'],
          addr['city'] ?? addr['town'] ?? addr['village'],
        ].where((e) => e != null && e.toString().isNotEmpty).take(2).join(', ');
        if (parts.isNotEmpty) {
          _cache[key] = _CacheEntry(parts, const Duration(minutes: 15));
          return parts;
        }
        final display = data['display_name']?.toString();
        if (display != null && display.isNotEmpty) {
          final short = display.split(',').take(2).join(', ');
          _cache[key] = _CacheEntry(short, const Duration(minutes: 15));
          return short;
        }
      }
    } catch (_) {}
    return '${lat.toStringAsFixed(4)}, ${lon.toStringAsFixed(4)}';
  }

  static Future<List<Map<String, dynamic>>> geocode(String query) async {
    final clean = query.trim();
    if (clean.length < 2) return [];
    final key = 'geo:${clean.toLowerCase()}';
    if (_cache[key]?.isValid == true) return _cache[key]!.value as List<Map<String, dynamic>>;

    final uri = Uri.parse('$nominatimUrl/search').replace(queryParameters: {
      'q': clean,
      'format': 'jsonv2',
      'limit': '6',
    });
    final resp = await http.get(uri, headers: {'User-Agent': 'NearNestMobile/1.0'}).timeout(const Duration(seconds: 8));
    if (resp.statusCode != 200) return [];
    final rows = (jsonDecode(resp.body) as List).cast<Map<String, dynamic>>();
    _cache[key] = _CacheEntry(rows, const Duration(minutes: 20));
    return rows;
  }

  static Future<RouteResult?> getDirections({
    required double startLat,
    required double startLon,
    required double endLat,
    required double endLon,
    String profile = 'driving',
  }) async {
    final key =
        'dir:${startLat.toStringAsFixed(3)}:${startLon.toStringAsFixed(3)}:${endLat.toStringAsFixed(4)}:${endLon.toStringAsFixed(4)}:$profile';
    if (_cache[key]?.isValid == true) return _cache[key]!.value as RouteResult;

    if (_shouldTryBackend) {
      try {
        final uri = Uri.parse('$apiBaseUrl/api/directions').replace(queryParameters: {
          'start_lat': startLat.toString(),
          'start_lon': startLon.toString(),
          'end_lat': endLat.toString(),
          'end_lon': endLon.toString(),
          'profile': profile,
        });
        final resp = await http.get(uri, headers: await _headers()).timeout(const Duration(seconds: 3));
        if (resp.statusCode == 200) {
          final r = RouteResult.fromJson(jsonDecode(resp.body) as Map<String, dynamic>);
          _cache[key] = _CacheEntry(r, const Duration(minutes: 10));
          return r;
        }
      } catch (_) {
        _backendAlive = false;
      }
    }

    final pMap = {'driving': 'driving', 'walking': 'foot', 'cycling': 'bike'};
    final url = '$osrmUrl/route/v1/${pMap[profile] ?? 'driving'}/$startLon,$startLat;$endLon,$endLat?overview=full&geometries=geojson&steps=true';
    final resp = await http.get(Uri.parse(url), headers: {'User-Agent': 'NearNestMobile/1.0'}).timeout(const Duration(seconds: 10));
    if (resp.statusCode != 200) return null;
    final data = jsonDecode(resp.body) as Map<String, dynamic>;
    final routes = data['routes'] as List?;
    if (routes == null || routes.isEmpty) return null;
    final r = routes.first as Map<String, dynamic>;
    final coords = ((r['geometry']?['coordinates']) as List? ?? [])
        .map((c) => [(c[1] as num).toDouble(), (c[0] as num).toDouble()])
        .toList();

    final parsedSteps = <RouteStep>[];
    final legs = (r['legs'] as List?) ?? [];
    if (legs.isNotEmpty) {
      final rawSteps = (legs.first['steps'] as List?) ?? [];
      for (final s in rawSteps) {
        final sm = s as Map<String, dynamic>;
        final man = (sm['maneuver'] as Map<String, dynamic>?) ?? {};
        final loc = (man['location'] as List?) ?? [];
        if (loc.length < 2) continue;
        final mType = man['type']?.toString() ?? 'continue';
        final mMod = man['modifier']?.toString() ?? '';
        final road = sm['name']?.toString() ?? '';
        final distM = (sm['distance'] as num?)?.toDouble() ?? 0;
        parsedSteps.add(RouteStep(
          instruction: _formatStepInstruction(mType, mMod, road),
          type: mType,
          modifier: mMod,
          lon: (loc[0] as num).toDouble(),
          lat: (loc[1] as num).toDouble(),
          distanceMeters: distM,
          streetName: road,
        ));
      }
    }

    final distKm = ((r['distance'] as num).toDouble()) / 1000.0;
    var durMin = ((r['duration'] as num).toDouble()) / 60.0;
    if (profile == 'walking') durMin = (distKm / 4.8) * 60.0;
    if (profile == 'cycling') durMin = (distKm / 14.0) * 60.0;
    final res = RouteResult(
      profile: profile,
      distanceKm: double.parse(distKm.toStringAsFixed(2)),
      durationMinutes: double.parse(durMin.toStringAsFixed(1)),
      geometry: coords,
      steps: parsedSteps,
      attribution: 'Route via OSRM · © OpenStreetMap contributors',
    );
    _cache[key] = _CacheEntry(res, const Duration(minutes: 10));
    return res;
  }

  static String _formatStepInstruction(String type, String modifier, String road) {
    final onto = road.isNotEmpty ? ' onto $road' : '';
    if (type == 'arrive') return 'Arrive at destination';
    if (type == 'depart') return road.isNotEmpty ? 'Head on $road' : 'Start route';
    if (type == 'roundabout' || type == 'rotary') return 'Enter roundabout$onto';
    switch (modifier) {
      case 'left':
        return 'Turn left$onto';
      case 'right':
        return 'Turn right$onto';
      case 'slight left':
        return 'Keep slight left$onto';
      case 'slight right':
        return 'Keep slight right$onto';
      case 'sharp left':
        return 'Sharp left$onto';
      case 'sharp right':
        return 'Sharp right$onto';
      case 'uturn':
        return 'Make a U-turn$onto';
      default:
        return road.isNotEmpty ? 'Continue onto $road' : 'Continue straight';
    }
  }

  static Future<Map<String, dynamic>> askAI({
    required String query,
    required double lat,
    required double lon,
  }) async {
    if (_shouldTryBackend) {
      try {
        final resp = await http
            .post(
              Uri.parse('$apiBaseUrl/api/ai-assistant'),
              headers: await _headers(),
              body: jsonEncode({'query': query, 'lat': lat, 'lon': lon}),
            )
            .timeout(const Duration(seconds: 4));
        if (resp.statusCode == 200) {
          return jsonDecode(resp.body) as Map<String, dynamic>;
        }
      } catch (_) {
        _backendAlive = false;
      }
    }

    final lower = query.trim().toLowerCase();

    if (RegExp(r'^(hi|hello|hey|help|what can you do|menu)\b').hasMatch(lower)) {
      return {
        'reply':
            'Hi! I am NearNest AI. Tell me what you need — for example:\n• "I am hungry" or "Best 5-star restaurants"\n• "Fever / need medicine" or "Nearest hospital"\n• "Where can I buy milk / rice?"\n• "Need cash" or "Petrol pump nearby"',
        'places': <Map<String, dynamic>>[],
        'suggestions': [
          'Best 5-star shops near me',
          'Nearest hospital',
          'I am hungry',
          'ATMs near me',
        ],
      };
    }

    double radiusKm = 5.0;
    final m = RegExp(r'(\d+(?:\.\d+)?)\s*km').firstMatch(lower);
    if (m != null) {
      radiusKm = (double.tryParse(m.group(1) ?? '5') ?? 5.0).clamp(1.0, 25.0);
    }

    var category = 'all';
    if (lower.contains('hospital') ||
        lower.contains('pharmac') ||
        lower.contains('clinic') ||
        lower.contains('doctor') ||
        lower.contains('medical') ||
        lower.contains('fever') ||
        lower.contains('sick') ||
        lower.contains('pain') ||
        lower.contains('emergency') ||
        lower.contains('medicine') ||
        lower.contains('tablet')) {
      category = 'healthcare';
    } else if (lower.contains('restaurant') ||
        lower.contains('cafe') ||
        lower.contains('food') ||
        lower.contains('hotel') ||
        lower.contains('bakery') ||
        lower.contains('hungry') ||
        lower.contains('eat') ||
        lower.contains('lunch') ||
        lower.contains('dinner') ||
        lower.contains('breakfast') ||
        lower.contains('coffee') ||
        lower.contains('tea') ||
        lower.contains('biryani') ||
        lower.contains('pizza')) {
      category = 'food';
    } else if (lower.contains('atm') || lower.contains('bank') || lower.contains('cash') || lower.contains('money')) {
      category = 'banking';
    } else if (lower.contains('petrol') ||
        lower.contains('fuel') ||
        lower.contains('diesel') ||
        lower.contains('ev') ||
        lower.contains('charg') ||
        lower.contains('bus') ||
        lower.contains('train') ||
        lower.contains('station') ||
        lower.contains('parking')) {
      category = 'transportation';
    } else if (lower.contains('school') || lower.contains('college') || lower.contains('university') || lower.contains('library') || lower.contains('study')) {
      category = 'education';
    } else if (lower.contains('police') || lower.contains('post') || lower.contains('government')) {
      category = 'government';
    } else if (lower.contains('shop') ||
        lower.contains('store') ||
        lower.contains('market') ||
        lower.contains('grocery') ||
        lower.contains('mall') ||
        lower.contains('buy') ||
        lower.contains('price')) {
      category = 'shopping';
    } else if (lower.contains('mechanic') ||
        lower.contains('plumber') ||
        lower.contains('electrician') ||
        lower.contains('repair') ||
        lower.contains('puncture') ||
        lower.contains('breakdown') ||
        lower.contains('ac ') ||
        lower.contains('clean')) {
      category = 'local_services';
    }

    final wantsRating = lower.contains('best') ||
        lower.contains('top') ||
        lower.contains('star') ||
        lower.contains('5') ||
        lower.contains('rat') ||
        lower.contains('recommend') ||
        lower.contains('compare');

    // Extract clean search keywords for product & POI matching
    final cleanedKeyword = lower
        .replaceAll(RegExp(r'\b(find|show|get|me|near|nearby|nearest|closest|best|top|5|star|rated|recommend|compare|within|km|where|can|i|buy|need|is|are|there|any|the|a|an|in|this|area|around|for|to)\b'), ' ')
        .replaceAll(RegExp(r'\d+(?:\.\d+)?'), ' ')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();

    // Run product search, category nearby search, and specific POI search in parallel
    final searchTasks = await Future.wait([
      cleanedKeyword.length >= 2
          ? searchProductsWithShops(query: cleanedKeyword, userLat: lat, userLon: lon)
          : Future.value(<Map<String, dynamic>>[]),
      fetchNearby(lat: lat, lon: lon, radiusKm: radiusKm, category: category, limit: 20),
      cleanedKeyword.length >= 2
          ? searchOsmPoi(query: cleanedKeyword, lat: lat, lon: lon, radiusKm: radiusKm < 10 ? 10 : radiusKm)
          : Future.value(<PlaceModel>[]),
    ]);

    final productHits = searchTasks[0] as List<Map<String, dynamic>>;
    var places = searchTasks[1] as List<PlaceModel>;
    final poiHits = searchTasks[2] as List<PlaceModel>;

    // Auto-expand radius if tight radius returned nothing
    if (places.isEmpty && poiHits.isEmpty && radiusKm < 15.0) {
      radiusKm = 15.0;
      places = await fetchNearby(lat: lat, lon: lon, radiusKm: radiusKm, category: category, limit: 20);
      if (places.isEmpty && category != 'all') {
        places = await fetchNearby(lat: lat, lon: lon, radiusKm: radiusKm, category: 'all', limit: 20);
      }
    }

    // Merge POI matches + category nearby places + shops selling matched products
    final merged = <PlaceModel>[];
    final seenIds = <String>{};
    for (final hit in productHits) {
      final shop = hit['shop'] as PlaceModel;
      if (seenIds.add(shop.id)) merged.add(shop);
    }
    for (final p in poiHits) {
      if (seenIds.add(p.id) && seenIds.add(p.name.toLowerCase())) merged.add(p);
    }
    for (final p in places) {
      if (seenIds.add(p.id) && seenIds.add(p.name.toLowerCase())) merged.add(p);
    }

    // Enrich with real 5-star ratings from Cloud Firestore reviews
    final ratingMap = <String, List<int>>{};
    if (FirebaseBootstrap.initialized && merged.isNotEmpty) {
      try {
        final revSnap = await FirebaseFirestore.instance
            .collection('reviews')
            .where('status', isEqualTo: 'active')
            .limit(200)
            .get()
            .timeout(const Duration(seconds: 4));
        for (final doc in revSnap.docs) {
          final d = doc.data();
          final pid = d['placeId']?.toString() ?? '';
          final r = (d['rating'] as num?)?.toInt();
          if (pid.isNotEmpty && r != null && r >= 1 && r <= 5) {
            ratingMap.putIfAbsent(pid, () => []).add(r);
          }
        }
      } catch (_) {}
    }

    final enriched = merged.map((p) {
      final revs = ratingMap[p.id];
      if (revs != null && revs.isNotEmpty) {
        final avg = double.parse((revs.reduce((a, b) => a + b) / revs.length).toStringAsFixed(1));
        return PlaceModel(
          id: p.id,
          name: p.name,
          category: p.category,
          categoryLabel: p.categoryLabel,
          subcategory: p.subcategory,
          subcategoryLabel: p.subcategoryLabel,
          lat: p.lat,
          lon: p.lon,
          distanceKm: p.distanceKm,
          address: p.address,
          phone: p.phone,
          website: p.website,
          openingHours: p.openingHours,
          verified: p.verified,
          rating: avg,
          reviewCount: revs.length,
          source: p.source,
        );
      }
      return p;
    }).toList();

    if (wantsRating) {
      enriched.sort((a, b) {
        final ra = a.rating ?? -1.0;
        final rb = b.rating ?? -1.0;
        if (rb != ra) return rb.compareTo(ra);
        return (a.distanceKm ?? 9999).compareTo(b.distanceKm ?? 9999);
      });
    } else {
      enriched.sort((a, b) => (a.distanceKm ?? 9999).compareTo(b.distanceKm ?? 9999));
    }

    final top = enriched.take(8).toList();
    final buffer = StringBuffer();

    if (productHits.isNotEmpty) {
      buffer.writeln('Found ${productHits.length} matching product(s) in nearby verified shops:');
      for (final hit in productHits.take(4)) {
        final prod = hit['product'] as Map<String, dynamic>;
        final shop = hit['shop'] as PlaceModel;
        final distStr = shop.distanceKm != null ? '${shop.distanceKm!.toStringAsFixed(1)} km' : 'nearby';
        buffer.writeln('• ${prod['name']} (₹${prod['sellingPrice'] ?? 0}) at ${shop.name} · $distStr');
      }
      buffer.writeln();
    }

    if (top.isEmpty && productHits.isEmpty) {
      buffer.write('I could not find matching places within ${radiusKm.toStringAsFixed(0)} km for "$query". Try searching on the full map or asking for a broader category like hospitals, food, ATMs, or shops.');
    } else if (top.isNotEmpty) {
      final ratedCount = top.where((p) => p.rating != null).length;
      final header = wantsRating
          ? (ratedCount > 0
              ? 'Top recommended places based on 5-star ratings & distance within ${radiusKm.toStringAsFixed(0)} km:'
              : 'Nearest places within ${radiusKm.toStringAsFixed(0)} km (no 5-star reviews yet; sorted by distance):')
          : 'Here are the best nearby options within ${radiusKm.toStringAsFixed(0)} km:';
      buffer.writeln(header);
      for (final p in top.take(5)) {
        final distStr = p.distanceKm != null ? '${p.distanceKm!.toStringAsFixed(1)} km' : 'nearby';
        final rateStr = p.rating != null ? '★ ${p.rating!.toStringAsFixed(1)}/5 (${p.reviewCount})' : 'Not rated yet';
        buffer.writeln('• ${p.name} — $rateStr · $distStr');
      }
    }

    final suggestions = <String>[
      if (category != 'healthcare') 'Nearest hospital & pharmacy',
      if (category != 'food') 'Best 5-star restaurants near me',
      if (!wantsRating) 'Compare top rated near me',
      if (radiusKm < 15) 'Search within 15 km',
      if (category != 'shopping') 'Nearby shops & groceries',
    ].take(4).toList();

    return {
      'reply': buffer.toString().trim(),
      'places': top.map((p) => p.toJson()).toList(),
      'suggestions': suggestions,
    };
  }

  /// Fetch real reviews from Cloud Firestore for a place.
  static Future<List<Map<String, dynamic>>> fetchReviews(String placeId) async {
    if (!FirebaseBootstrap.initialized) return [];
    try {
      final snap = await FirebaseFirestore.instance
          .collection('reviews')
          .where('placeId', isEqualTo: placeId)
          .get()
          .timeout(const Duration(seconds: 5));
      return snap.docs
          .map((d) => {'id': d.id, ...d.data()})
          .where((r) => r['status'] != 'removed')
          .toList();
    } catch (_) {
      return [];
    }
  }

  /// Submit a review directly to Cloud Firestore.
  static Future<Map<String, dynamic>> submitReview({
    required String placeId,
    required String placeName,
    required String category,
    required int rating,
    required String comment,
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      throw Exception('Please sign in to submit a review.');
    }
    final now = DateTime.now().toUtc().toIso8601String();
    final data = {
      'placeId': placeId,
      'placeName': placeName,
      'category': category,
      'rating': rating,
      'comment': comment.trim(),
      'userId': user.uid,
      'userName': user.displayName ?? user.email?.split('@').first ?? 'NearNest User',
      'userEmail': user.email ?? '',
      'status': 'active',
      'createdAt': now,
      'updatedAt': now,
    };
    final ref = await FirebaseFirestore.instance.collection('reviews').add(data);
    return {'id': ref.id, ...data};
  }

  /// Convert a Cloud Firestore `businesses` doc into a [PlaceModel].
  static PlaceModel businessToPlaceModel(
    String id,
    Map<String, dynamic> d, {
    required double userLat,
    required double userLon,
  }) {
    final pLat = (d['lat'] as num?)?.toDouble() ?? userLat;
    final pLon = (d['lon'] as num?)?.toDouble() ?? userLon;
    final cat = d['category']?.toString() ?? 'shopping';
    final distKm = double.parse(_distanceKm(userLat, userLon, pLat, pLon).toStringAsFixed(2));
    return PlaceModel(
      id: id,
      name: d['name']?.toString() ?? 'Registered Shop',
      category: cat,
      categoryLabel: getCategoryMeta(cat).name,
      lat: pLat,
      lon: pLon,
      distanceKm: distKm,
      address: [d['address'], d['city']].where((e) => e != null && e.toString().isNotEmpty).join(', '),
      phone: d['phone']?.toString(),
      website: d['website']?.toString(),
      openingHours: d['openingHours']?.toString(),
      verified: true,
      reviewCount: (d['reviewCount'] as num?)?.toInt() ?? 0,
      source: 'nearnest',
    );
  }

  /// Fetch a single approved business by Firestore ID.
  static Future<PlaceModel?> fetchBusinessPlaceById(
    String businessId, {
    required double userLat,
    required double userLon,
  }) async {
    if (!FirebaseBootstrap.initialized || businessId.isEmpty) return null;
    try {
      final doc = await FirebaseFirestore.instance
          .collection('businesses')
          .doc(businessId)
          .get()
          .timeout(const Duration(seconds: 5));
      if (!doc.exists) return null;
      final data = doc.data()!;
      if (!_isBusinessApproved(data)) return null;
      return businessToPlaceModel(doc.id, data, userLat: userLat, userLon: userLon);
    } catch (_) {
      return null;
    }
  }

  /// Search approved products and attach their parent approved shop [PlaceModel].
  static Future<List<Map<String, dynamic>>> searchProductsWithShops({
    required String query,
    required double userLat,
    required double userLon,
    double? maxDistanceKm,
  }) async {
    if (!FirebaseBootstrap.initialized) return [];
    final q = query.trim().toLowerCase();
    try {
      const cacheKey = 'mkt:approved_catalog';
      List<Map<String, dynamic>> rawProducts;
      Map<String, Map<String, dynamic>> rawShops;

      if (_cache[cacheKey]?.isValid == true) {
        final cached = _cache[cacheKey]!.value as Map<String, dynamic>;
        rawProducts = cached['products'] as List<Map<String, dynamic>>;
        rawShops = cached['shops'] as Map<String, Map<String, dynamic>>;
      } else {
        final db = FirebaseFirestore.instance;
        final results = await Future.wait([
          db.collection('products').where('status', isEqualTo: 'approved').get().timeout(const Duration(seconds: 4)),
          db.collection('businesses').where('status', whereIn: ['approved', 'active']).get().timeout(const Duration(seconds: 4)),
        ]);
        rawProducts = results[0].docs.map((d) => {'id': d.id, ...d.data()}).toList();
        rawShops = {
          for (final d in results[1].docs)
            if (_isBusinessApproved(d.data())) d.id: d.data()
        };
        _cache[cacheKey] = _CacheEntry({'products': rawProducts, 'shops': rawShops}, const Duration(minutes: 3));
      }

      final shopMap = <String, PlaceModel>{
        for (final entry in rawShops.entries)
          entry.key: businessToPlaceModel(entry.key, entry.value, userLat: userLat, userLon: userLon),
      };

      final matches = <Map<String, dynamic>>[];
      for (final d in rawProducts) {
        final bizId = d['businessId']?.toString() ?? '';
        final shop = shopMap[bizId];
        if (shop == null) continue; // Only show products whose parent shop is approved
        if (maxDistanceKm != null && (shop.distanceKm ?? 0) > maxDistanceKm) continue;

        if (q.isNotEmpty) {
          final name = (d['name'] ?? '').toString().toLowerCase();
          final cat = (d['category'] ?? '').toString().toLowerCase();
          final brand = (d['brand'] ?? '').toString().toLowerCase();
          final desc = (d['description'] ?? '').toString().toLowerCase();
          final shopName = shop.name.toLowerCase();
          if (!name.contains(q) && !cat.contains(q) && !brand.contains(q) && !desc.contains(q) && !shopName.contains(q)) {
            continue;
          }
        }
        matches.add({
          'product': d,
          'shop': shop,
        });
      }
      matches.sort((a, b) {
        final sa = a['shop'] as PlaceModel;
        final sb = b['shop'] as PlaceModel;
        return (sa.distanceKm ?? 9999).compareTo(sb.distanceKm ?? 9999);
      });
      return matches;
    } catch (_) {
      return [];
    }
  }
}
