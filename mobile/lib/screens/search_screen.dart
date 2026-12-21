import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import '../widgets/place_card.dart';
import 'main_shell.dart';
import 'place_details_screen.dart';

class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key});

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  final _ctrl = TextEditingController();
  int _mode = 0; // 0: Products & Shops, 1: Change Location
  late double _radiusKm; // 1, 2, 5, 10, 20, or 50 (= All / Full Map)
  bool _loading = false;
  bool _searched = false;
  List<Map<String, dynamic>> _locationResults = [];
  List<Map<String, dynamic>> _productMatches = [];
  List<PlaceModel> _placeMatches = [];
  Timer? _debounce;

  static const _radiusOptions = [
    (1.0, '1 km'),
    (2.0, '2 km'),
    (5.0, '5 km'),
    (10.0, '10 km'),
    (20.0, '20 km'),
    (50.0, 'All'),
  ];

  @override
  void initState() {
    super.initState();
    _radiusKm = context.read<AppState>().radiusKm;
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  void _onQueryChanged(String val) {
    _debounce?.cancel();
    if (val.trim().length < 2) return;
    _debounce = Timer(const Duration(milliseconds: 300), _search);
  }

  Future<void> _search() async {
    final q = _ctrl.text.trim();
    if (q.length < 2) return;
    final st = context.read<AppState>();
    if (!st.locationResolved) {
      await st.detectGps(startLive: true);
    }
    setState(() {
      _loading = true;
      _searched = true;
    });

    if (_mode == 1) {
      final rows = await NearNestApiService.geocode(q);
      if (!mounted) return;
      setState(() {
        _locationResults = rows;
        _loading = false;
      });
      return;
    }

    final lower = q.toLowerCase();
    final isAll = _radiusKm >= 50.0;
    final results = await Future.wait([
      NearNestApiService.searchProductsWithShops(
        query: q,
        userLat: st.lat,
        userLon: st.lon,
        maxDistanceKm: isAll ? null : _radiusKm,
      ),
      NearNestApiService.fetchNearby(
        lat: st.lat,
        lon: st.lon,
        radiusKm: _radiusKm,
        category: 'all',
        limit: 80,
      ),
      NearNestApiService.searchOsmPoi(
        query: q,
        lat: st.lat,
        lon: st.lon,
        radiusKm: _radiusKm,
      ),
    ]);

    final prodMatches = results[0] as List<Map<String, dynamic>>;
    final nearby = results[1] as List<PlaceModel>;
    final poiMatches = results[2] as List<PlaceModel>;

    final placeMatches = <PlaceModel>[...poiMatches];
    final seenNames = placeMatches.map((e) => e.name.toLowerCase()).toSet();

    for (final p in nearby) {
      final name = p.name.toLowerCase();
      final cat = p.categoryLabel.toLowerCase();
      final addr = (p.address ?? '').toLowerCase();
      final sub = (p.subcategoryLabel ?? '').toLowerCase();
      final withinRadius = isAll || (p.distanceKm ?? 0) <= _radiusKm;
      if (withinRadius && (name.contains(lower) || cat.contains(lower) || addr.contains(lower) || sub.contains(lower))) {
        if (seenNames.add(name)) {
          placeMatches.add(p);
        }
      }
    }
    placeMatches.sort((a, b) => (a.distanceKm ?? 9999).compareTo(b.distanceKm ?? 9999));

    if (!mounted) return;
    setState(() {
      _productMatches = prodMatches;
      _placeMatches = placeMatches;
      _loading = false;
    });
  }

  void _routeToShop(PlaceModel shop) {
    final st = context.read<AppState>();
    st.setRadius(_radiusKm);
    st.setPendingRouteTarget(shop);
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const MainShell(initialIndex: 1)),
      (r) => false,
    );
  }

  void _openShopDetails(PlaceModel shop) {
    context.read<AppState>().recordView(shop);
    Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: shop)));
  }

  @override
  Widget build(BuildContext context) {
    final st = context.read<AppState>();
    return Scaffold(
      appBar: AppBar(title: const Text('Search', style: TextStyle(fontWeight: FontWeight.w800))),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            SegmentedButton<int>(
              segments: const [
                ButtonSegment(value: 0, icon: Icon(Icons.shopping_bag_rounded, size: 16), label: Text('Products & Shops')),
                ButtonSegment(value: 1, icon: Icon(Icons.location_on_rounded, size: 16), label: Text('Location')),
              ],
              selected: {_mode},
              onSelectionChanged: (s) {
                setState(() {
                  _mode = s.first;
                  _searched = false;
                });
              },
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _ctrl,
              textInputAction: TextInputAction.search,
              onChanged: _onQueryChanged,
              onSubmitted: (_) => _search(),
              decoration: InputDecoration(
                hintText: _mode == 0
                    ? 'Search product, shop, hospital, restaurant...'
                    : 'City, address, or landmark...',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: IconButton(icon: const Icon(Icons.arrow_forward_rounded), onPressed: _search),
              ),
            ),
            if (_mode == 0) ...[
              const SizedBox(height: 10),
              SizedBox(
                height: 36,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: _radiusOptions.map((opt) {
                    final selected = (_radiusKm - opt.$1).abs() < 0.1;
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(opt.$2, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                        selected: selected,
                        onSelected: (_) {
                          setState(() => _radiusKm = opt.$1);
                          st.setRadius(opt.$1);
                          if (_ctrl.text.trim().length >= 2) _search();
                        },
                      ),
                    );
                  }).toList(),
                ),
              ),
              const SizedBox(height: 8),
            ] else ...[
              const SizedBox(height: 10),
              ListTile(
                leading: const CircleAvatar(
                  backgroundColor: Color(0xFFCCFBF1),
                  child: Icon(Icons.my_location_rounded, color: Color(0xFF0D9488)),
                ),
                title: const Text('Use Current GPS Location', style: TextStyle(fontWeight: FontWeight.w700)),
                onTap: () async {
                  await st.detectGps(startLive: true);
                  NearNestApiService.clearCache();
                  if (!context.mounted) return;
                  Navigator.of(context).pushAndRemoveUntil(
                    MaterialPageRoute(builder: (_) => const MainShell(initialIndex: 1)),
                    (r) => false,
                  );
                },
              ),
              const Divider(),
            ],
            if (_loading) const Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()),
            if (!_loading)
              Expanded(
                child: _mode == 1
                    ? ListView.builder(
                        itemCount: _locationResults.length,
                        itemBuilder: (_, i) {
                          final r = _locationResults[i];
                          final name = r['display_name']?.toString() ?? '';
                          return ListTile(
                            leading: const Icon(Icons.location_on_outlined, color: Color(0xFF2563EB)),
                            title: Text(name, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)),
                            onTap: () {
                              final lat = double.tryParse(r['lat'].toString()) ?? st.lat;
                              final lon = double.tryParse(r['lon'].toString()) ?? st.lon;
                              st.setLocation(lat, lon, name.split(',').take(2).join(', '));
                              NearNestApiService.clearCache();
                              Navigator.of(context).pushAndRemoveUntil(
                                MaterialPageRoute(builder: (_) => const MainShell(initialIndex: 1)),
                                (r) => false,
                              );
                            },
                          );
                        },
                      )
                    : !_searched
                        ? const Center(
                            child: Text(
                              'Pick a radius (1 km – 20 km or All) and search any product, shop, or place nearby.',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: Color(0xFF64748B)),
                            ),
                          )
                        : (_productMatches.isEmpty && _placeMatches.isEmpty)
                            ? Center(
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      'No matches found within ${_radiusKm >= 50 ? "All" : "${_radiusKm.toInt()} km"}.',
                                      style: const TextStyle(color: Color(0xFF64748B)),
                                    ),
                                    if (_radiusKm < 50) ...[
                                      const SizedBox(height: 10),
                                      FilledButton.tonal(
                                        onPressed: () {
                                          setState(() => _radiusKm = 50.0);
                                          st.setRadius(50.0);
                                          _search();
                                        },
                                        child: const Text('Expand to Full Map (All)'),
                                      ),
                                    ],
                                  ],
                                ),
                              )
                            : ListView(
                                children: [
                                  if (_productMatches.isNotEmpty) ...[
                                    Text(
                                      'Matching Products (${_productMatches.length})',
                                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                                    ),
                                    const SizedBox(height: 8),
                                    ..._productMatches.map((entry) {
                                      final prod = entry['product'] as Map<String, dynamic>;
                                      final shop = entry['shop'] as PlaceModel;
                                      final avail = prod['available'] != false;
                                      return Card(
                                        margin: const EdgeInsets.only(bottom: 10),
                                        child: Padding(
                                          padding: const EdgeInsets.all(14),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Row(
                                                children: [
                                                  Container(
                                                    width: 40,
                                                    height: 40,
                                                    decoration: BoxDecoration(
                                                      color: const Color(0xFFCCFBF1),
                                                      borderRadius: BorderRadius.circular(12),
                                                    ),
                                                    child: const Icon(Icons.inventory_2_rounded, color: Color(0xFF0D9488)),
                                                  ),
                                                  const SizedBox(width: 10),
                                                  Expanded(
                                                    child: Column(
                                                      crossAxisAlignment: CrossAxisAlignment.start,
                                                      children: [
                                                        Text(
                                                          prod['name']?.toString() ?? 'Product',
                                                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                                                        ),
                                                        Text(
                                                          '₹${prod['sellingPrice'] ?? 0} · ${avail ? 'In Stock' : 'Out of Stock'}',
                                                          style: const TextStyle(
                                                            fontSize: 12.5,
                                                            fontWeight: FontWeight.w700,
                                                            color: Color(0xFF0D9488),
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              const Divider(height: 18),
                                              InkWell(
                                                onTap: () => _openShopDetails(shop),
                                                borderRadius: BorderRadius.circular(10),
                                                child: Row(
                                                  children: [
                                                    const Icon(Icons.storefront_rounded, size: 18, color: Color(0xFF2563EB)),
                                                    const SizedBox(width: 8),
                                                    Expanded(
                                                      child: Column(
                                                        crossAxisAlignment: CrossAxisAlignment.start,
                                                        children: [
                                                          Row(
                                                            children: [
                                                              Flexible(
                                                                child: Text(
                                                                  shop.name,
                                                                  maxLines: 1,
                                                                  overflow: TextOverflow.ellipsis,
                                                                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700),
                                                                ),
                                                              ),
                                                              const SizedBox(width: 4),
                                                              const Icon(Icons.verified_rounded, size: 14, color: Color(0xFF2563EB)),
                                                            ],
                                                          ),
                                                          if ((shop.address ?? '').isNotEmpty)
                                                            Text(
                                                              '${shop.address}${shop.distanceKm != null ? ' · ${shop.distanceKm!.toStringAsFixed(1)} km' : ''}',
                                                              maxLines: 1,
                                                              overflow: TextOverflow.ellipsis,
                                                              style: const TextStyle(fontSize: 11.5, color: Color(0xFF64748B)),
                                                            ),
                                                        ],
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(height: 10),
                                              Row(
                                                mainAxisAlignment: MainAxisAlignment.end,
                                                children: [
                                                  OutlinedButton.icon(
                                                    onPressed: () => _openShopDetails(shop),
                                                    icon: const Icon(Icons.store_rounded, size: 16),
                                                    label: const Text('View Shop'),
                                                  ),
                                                  const SizedBox(width: 8),
                                                  FilledButton.icon(
                                                    style: FilledButton.styleFrom(backgroundColor: const Color(0xFF14B8A6)),
                                                    onPressed: () => _routeToShop(shop),
                                                    icon: const Icon(Icons.directions_rounded, size: 16),
                                                    label: const Text('Route'),
                                                  ),
                                                ],
                                              ),
                                            ],
                                          ),
                                        ),
                                      );
                                    }),
                                    const SizedBox(height: 10),
                                  ],
                                  if (_placeMatches.isNotEmpty) ...[
                                    Text(
                                      'Matching Shops & Places (${_placeMatches.length})',
                                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                                    ),
                                    const SizedBox(height: 8),
                                    ..._placeMatches.map(
                                      (p) => PlaceCard(
                                        place: p,
                                        onTap: () => _openShopDetails(p),
                                        onRoute: () => _routeToShop(p),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
              ),
          ],
        ),
      ),
    );
  }
}
