import 'package:flutter/material.dart';

class BrandLogo extends StatelessWidget {
  final bool light;
  final double size;

  const BrandLogo({super.key, this.light = false, this.size = 40});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(size * 0.28),
            gradient: const LinearGradient(
              colors: [Color(0xFF2563EB), Color(0xFF14B8A6)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
          ),
          child: Icon(Icons.location_on_rounded, color: Colors.white, size: size * 0.58),
        ),
        const SizedBox(width: 10),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            RichText(
              text: TextSpan(
                style: TextStyle(
                  fontSize: size * 0.52,
                  fontWeight: FontWeight.w800,
                  color: light ? Colors.white : const Color(0xFF172554),
                ),
                children: const [
                  TextSpan(text: 'Near'),
                  TextSpan(text: 'Nest', style: TextStyle(color: Color(0xFF14B8A6))),
                ],
              ),
            ),
            Text(
              'Discover Everything Around You.',
              style: TextStyle(
                fontSize: 10,
                color: light ? Colors.white70 : const Color(0xFF64748B),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
