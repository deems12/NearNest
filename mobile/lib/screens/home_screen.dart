import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import '../widgets/place_card.dart';
import 'admin_dashboard_screen.dart';
import 'marketplace_screen.dart';
import 'my_shop_products_screen.dart';
import 'notifications_screen.dart';
import 'place_details_screen.dart';
import 'register_shop_screen.dart';
import 'search_screen.dart';

class HomeScreen extends StatefulWidget {
  final VoidCallback onOpenMap;
  final VoidCallback onOpenAI;
  const HomeScreen({super.key, required this.onOpenMap, required this.onOpenAI});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<PlaceModel> _nearby = [];
  bool _loading = true;
  double? _lastLoadedLat;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load({bool forceRefresh = false}) async {
    final st = context.read<AppState>();
    if (!st.locationResolved) {
      await st.detectGps(startLive: true);
    }
    if (!mounted || !st.locationResolved) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    setState(() => _loading = true);
    final places = await NearNestApiService.fetchNearby(
      lat: st.lat,
      lon: st.lon,
      radiusKm: st.radiusKm,
      category: 'all',
      limit: 15,
      forceRefresh: forceRefresh,
    );
    if (!mounted) return;
    _lastLoadedLat = st.lat;
    setState(() {
      _nearby = places;
      _loading = false;
    });
  }

  void _openCategory(String categoryId) {
    context.read<AppState>().setSelectedCategory(categoryId);
    widget.onOpenMap();
  }

  void _openRouteTo(PlaceModel p) {
    context.read<AppState>().setPendingRouteTarget(p);
    widget.onOpenMap();
  }

  @override
  Widget build(BuildContext context) {
    final st = context.watch<AppState>();
    final isDark = Theme.of(context).brightness == Brightness.dark;

    // Auto-refresh once location resolves if we haven't loaded for these coordinates yet
    if (st.locationResolved &&
        _lastLoadedLat == null &&
        !_loading) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    }

    final emergency = _nearby.where((p) => p.category == 'healthcare' || p.category == 'government').take(4).toList();

