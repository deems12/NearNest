import 'package:flutter/material.dart';

class SubCategory {
  final String id;
  final String name;
  final String osmKey;
  final String osmValue;

  const SubCategory({
    required this.id,
    required this.name,
    required this.osmKey,
    required this.osmValue,
  });
}

class CategoryModel {
  final String id;
  final String name;
  final IconData icon;
  final Color color;
  final Color bgColor;
  final List<SubCategory> subcategories;

  const CategoryModel({
    required this.id,
    required this.name,
    required this.icon,
    required this.color,
    required this.bgColor,
    required this.subcategories,
  });
}

const List<CategoryModel> kCategories = [
  CategoryModel(
    id: 'healthcare',
    name: 'Healthcare',
    icon: Icons.local_hospital_rounded,
    color: Color(0xFFEF4444),
    bgColor: Color(0xFFFEE2E2),
    subcategories: [
      SubCategory(id: 'hospitals', name: 'Hospitals', osmKey: 'amenity', osmValue: 'hospital'),
      SubCategory(id: 'clinics', name: 'Clinics', osmKey: 'amenity', osmValue: 'clinic'),
      SubCategory(id: 'pharmacies', name: 'Pharmacies', osmKey: 'amenity', osmValue: 'pharmacy'),
      SubCategory(id: 'diagnostics', name: 'Diagnostics', osmKey: 'healthcare', osmValue: 'laboratory'),
    ],
  ),
  CategoryModel(
    id: 'food',
    name: 'Food',
    icon: Icons.restaurant_rounded,
    color: Color(0xFFF97316),
    bgColor: Color(0xFFFFEDD5),
    subcategories: [
      SubCategory(id: 'restaurants', name: 'Restaurants', osmKey: 'amenity', osmValue: 'restaurant'),
      SubCategory(id: 'hotels', name: 'Hotels', osmKey: 'tourism', osmValue: 'hotel'),
      SubCategory(id: 'cafes', name: 'Cafes', osmKey: 'amenity', osmValue: 'cafe'),
      SubCategory(id: 'bakeries', name: 'Bakeries', osmKey: 'shop', osmValue: 'bakery'),
    ],
  ),
  CategoryModel(
    id: 'shopping',
    name: 'Shopping',
    icon: Icons.shopping_bag_rounded,
    color: Color(0xFF8B5CF6),
    bgColor: Color(0xFFEDE9FE),
    subcategories: [
      SubCategory(id: 'grocery', name: 'Grocery', osmKey: 'shop', osmValue: 'convenience'),
      SubCategory(id: 'supermarkets', name: 'Supermarkets', osmKey: 'shop', osmValue: 'supermarket'),
      SubCategory(id: 'malls', name: 'Malls', osmKey: 'shop', osmValue: 'mall'),
      SubCategory(id: 'electronics', name: 'Electronics', osmKey: 'shop', osmValue: 'electronics'),
    ],
  ),
  CategoryModel(
    id: 'banking',
    name: 'Banking',
    icon: Icons.account_balance_rounded,
    color: Color(0xFF2563EB),
    bgColor: Color(0xFFDBEAFE),
    subcategories: [
      SubCategory(id: 'atms', name: 'ATMs', osmKey: 'amenity', osmValue: 'atm'),
      SubCategory(id: 'banks', name: 'Banks', osmKey: 'amenity', osmValue: 'bank'),
    ],
  ),
  CategoryModel(
    id: 'transportation',
    name: 'Transit',
    icon: Icons.local_gas_station_rounded,
    color: Color(0xFF14B8A6),
    bgColor: Color(0xFFCCFBF1),
    subcategories: [
      SubCategory(id: 'petrol_pumps', name: 'Petrol Pumps', osmKey: 'amenity', osmValue: 'fuel'),
      SubCategory(id: 'ev_charging', name: 'EV Charging', osmKey: 'amenity', osmValue: 'charging_station'),
      SubCategory(id: 'bus_stops', name: 'Bus Stops', osmKey: 'highway', osmValue: 'bus_stop'),
      SubCategory(id: 'railway_stations', name: 'Railways', osmKey: 'railway', osmValue: 'station'),
      SubCategory(id: 'parking', name: 'Parking', osmKey: 'amenity', osmValue: 'parking'),
    ],
  ),
  CategoryModel(
    id: 'education',
    name: 'Education',
    icon: Icons.school_rounded,
    color: Color(0xFF0EA5E9),
    bgColor: Color(0xFFE0F2FE),
    subcategories: [
      SubCategory(id: 'schools', name: 'Schools', osmKey: 'amenity', osmValue: 'school'),
      SubCategory(id: 'colleges', name: 'Colleges', osmKey: 'amenity', osmValue: 'college'),
      SubCategory(id: 'universities', name: 'Universities', osmKey: 'amenity', osmValue: 'university'),
      SubCategory(id: 'libraries', name: 'Libraries', osmKey: 'amenity', osmValue: 'library'),
    ],
  ),
  CategoryModel(
    id: 'government',
    name: 'Government',
    icon: Icons.account_balance_wallet_rounded,
    color: Color(0xFF1E40AF),
    bgColor: Color(0xFFDBEAFE),
    subcategories: [
      SubCategory(id: 'police', name: 'Police', osmKey: 'amenity', osmValue: 'police'),
      SubCategory(id: 'gov_offices', name: 'Gov Offices', osmKey: 'office', osmValue: 'government'),
      SubCategory(id: 'post_offices', name: 'Post Offices', osmKey: 'amenity', osmValue: 'post_office'),
    ],
  ),
  CategoryModel(
    id: 'local_services',
    name: 'Services',
    icon: Icons.build_rounded,
    color: Color(0xFFD97706),
    bgColor: Color(0xFFFEF3C7),
    subcategories: [
      SubCategory(id: 'electricians', name: 'Electricians', osmKey: 'craft', osmValue: 'electrician'),
      SubCategory(id: 'plumbers', name: 'Plumbers', osmKey: 'craft', osmValue: 'plumber'),
      SubCategory(id: 'mechanics', name: 'Mechanics', osmKey: 'shop', osmValue: 'car_repair'),
      SubCategory(id: 'mobile_repair', name: 'Mobile Repair', osmKey: 'shop', osmValue: 'mobile_phone'),
      SubCategory(id: 'computer_repair', name: 'Computer Repair', osmKey: 'shop', osmValue: 'computer'),
    ],
  ),
];

