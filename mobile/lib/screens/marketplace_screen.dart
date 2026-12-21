import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import 'main_shell.dart';
import 'place_details_screen.dart';

class MarketplaceScreen extends StatefulWidget {
  const MarketplaceScreen({super.key});

  @override
  State<MarketplaceScreen> createState() => _MarketplaceScreenState();
}

class _MarketplaceScreenState extends State<MarketplaceScreen> {
  int _tab = 0; // 0: shops, 1: products, 2: services
  bool _loading = true;
  List<dynamic> _items = [];
  Map<String, PlaceModel> _shopById = {};
  final _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final st = context.read<AppState>();
    final endpoint = _tab == 0
        ? '/api/marketplace/shops'
        : _tab == 1
            ? '/api/marketplace/products'
            : '/api/marketplace/services';
    final key = _tab == 0 ? 'shops' : _tab == 1 ? 'products' : 'services';
    List<dynamic> fetched = [];
    bool loadedViaApi = false;

    if (NearNestApiService.apiBaseUrl.isNotEmpty) {
      try {
        final resp = await http
            .get(Uri.parse('${NearNestApiService.apiBaseUrl}$endpoint'))
            .timeout(const Duration(seconds: 4));
        if (resp.statusCode == 200) {
          final data = jsonDecode(resp.body) as Map<String, dynamic>;
          fetched = (data[key] as List?) ?? [];
          loadedViaApi = true;
        }
      } catch (_) {}
    }

    final shopMap = <String, PlaceModel>{};
    try {
      final db = FirebaseFirestore.instance;
      final shopsSnap = await db.collection('businesses').where('status', isEqualTo: 'approved').get();
      for (final d in shopsSnap.docs) {
        shopMap[d.id] = NearNestApiService.businessToPlaceModel(
          d.id,
          d.data(),
          userLat: st.lat,
          userLon: st.lon,
        );
      }
      if (!loadedViaApi) {
        if (_tab == 0) {
          fetched = shopsSnap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
        } else {
          final colName = _tab == 1 ? 'products' : 'services';
          final snap = await db.collection(colName).where('status', isEqualTo: 'approved').get();
          fetched = snap.docs
              .map((d) => {'id': d.id, ...d.data()})
              .where((item) => shopMap.containsKey(item['businessId']?.toString() ?? ''))
              .toList();
        }
      }
    } catch (_) {}

    if (mounted) {
      setState(() {
        _items = fetched;
        _shopById = shopMap;
        _loading = false;
      });
    }
  }

  List<dynamic> get _filteredItems {
    final q = _searchCtrl.text.trim().toLowerCase();
    if (q.isEmpty) return _items;
    return _items.where((raw) {
      final m = raw as Map<String, dynamic>;
      final name = (m['name'] ?? '').toString().toLowerCase();
      final cat = (m['category'] ?? '').toString().toLowerCase();
      final biz = (m['businessName'] ?? '').toString().toLowerCase();
      final brand = (m['brand'] ?? '').toString().toLowerCase();
      final addr = (m['address'] ?? '').toString().toLowerCase();
      return name.contains(q) || cat.contains(q) || biz.contains(q) || brand.contains(q) || addr.contains(q);
    }).toList();
  }

  Future<void> _openShop(String businessId, {bool route = false}) async {
    final st = context.read<AppState>();
    var shop = _shopById[businessId];
    shop ??= await NearNestApiService.fetchBusinessPlaceById(businessId, userLat: st.lat, userLon: st.lon);
    if (!mounted || shop == null) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Shop location is not available.')),
        );
      }
      return;
    }
    if (route) {
      st.setPendingRouteTarget(shop);
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const MainShell(initialIndex: 1)),
        (r) => false,
      );
    } else {
      st.recordView(shop);
      Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: shop!)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = _filteredItems;
    return Scaffold(
      appBar: AppBar(title: const Text('Verified Marketplace', style: TextStyle(fontWeight: FontWeight.w800))),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 8, 14, 6),
            child: SegmentedButton<int>(
              segments: const [
                ButtonSegment(value: 0, label: Text('Shops')),
                ButtonSegment(value: 1, label: Text('Products')),
                ButtonSegment(value: 2, label: Text('Services')),
              ],
              selected: {_tab},
              onSelectionChanged: (s) {
                setState(() => _tab = s.first);
                _load();
              },
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 4, 14, 8),
            child: TextField(
              controller: _searchCtrl,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                hintText: _tab == 0
                    ? 'Search verified shops...'
                    : _tab == 1
                        ? 'Search products & see their shop...'
                        : 'Search services & providers...',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _searchCtrl.text.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear_rounded),
                        onPressed: () {
                          _searchCtrl.clear();
                          setState(() {});
                        },
                      )
                    : null,
              ),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : items.isEmpty
                    ? const Center(
                        child: Padding(
                          padding: EdgeInsets.all(24),
                          child: Text(
                            'No matching approved listings found. Unregistered OpenStreetMap shops remain visible in Explore.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: Color(0xFF64748B)),
                          ),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.all(14),
                        itemCount: items.length,
                        itemBuilder: (_, i) {
                          final m = items[i] as Map<String, dynamic>;
                          final bizId = (_tab == 0 ? m['id'] : m['businessId'])?.toString() ?? '';
                          final shop = _shopById[bizId];
                          return Card(
                            elevation: 0,
                            margin: const EdgeInsets.only(bottom: 10),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  ListTile(
                                    contentPadding: EdgeInsets.zero,
                                    leading: CircleAvatar(
                                      backgroundColor: const Color(0xFFCCFBF1),
                                      child: Icon(
                                        _tab == 0
                                            ? Icons.store_rounded
                                            : _tab == 1
                                                ? Icons.inventory_2_rounded
                                                : Icons.handyman_rounded,
                                        color: const Color(0xFF0D9488),
                                      ),
                                    ),
                                    title: Text(m['name']?.toString() ?? '', style: const TextStyle(fontWeight: FontWeight.w800)),
                                    subtitle: Text(
                                      _tab == 1
                                          ? '₹${m['sellingPrice']} · Sold by ${shop?.name ?? m['businessName'] ?? 'Verified Shop'}'
                                          : _tab == 2
                                              ? '${m['pricing'] ?? ''} · ${shop?.name ?? m['businessName'] ?? ''}'
                                              : '${m['category'] ?? ''} · ${m['address'] ?? ''}',
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    trailing: const Icon(Icons.verified_rounded, color: Color(0xFF2563EB), size: 20),
                                    onTap: bizId.isNotEmpty ? () => _openShop(bizId) : null,
                                  ),
                                  if (bizId.isNotEmpty)
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.end,
                                      children: [
                                        if (shop?.distanceKm != null)
                                          Text(
                                            '${shop!.distanceKm!.toStringAsFixed(1)} km away',
                                            style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                                          ),
                                        const Spacer(),
                                        TextButton.icon(
                                          onPressed: () => _openShop(bizId),
                                          icon: const Icon(Icons.storefront_rounded, size: 16),
                                          label: const Text('View Shop'),
                                        ),
                                        const SizedBox(width: 4),
                                        FilledButton.icon(
                                          style: FilledButton.styleFrom(
                                            backgroundColor: const Color(0xFF14B8A6),
                                            visualDensity: VisualDensity.compact,
                                          ),
                                          onPressed: () => _openShop(bizId, route: true),
                                          icon: const Icon(Icons.directions_rounded, size: 16),
                                          label: const Text('Route'),
                                        ),
                                      ],
                                    ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}