    return Scaffold(
      appBar: AppBar(
        title: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () async {
            await Navigator.push(context, MaterialPageRoute(builder: (_) => const SearchScreen()));
            if (mounted && st.lat != _lastLoadedLat) _load(forceRefresh: true);
          },
          child: Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: const Color(0xFF2563EB).withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.location_on_rounded, color: Color(0xFF2563EB), size: 19),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(
                          st.isLiveTracking ? 'LIVE GPS' : 'CURRENT LOCATION',
                          style: TextStyle(
                            fontSize: 9.5,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.6,
                            color: st.isLiveTracking ? const Color(0xFF0D9488) : const Color(0xFF8B8B87),
                          ),
                        ),
                        const SizedBox(width: 4),
                        const Icon(Icons.keyboard_arrow_down_rounded, size: 14, color: Color(0xFF8B8B87)),
                      ],
                    ),
                    Text(
                      st.locationLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        actions: [
          IconButton(
            icon: st.detectingLocation
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.my_location_rounded),
            tooltip: 'Detect GPS',
            onPressed: () async {
              await st.detectGps(startLive: true);
              _load(forceRefresh: true);
            },
          ),
          IconButton(
            icon: const Icon(Icons.notifications_outlined),
            tooltip: 'Notifications',
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen())),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () => _load(forceRefresh: true),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
          children: [
            // Clean Search Bar
            InkWell(
              onTap: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => const SearchScreen()));
                if (mounted && st.lat != _lastLoadedLat) _load(forceRefresh: true);
              },
              borderRadius: BorderRadius.circular(16),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
                decoration: BoxDecoration(
                  color: isDark ? const Color(0xFF141417) : Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: isDark ? Colors.white.withValues(alpha: 0.08) : Colors.black.withValues(alpha: 0.07)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.search_rounded, color: Color(0xFF8B8B87), size: 20),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Search city, area, or nearby places...',
                        style: TextStyle(color: isDark ? const Color(0xFF9095A2) : const Color(0xFF8B8B87), fontSize: 13.5),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: const Color(0xFF2563EB).withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        st.radiusKm >= 50 ? 'All' : '${st.radiusKm.toInt()} km',
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF2563EB)),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),

            // Quick Action Pills (AI, Marketplace, Register Shop)
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _QuickPill(
                    icon: Icons.auto_awesome_rounded,
                    label: 'NearNest AI',
                    color: const Color(0xFF2563EB),
                    onTap: widget.onOpenAI,
                  ),
                  const SizedBox(width: 8),
                  _QuickPill(
                    icon: Icons.storefront_rounded,
                    label: 'Marketplace',
                    color: const Color(0xFF0D9488),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const MarketplaceScreen())),
                  ),
                  const SizedBox(width: 8),
                  _QuickPill(
                    icon: Icons.add_business_rounded,
                    label: 'Register Shop',
                    color: const Color(0xFF4F46E5),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterShopScreen())),
                  ),
                  const SizedBox(width: 8),
                  _QuickPill(
                    icon: Icons.inventory_2_rounded,
                    label: 'My Products',
                    color: const Color(0xFF7C3AED),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const MyShopProductsScreen())),
                  ),
                  FutureBuilder<bool>(
                    future: AdminDashboardScreen.checkIsAdmin(),
                    builder: (context, snap) {
                      if (snap.data != true) return const SizedBox.shrink();
                      return Padding(
                        padding: const EdgeInsets.only(left: 8),
                        child: _QuickPill(
                          icon: Icons.admin_panel_settings_rounded,
                          label: 'Admin',
                          color: const Color(0xFFDC2626),
                          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AdminDashboardScreen())),
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),

            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Popular Categories', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                TextButton(
                  onPressed: () => _openCategory('all'),
                  child: const Text('Explore Map', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ],
            ),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 4,
                mainAxisSpacing: 10,
                crossAxisSpacing: 10,
                childAspectRatio: 0.92,
              ),
              itemCount: kCategories.length,
              itemBuilder: (_, i) {
                final c = kCategories[i];
                return InkWell(
                  onTap: () => _openCategory(c.id),
                  borderRadius: BorderRadius.circular(16),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Container(
                        width: 50,
                        height: 50,
                        decoration: BoxDecoration(color: c.bgColor, borderRadius: BorderRadius.circular(15)),
                        child: Icon(c.icon, color: c.color, size: 23),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        c.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                );
              },
            ),
            const SizedBox(height: 18),

            if (emergency.isNotEmpty) ...[
              const Row(
                children: [
                  Icon(Icons.emergency_rounded, color: Color(0xFFEF4444), size: 18),
                  SizedBox(width: 6),
                  Text('Emergency Facilities', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                ],
              ),
              const SizedBox(height: 10),
              ...emergency.map((p) => PlaceCard(
                    place: p,
                    onTap: () {
                      st.recordView(p);
                      Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: p)));
                    },
                    onRoute: () => _openRouteTo(p),
                  )),
              const SizedBox(height: 12),
            ],

            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Nearby Places', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                if (!_loading)
                  IconButton(
                    icon: const Icon(Icons.refresh_rounded, size: 19),
                    tooltip: 'Refresh',
                    onPressed: () => _load(forceRefresh: true),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 28),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_nearby.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    children: [
                      const Text('No places found nearby yet.', style: TextStyle(fontWeight: FontWeight.w700)),
                      const SizedBox(height: 6),
                      const Text('Tap GPS or pull down to refresh.', style: TextStyle(fontSize: 12, color: Color(0xFF8B8B87))),
                      const SizedBox(height: 10),
                      FilledButton.tonal(
                        onPressed: () => _load(forceRefresh: true),
                        child: const Text('Retry'),
                      ),
                    ],
                  ),
                ),
              )
            else
              ..._nearby.map((p) => PlaceCard(
                    place: p,
                    onTap: () {
                      st.recordView(p);
                      Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: p)));
                    },
                    onRoute: () => _openRouteTo(p),
                  )),
          ],
        ),
      ),
    );
  }
}

class _QuickPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _QuickPill({required this.icon, required this.label, required this.color, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF141417) : Colors.white,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: isDark ? Colors.white.withValues(alpha: 0.08) : Colors.black.withValues(alpha: 0.08)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 16, color: color),
            const SizedBox(width: 6),
            Text(label, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
          ],
        ),
      ),
    );
  }
}