CategoryModel getCategoryMeta(String id) {
  return kCategories.firstWhere((c) => c.id == id, orElse: () => kCategories.first);
}

class PlaceModel {
  final String id;
  final String name;
  final String category;
  final String categoryLabel;
  final String? subcategory;
  final String? subcategoryLabel;
  final double lat;
  final double lon;
  final double? distanceKm;
  final String? address;
  final String? phone;
  final String? website;
  final String? openingHours;
  final bool verified;
  final double? rating;
  final int reviewCount;
  final String source;

  PlaceModel({
    required this.id,
    required this.name,
    required this.category,
    required this.categoryLabel,
    this.subcategory,
    this.subcategoryLabel,
    required this.lat,
    required this.lon,
    this.distanceKm,
    this.address,
    this.phone,
    this.website,
    this.openingHours,
    this.verified = false,
    this.rating,
    this.reviewCount = 0,
    this.source = 'openstreetmap',
  });

  factory PlaceModel.fromJson(Map<String, dynamic> j) => PlaceModel(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? 'Unknown Place',
        category: j['category']?.toString() ?? 'local_services',
        categoryLabel: j['categoryLabel']?.toString() ?? 'Place',
        subcategory: j['subcategory']?.toString(),
        subcategoryLabel: j['subcategoryLabel']?.toString(),
        lat: (j['lat'] as num).toDouble(),
        lon: (j['lon'] as num).toDouble(),
        distanceKm: (j['distanceKm'] as num?)?.toDouble(),
        address: j['address']?.toString(),
        phone: j['phone']?.toString(),
        website: j['website']?.toString(),
        openingHours: j['openingHours']?.toString(),
        verified: j['verified'] == true,
        rating: (j['rating'] as num?)?.toDouble(),
        reviewCount: (j['reviewCount'] as num?)?.toInt() ?? 0,
        source: j['source']?.toString() ?? 'openstreetmap',
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'category': category,
        'categoryLabel': categoryLabel,
        'subcategory': subcategory,
        'subcategoryLabel': subcategoryLabel,
        'lat': lat,
        'lon': lon,
        'distanceKm': distanceKm,
        'address': address,
        'phone': phone,
        'website': website,
        'openingHours': openingHours,
        'verified': verified,
        'rating': rating,
        'reviewCount': reviewCount,
        'source': source,
      };
}

class RouteStep {
  final String instruction;
  final String type;
  final String modifier;
  final double lat;
  final double lon;
  final double distanceMeters;
  final String streetName;

  RouteStep({
    required this.instruction,
    required this.type,
    required this.modifier,
    required this.lat,
    required this.lon,
    required this.distanceMeters,
    required this.streetName,
  });

  factory RouteStep.fromJson(Map<String, dynamic> j) => RouteStep(
        instruction: j['instruction']?.toString() ?? 'Continue',
        type: j['type']?.toString() ?? 'continue',
        modifier: j['modifier']?.toString() ?? '',
        lat: (j['lat'] as num?)?.toDouble() ?? 0,
        lon: (j['lon'] as num?)?.toDouble() ?? 0,
        distanceMeters: (j['distanceMeters'] as num?)?.toDouble() ?? 0,
        streetName: j['streetName']?.toString() ?? '',
      );
}

class RouteResult {
  final String profile;
  final double distanceKm;
  final double durationMinutes;
  final List<List<double>> geometry;
  final List<RouteStep> steps;
  final String attribution;

  RouteResult({
    required this.profile,
    required this.distanceKm,
    required this.durationMinutes,
    required this.geometry,
    this.steps = const [],
    required this.attribution,
  });

  factory RouteResult.fromJson(Map<String, dynamic> j) => RouteResult(
        profile: j['profile']?.toString() ?? 'driving',
        distanceKm: (j['distanceKm'] as num).toDouble(),
        durationMinutes: (j['durationMinutes'] as num).toDouble(),
        geometry: ((j['geometry'] as List?) ?? [])
            .map((pt) => [(pt[0] as num).toDouble(), (pt[1] as num).toDouble()])
            .toList(),
        steps: ((j['steps'] as List?) ?? [])
            .map((s) => RouteStep.fromJson(s as Map<String, dynamic>))
            .toList(),
        attribution: j['attribution']?.toString() ?? 'Route via OSRM · © OSM',
      );
}
