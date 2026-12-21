import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nearnest_mobile/models/models.dart';
import 'package:nearnest_mobile/widgets/brand_logo.dart';

void main() {
  test('NearNest defines all 8 canonical resource categories', () {
    expect(kCategories.length, 8);
    expect(kCategories.map((c) => c.id), containsAll([
      'healthcare',
      'food',
      'shopping',
      'banking',
      'transportation',
      'education',
      'government',
      'local_services',
    ]));
  });

  testWidgets('BrandLogo renders tagline', (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: BrandLogo())),
    );
    expect(find.text('Discover Everything Around You.'), findsOneWidget);
  });
}
