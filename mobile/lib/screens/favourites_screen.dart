import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_state.dart';
import '../widgets/place_card.dart';
import 'main_shell.dart';
import 'place_details_screen.dart';

class FavouritesScreen extends StatefulWidget {
  const FavouritesScreen({super.key});

  @override
  State<FavouritesScreen> createState() => _FavouritesScreenState();
}

class _FavouritesScreenState extends State<FavouritesScreen> {
  int _tab = 0; // 0: Saved, 1: Recently Viewed

  @override
  Widget build(BuildContext context) {
    final st = context.watch<AppState>();
    final list = _tab == 0 ? st.favourites : st.recentlyViewed;

    return Scaffold(
      appBar: AppBar(title: const Text('Saved & History', style: TextStyle(fontWeight: FontWeight.w800))),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: SegmentedButton<int>(
              segments: [
                ButtonSegment(value: 0, label: Text('Saved (${st.favourites.length})'), icon: const Icon(Icons.favorite_rounded, size: 16)),
                ButtonSegment(value: 1, label: Text('Recent (${st.recentlyViewed.length})'), icon: const Icon(Icons.history_rounded, size: 16)),
              ],
              selected: {_tab},
              onSelectionChanged: (s) => setState(() => _tab = s.first),
            ),
          ),
          Expanded(
            child: list.isEmpty
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(_tab == 0 ? Icons.favorite_border_rounded : Icons.history_rounded, size: 52, color: Colors.grey),
                          const SizedBox(height: 12),
                          Text(_tab == 0 ? 'No saved places yet' : 'No recently viewed places yet',
                              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                          const SizedBox(height: 4),
                          Text(
                            _tab == 0 ? 'Tap the heart icon on any place to save it here.' : 'Places you open will appear here.',
                            textAlign: TextAlign.center,
                            style: const TextStyle(color: Color(0xFF8B8B87)),
                          ),
                        ],
                      ),
                    ),
                  )
                : ListView.builder(
                    padding: const EdgeInsets.all(16),
                    itemCount: list.length,
                    itemBuilder: (_, i) {
                      final p = list[i];
                      return PlaceCard(
                        place: p,
                        onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: p))),
                        onRoute: () {
                          st.setPendingRouteTarget(p);
                          Navigator.of(context).pushReplacement(
                            MaterialPageRoute(builder: (_) => const MainShell(initialIndex: 1)),
                          );
                        },
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
