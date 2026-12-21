import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import 'main_shell.dart';

class PlaceDetailsScreen extends StatefulWidget {
  final PlaceModel place;
  const PlaceDetailsScreen({super.key, required this.place});

  @override
  State<PlaceDetailsScreen> createState() => _PlaceDetailsScreenState();
}

class _PlaceDetailsScreenState extends State<PlaceDetailsScreen> {
  RouteResult? _route;
  bool _routing = false;
  List<Map<String, dynamic>> _reviews = [];
  bool _loadingReviews = true;
  int _myRating = 5;
  final _reviewCtrl = TextEditingController();
  bool _submittingReview = false;

  @override
  void initState() {
    super.initState();
    _loadReviews();
  }

  Future<void> _loadReviews() async {
    final rows = await NearNestApiService.fetchReviews(widget.place.id);
    if (mounted) {
      setState(() {
        _reviews = rows;
        _loadingReviews = false;
      });
    }
  }

  Future<void> _calcRoute() async {
    final st = context.read<AppState>();
    setState(() => _routing = true);
    final res = await NearNestApiService.getDirections(
      startLat: st.lat,
      startLon: st.lon,
      endLat: widget.place.lat,
      endLon: widget.place.lon,
    );
    if (!mounted) return;
    setState(() {
      _route = res;
      _routing = false;
    });
  }

