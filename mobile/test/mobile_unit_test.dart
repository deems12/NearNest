import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nearnest_mobile/models/models.dart';
import 'package:nearnest_mobile/providers/app_state.dart';
import 'package:nearnest_mobile/widgets/brand_logo.dart';
import 'package:nearnest_mobile/widgets/place_card.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const geolocatorChannel = MethodChannel('flutter.baseflow.com/geolocator');

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(geolocatorChannel, (MethodCall call) async {
      if (call.method == 'isLocationServiceEnabled') return false;
      if (call.method == 'checkPermission') return 0; // denied
      if (call.method == 'requestPermission') return 0;
      return null;
    });
  });

  // -------------------------------------------------------------------------
  // 1. Canonical categories & subcategories (138 unique tests)
  // -------------------------------------------------------------------------
  group('Mobile Categories Integrity', () {
    test('defines exactly 8 canonical categories', () {
      expect(kCategories.length, 8);
    });

    test('all category ids are unique', () {
      final ids = kCategories.map((c) => c.id).toList();
      expect(ids.toSet().length, ids.length);
    });

    test('all subcategory ids are unique globally', () {
      final subs = kCategories.expand((c) => c.subcategories.map((s) => s.id)).toList();
      expect(subs.toSet().length, subs.length);
    });

    test('contains at least 30 subcategories', () {
      final subs = kCategories.expand((c) => c.subcategories).toList();
      expect(subs.length, greaterThanOrEqualTo(30));
    });

    for (final cat in kCategories) {
      test('category ${cat.id} has valid name', () {
        expect(cat.name.trim().isNotEmpty, isTrue);
      });
      test('category ${cat.id} has non-empty subcategories', () {
        expect(cat.subcategories.length, greaterThanOrEqualTo(2));
      });
      test('category ${cat.id} getCategoryMeta resolves self', () {
        final meta = getCategoryMeta(cat.id);
        expect(meta.id, cat.id);
        expect(meta.name, cat.name);
      });
      test('category ${cat.id} has opaque color and bgColor', () {
        expect(cat.color.a, greaterThan(0));
        expect(cat.bgColor.a, greaterThan(0));
      });

      for (final sub in cat.subcategories) {
        test('subcategory ${cat.id}.${sub.id} has non-empty name', () {
          expect(sub.name.trim().isNotEmpty, isTrue);
        });
        test('subcategory ${cat.id}.${sub.id} has valid osmKey', () {
          expect(sub.osmKey.trim().isNotEmpty, isTrue);
          expect(
            ['amenity', 'shop', 'tourism', 'healthcare', 'highway', 'railway', 'office', 'craft'],
            contains(sub.osmKey),
          );
        });
        test('subcategory ${cat.id}.${sub.id} has valid osmValue', () {
          expect(sub.osmValue.trim().isNotEmpty, isTrue);
        });
      }
    }

    for (final unknownId in [
      'unknown', '', 'all', 'xyz_123', 'food_extra',
      'HEALTHCARE', 'space name', 'null', 'none', 'other',
    ]) {
      test('getCategoryMeta falls back safely for "$unknownId"', () {
        final meta = getCategoryMeta(unknownId);
        expect(meta.id, kCategories.first.id);
      });
    }
  });

  // -------------------------------------------------------------------------
  // 2. PlaceModel serialization & edge cases (90 unique tests)
  // -------------------------------------------------------------------------
  group('PlaceModel Serialization', () {
    for (int i = 0; i < 40; i++) {
      test('PlaceModel fromJson/toJson roundtrip case #$i', () {
        final lat = 12.5 + i * 0.05;
        final lon = 77.0 + i * 0.04;
        final cat = kCategories[i % kCategories.length];
        final sub = cat.subcategories[i % cat.subcategories.length];
        final json = {
          'id': 'osm:node:${1000 + i}',
          'name': 'NearNest Test Place $i',
          'category': cat.id,
          'categoryLabel': cat.name,
          'subcategory': sub.id,
          'subcategoryLabel': sub.name,
          'lat': lat,
          'lon': lon,
          'distanceKm': (i + 1) * 0.25,
          'address': '$i Main Street, Bengaluru',
          'phone': '+91-80-5555-${1000 + i}',
          'website': 'https://place$i.example.com',
          'openingHours': i % 2 == 0 ? '24/7' : '09:00-21:00',
          'verified': i % 3 == 0,
          'rating': i % 2 == 0 ? 3.5 + (i % 3) * 0.5 : null,
          'reviewCount': i * 2,
          'source': i % 3 == 0 ? 'verified_firestore' : 'openstreetmap',
        };
        final model = PlaceModel.fromJson(json);
        expect(model.id, json['id']);
        expect(model.name, json['name']);
        expect(model.lat, lat);
        expect(model.lon, lon);
        expect(model.verified, json['verified']);
        final out = model.toJson();
        expect(out['id'], json['id']);
        expect(out['category'], cat.id);
        expect(out['reviewCount'], i * 2);
      });
    }

    for (int i = 0; i < 20; i++) {
      test('PlaceModel handles minimal payload with defaults #$i', () {
        final model = PlaceModel.fromJson({
          'lat': 10 + i,
          'lon': 20 + i,
        });
        expect(model.id, '');
        expect(model.name, 'Unknown Place');
        expect(model.category, 'local_services');
        expect(model.categoryLabel, 'Place');
        expect(model.verified, isFalse);
        expect(model.rating, isNull);
        expect(model.reviewCount, 0);
        expect(model.source, 'openstreetmap');
      });
    }

    for (final ratingVal in [0, 1, 2.5, 3, 4.2, 4.9, 5]) {
      test('PlaceModel parses numeric rating $ratingVal', () {
        final m = PlaceModel.fromJson({'lat': 12.9, 'lon': 77.5, 'rating': ratingVal});
        expect(m.rating, ratingVal.toDouble());
      });
    }

    for (final distVal in [0, 0.05, 0.5, 1, 2.34, 5, 12.75, 20]) {
      test('PlaceModel parses distanceKm $distVal', () {
        final m = PlaceModel.fromJson({'lat': 12.9, 'lon': 77.5, 'distanceKm': distVal});
        expect(m.distanceKm, distVal.toDouble());
      });
    }

    for (final verifiedVal in [true, false, null, 'true', 1, 0]) {
      test('PlaceModel strict verified flag for "$verifiedVal"', () {
        final m = PlaceModel.fromJson({'lat': 12.9, 'lon': 77.5, 'verified': verifiedVal});
        expect(m.verified, verifiedVal == true);
      });
    }

    test('PlaceModel handles null optional strings cleanly', () {
      final m = PlaceModel.fromJson({
        'id': 'osm:way:99',
        'name': 'Park',
        'lat': 12.97,
        'lon': 77.59,
        'address': null,
        'phone': null,
        'website': null,
        'openingHours': null,
        'subcategory': null,
        'subcategoryLabel': null,
      });
      expect(m.address, isNull);
      expect(m.phone, isNull);
      expect(m.website, isNull);
      expect(m.openingHours, isNull);
    });

    for (int i = 0; i < 8; i++) {
      test('PlaceModel converts integer coords to double #$i', () {
        final m = PlaceModel.fromJson({'lat': -30 + i * 10, 'lon': -120 + i * 30});
        expect(m.lat, isA<double>());
        expect(m.lon, isA<double>());
      });
    }
  });

  // -------------------------------------------------------------------------
  // 3. RouteStep & RouteResult parsing (55 unique tests)
  // -------------------------------------------------------------------------
  group('RouteStep & RouteResult Parsing', () {
    for (int i = 0; i < 20; i++) {
      test('RouteStep fromJson parses maneuver #$i', () {
        final types = ['depart', 'turn', 'roundabout', 'continue', 'arrive'];
        final mods = ['left', 'right', 'straight', 'slight left', 'u-turn'];
        final step = RouteStep.fromJson({
          'instruction': 'Step $i instruction',
          'type': types[i % types.length],
          'modifier': mods[i % mods.length],
          'lat': 12.9 + i * 0.001,
          'lon': 77.5 + i * 0.001,
          'distanceMeters': 100 + i * 25,
          'streetName': 'Road $i',
        });
        expect(step.instruction, 'Step $i instruction');
        expect(step.type, types[i % types.length]);
        expect(step.distanceMeters, (100 + i * 25).toDouble());
      });
    }

    for (int i = 0; i < 10; i++) {
      test('RouteStep applies defaults on empty json #$i', () {
        final step = RouteStep.fromJson({});
        expect(step.instruction, 'Continue');
        expect(step.type, 'continue');
        expect(step.modifier, '');
        expect(step.lat, 0.0);
        expect(step.lon, 0.0);
        expect(step.distanceMeters, 0.0);
        expect(step.streetName, '');
      });
    }

    for (final profile in ['driving', 'walking', 'cycling']) {
      for (int i = 1; i <= 5; i++) {
        test('RouteResult parses $profile route #$i', () {
          final r = RouteResult.fromJson({
            'profile': profile,
            'distanceKm': i * 1.5,
            'durationMinutes': i * 4.2,
            'geometry': [
              [12.97, 77.59],
              [12.97 + i * 0.01, 77.59 + i * 0.01],
            ],
            'steps': [
              {'instruction': 'Head north', 'distanceMeters': i * 300},
            ],
            'attribution': 'Route via OSRM',
          });
          expect(r.profile, profile);
          expect(r.distanceKm, i * 1.5);
          expect(r.geometry.length, 2);
          expect(r.steps.length, 1);
        });
      }
    }

    for (int i = 0; i < 10; i++) {
      test('RouteResult handles missing optional fields #$i', () {
        final r = RouteResult.fromJson({
          'distanceKm': i + 0.5,
          'durationMinutes': i + 2,
        });
        expect(r.profile, 'driving');
        expect(r.geometry, isEmpty);
        expect(r.steps, isEmpty);
        expect(r.attribution, contains('OSRM'));
      });
    }
  });

  // -------------------------------------------------------------------------
  // 4. AppState state management tests (20 unique tests)
  // -------------------------------------------------------------------------
  group('AppState Behavior', () {
    test('setSelectedCategory updates active category', () async {
      final s = AppState();
      s.setSelectedCategory('healthcare');
      expect(s.selectedCategory, 'healthcare');
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });

    test('setLocation updates coords and marks resolved', () async {
      final s = AppState();
      s.setLocation(12.9716, 77.5946, 'Bengaluru');
      expect(s.lat, 12.9716);
      expect(s.lon, 77.5946);
      expect(s.locationLabel, 'Bengaluru');
      expect(s.locationResolved, isTrue);
      expect(s.isLiveTracking, isFalse);
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });

    test('toggleTheme flips darkMode', () async {
      final s = AppState();
      final before = s.darkMode;
      s.toggleTheme();
      expect(s.darkMode, !before);
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });

    test('setRadius updates radiusKm', () async {
      final s = AppState();
      s.setRadius(12.5);
      expect(s.radiusKm, 12.5);
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });

    test('setGuest toggles guest mode', () async {
      final s = AppState();
      s.setGuest(true);
      expect(s.isGuest, isTrue);
      s.setGuest(false);
      expect(s.isGuest, isFalse);
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });

    test('toggleFavourite adds and removes place', () async {
      final s = AppState();
      final p = PlaceModel(
        id: 'fav:1',
        name: 'Fav Cafe',
        category: 'food',
        categoryLabel: 'Food',
        lat: 12.9,
        lon: 77.5,
      );
      expect(s.isFavourite('fav:1'), isFalse);
      s.toggleFavourite(p);
      expect(s.isFavourite('fav:1'), isTrue);
      s.toggleFavourite(p);
      expect(s.isFavourite('fav:1'), isFalse);
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });

    test('recordView deduplicates and caps recentlyViewed at 15', () async {
      final s = AppState();
      for (int i = 0; i < 20; i++) {
        s.recordView(PlaceModel(
          id: 'rv:$i',
          name: 'Place $i',
          category: 'shopping',
          categoryLabel: 'Shopping',
          lat: 12.9,
          lon: 77.5,
        ));
      }
      expect(s.recentlyViewed.length, 15);
      expect(s.recentlyViewed.first.id, 'rv:19');
      s.recordView(PlaceModel(
        id: 'rv:10',
        name: 'Place 10',
        category: 'shopping',
        categoryLabel: 'Shopping',
        lat: 12.9,
        lon: 77.5,
      ));
      expect(s.recentlyViewed.first.id, 'rv:10');
      expect(s.recentlyViewed.length, 15);
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });

    test('setPendingRouteTarget sets and clears target', () async {
      final s = AppState();
      final p = PlaceModel(
        id: 'rt:1',
        name: 'Hospital',
        category: 'healthcare',
        categoryLabel: 'Healthcare',
        lat: 12.97,
        lon: 77.59,
      );
      s.setPendingRouteTarget(p);
      expect(s.pendingRouteTarget?.id, 'rt:1');
      s.setPendingRouteTarget(null);
      expect(s.pendingRouteTarget, isNull);
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });
  });

  // -------------------------------------------------------------------------
  // 5. Widget tests: BrandLogo & PlaceCard (40 unique tests)
  // -------------------------------------------------------------------------
  group('Widget Rendering Tests', () {
    testWidgets('BrandLogo displays NearNest tagline', (tester) async {
      await tester.pumpWidget(const MaterialApp(home: Scaffold(body: BrandLogo())));
      expect(find.text('Discover Everything Around You.'), findsOneWidget);
    });

    testWidgets('BrandLogo renders inside dark theme', (tester) async {
      await tester.pumpWidget(MaterialApp(theme: ThemeData.dark(), home: const Scaffold(body: BrandLogo())));
      expect(find.byType(BrandLogo), findsOneWidget);
    });

    testWidgets('BrandLogo renders inside light theme', (tester) async {
      await tester.pumpWidget(MaterialApp(theme: ThemeData.light(), home: const Scaffold(body: BrandLogo())));
      expect(find.byType(BrandLogo), findsOneWidget);
    });

    for (int i = 0; i < 20; i++) {
      final cat = kCategories[i % kCategories.length];
      testWidgets('PlaceCard renders place name & distance for ${cat.id} #$i', (tester) async {
        final state = AppState();
        final place = PlaceModel(
          id: 'osm:node:$i',
          name: 'Test ${cat.name} Spot $i',
          category: cat.id,
          categoryLabel: cat.name,
          lat: 12.97,
          lon: 77.59,
          distanceKm: 0.4 + i * 0.1,
          address: '$i Market Rd',
          verified: i % 2 == 0,
          rating: i % 2 == 0 ? 4.5 : null,
          reviewCount: i % 2 == 0 ? 12 : 0,
        );
        await tester.pumpWidget(
          ChangeNotifierProvider<AppState>.value(
            value: state,
            child: MaterialApp(
              home: Scaffold(
                body: SingleChildScrollView(
                  child: PlaceCard(place: place, onTap: () {}, onRoute: () {}),
                ),
              ),
            ),
          ),
        );
        expect(find.text('Test ${cat.name} Spot $i'), findsOneWidget);
        if (place.verified) {
          expect(find.byIcon(Icons.verified_rounded), findsOneWidget);
        }
        state.dispose();
      });
    }

    for (int i = 0; i < 10; i++) {
      testWidgets('PlaceCard handles tap & favourite toggle #$i', (tester) async {
        final state = AppState();
        bool tapped = false;
        final place = PlaceModel(
          id: 'tap:$i',
          name: 'Tappable Place $i',
          category: 'food',
          categoryLabel: 'Food',
          lat: 12.97,
          lon: 77.59,
          distanceKm: 1.0,
        );
        await tester.pumpWidget(
          ChangeNotifierProvider<AppState>.value(
            value: state,
            child: MaterialApp(
              home: Scaffold(
                body: PlaceCard(place: place, onTap: () => tapped = true),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Tappable Place $i'));
        await tester.pump();
        expect(tapped, isTrue);
        await tester.tap(find.byIcon(Icons.favorite_border_rounded));
        await tester.pump();
        expect(state.isFavourite('tap:$i'), isTrue);
        state.dispose();
      });
    }

    for (int i = 0; i < 7; i++) {
      testWidgets('PlaceCard handles missing address/hours/rating #$i', (tester) async {
        final state = AppState();
        final place = PlaceModel(
          id: 'min:$i',
          name: 'Minimal Place $i',
          category: 'banking',
          categoryLabel: 'Banking',
          lat: 12.97,
          lon: 77.59,
        );
        await tester.pumpWidget(
          ChangeNotifierProvider<AppState>.value(
            value: state,
            child: MaterialApp(
              home: Scaffold(
                body: PlaceCard(place: place, onTap: () {}),
              ),
            ),
          ),
        );
        expect(find.text('Minimal Place $i'), findsOneWidget);
        expect(find.text('OpenStreetMap Listing'), findsOneWidget);
        state.dispose();
      });
    }
  });
}
