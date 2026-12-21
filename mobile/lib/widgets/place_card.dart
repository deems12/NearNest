import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/models.dart';
import '../providers/app_state.dart';

class PlaceCard extends StatelessWidget {
  final PlaceModel place;
  final VoidCallback onTap;
  final VoidCallback? onRoute;

  const PlaceCard({super.key, required this.place, required this.onTap, this.onRoute});

  @override
  Widget build(BuildContext context) {
    final meta = getCategoryMeta(place.category);
    final state = context.watch<AppState>();
    final fav = state.isFavourite(place.id);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: meta.bgColor,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(meta.icon, color: meta.color, size: 22),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            place.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5),
                          ),
                        ),
                        if (place.verified)
                          const Padding(
                            padding: EdgeInsets.only(left: 4),
                            child: Icon(Icons.verified_rounded, color: Color(0xFF14B8A6), size: 16),
                          ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            place.subcategoryLabel ?? place.categoryLabel,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12,
                              color: isDark ? const Color(0xFF9095A2) : const Color(0xFF5C5C58),
                            ),
                          ),
                        ),
                        if (place.distanceKm != null) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                            decoration: BoxDecoration(
                              color: const Color(0xFF2563EB).withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              place.distanceKm! < 1
                                  ? '${(place.distanceKm! * 1000).round()} m'
                                  : '${place.distanceKm!.toStringAsFixed(2)} km',
                              style: const TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w700,
                                color: Color(0xFF2563EB),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      (place.address != null && place.address!.isNotEmpty)
                          ? place.address!
                          : (place.openingHours != null && place.openingHours!.isNotEmpty)
                              ? 'Hours: ${place.openingHours}'
                              : (place.verified ? 'Registered NearNest Shop' : 'OpenStreetMap Listing'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 11,
                        color: isDark ? const Color(0xFF5A6070) : const Color(0xFF8B8B87),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 4),
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    icon: Icon(
                      fav ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                      color: fav ? const Color(0xFFE11D48) : const Color(0xFF8B8B87),
                      size: 20,
                    ),
                    onPressed: () => state.toggleFavourite(place),
                    visualDensity: VisualDensity.compact,
                    tooltip: fav ? 'Remove favourite' : 'Save favourite',
                  ),
                  if (onRoute != null)
                    IconButton(
                      icon: const Icon(Icons.directions_rounded, color: Color(0xFF14B8A6), size: 21),
                      onPressed: onRoute,
                      visualDensity: VisualDensity.compact,
                      tooltip: 'Show route',
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