  void _openLiveNavigation() {
    final st = context.read<AppState>();
    st.setPendingRouteTarget(widget.place);
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const MainShell(initialIndex: 1)),
      (route) => false,
    );
  }

  Future<void> _sharePlace() async {
    final p = widget.place;
    final text = '${p.name} (${p.categoryLabel}) — ${p.address ?? '${p.lat.toStringAsFixed(5)}, ${p.lon.toStringAsFixed(5)}'} '
        'https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=17/${p.lat}/${p.lon}';
    await Clipboard.setData(ClipboardData(text: text));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Place link & coordinates copied to clipboard!')),
    );
  }

  Future<void> _postReview() async {
    final comment = _reviewCtrl.text.trim();
    if (comment.length < 2) return;
    setState(() => _submittingReview = true);
    try {
      final created = await NearNestApiService.submitReview(
        placeId: widget.place.id,
        placeName: widget.place.name,
        category: widget.place.category,
        rating: _myRating,
        comment: comment,
      );
      _reviewCtrl.clear();
      setState(() => _reviews.insert(0, created));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Review posted!')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
    } finally {
      if (mounted) setState(() => _submittingReview = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.place;
    final meta = getCategoryMeta(p.category);
    final st = context.watch<AppState>();
    final fav = st.isFavourite(p.id);

    return Scaffold(
      appBar: AppBar(
        title: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            icon: const Icon(Icons.share_outlined),
            tooltip: 'Share',
            onPressed: _sharePlace,
          ),
          IconButton(
            icon: Icon(fav ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                color: fav ? const Color(0xFFE11D48) : null),
            tooltip: fav ? 'Remove favourite' : 'Save favourite',
            onPressed: () => st.toggleFavourite(p),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SizedBox(
            height: 220,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(20),
              child: FlutterMap(
                options: MapOptions(initialCenter: LatLng(p.lat, p.lon), initialZoom: 15),
                children: [
                  TileLayer(urlTemplate: NearNestApiService.osmTileUrl, userAgentPackageName: 'app.nearnest.mobile'),
                  if (_route != null)
                    PolylineLayer(
                      polylines: [
                        Polyline(
                          points: _route!.geometry.map((pt) => LatLng(pt[0], pt[1])).toList(),
                          color: const Color(0xFF2563EB),
                          strokeWidth: 4.5,
                        ),
                      ],
                    ),
                  MarkerLayer(
                    markers: [
                      Marker(
                        point: LatLng(p.lat, p.lon),
                        width: 40,
                        height: 40,
                        child: Icon(Icons.location_on_rounded, color: meta.color, size: 38),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(p.name, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 4),
                    Text(
                      '${p.subcategoryLabel ?? p.categoryLabel} · ${p.verified ? "Registered NearNest Shop" : "OpenStreetMap Data"}'
                      '${p.distanceKm != null ? " · ${p.distanceKm!.toStringAsFixed(2)} km" : ""}',
                      style: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
                    ),
                  ],
                ),
              ),
              if (p.verified) const Icon(Icons.verified_rounded, color: Color(0xFF14B8A6), size: 28),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: const Color(0xFF2563EB),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  onPressed: _routing ? null : _calcRoute,
                  icon: const Icon(Icons.directions_rounded),
                  label: Text(
                    _routing
                        ? 'Calculating...'
                        : _route != null
                            ? '${_route!.distanceKm} km · ${_route!.durationMinutes} min'
                            : 'Preview Route',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFF14B8A6),
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                onPressed: _openLiveNavigation,
                icon: const Icon(Icons.play_arrow_rounded),
                label: const Text('Start', style: TextStyle(fontWeight: FontWeight.w800)),
              ),
            ],
          ),
          const SizedBox(height: 16),
          _infoTile(Icons.location_on_outlined, 'Address', p.address),
          _infoTile(Icons.gps_fixed_rounded, 'GPS Coordinates', '${p.lat.toStringAsFixed(5)}, ${p.lon.toStringAsFixed(5)}'),
          _infoTile(
            Icons.phone_outlined,
            'Phone',
            p.phone,
            onTap: (p.phone != null && p.phone!.isNotEmpty) ? () => launchUrl(Uri.parse('tel:${p.phone}')) : null,
          ),
          _infoTile(Icons.access_time_rounded, 'Opening Hours', p.openingHours),
          _infoTile(
            Icons.language_rounded,
            'Website',
            p.website,
            onTap: (p.website != null && p.website!.isNotEmpty)
                ? () => launchUrl(Uri.parse(p.website!.startsWith('http') ? p.website! : 'https://${p.website}'),
                    mode: LaunchMode.externalApplication)
                : null,
          ),
          const Divider(height: 28),
          Text('Community Reviews (${_reviews.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Text('Rating:', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                      const SizedBox(width: 8),
                      ...List.generate(5, (i) {
                        final star = i + 1;
                        return InkWell(
                          onTap: () => setState(() => _myRating = star),
                          child: Icon(
                            Icons.star_rounded,
                            color: star <= _myRating ? Colors.amber : Colors.grey.shade400,
                            size: 24,
                          ),
                        );
                      }),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _reviewCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(
                      hintText: 'Share your honest review...',
                      border: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(12))),
                      contentPadding: EdgeInsets.all(10),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Align(
                    alignment: Alignment.centerRight,
                    child: FilledButton(
                      onPressed: _submittingReview ? null : _postReview,
                      child: Text(_submittingReview ? 'Posting...' : 'Post Review'),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          if (_loadingReviews)
            const Padding(padding: EdgeInsets.all(12), child: Center(child: CircularProgressIndicator()))
          else if (_reviews.isEmpty)
            const Text('No reviews yet. Be the first to review!', style: TextStyle(fontSize: 12, color: Color(0xFF8B8B87)))
          else
            ..._reviews.map((r) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    title: Row(
                      children: [
                        Text(r['userName']?.toString() ?? 'User', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                        const Spacer(),
                        Text('${r['rating'] ?? 5} ★', style: const TextStyle(color: Colors.amber, fontWeight: FontWeight.w800, fontSize: 12)),
                      ],
                    ),
                    subtitle: Text(r['comment']?.toString() ?? '', style: const TextStyle(fontSize: 12.5)),
                  ),
                )),
        ],
      ),
    );
  }

  Widget _infoTile(IconData icon, String label, String? value, {VoidCallback? onTap}) {
    final hasValue = value != null && value.isNotEmpty;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: Icon(icon, color: const Color(0xFF2563EB)),
      title: Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFF8B8B87), fontWeight: FontWeight.w600)),
      subtitle: Text(
        hasValue ? value : 'Not available',
        style: TextStyle(
          fontSize: 14,
          color: onTap != null ? const Color(0xFF2563EB) : (hasValue ? null : const Color(0xFF8B8B87)),
          fontStyle: hasValue ? FontStyle.normal : FontStyle.italic,
        ),
      ),
      trailing: onTap != null ? const Icon(Icons.open_in_new_rounded, size: 16, color: Color(0xFF2563EB)) : null,
      onTap: onTap,
    );
  }
}
