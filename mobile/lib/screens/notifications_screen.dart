import 'package:flutter/material.dart';

class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Notifications')),
      body: const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.notifications_none_rounded, size: 52, color: Colors.grey),
              SizedBox(height: 12),
              Text('You are all caught up', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              SizedBox(height: 4),
              Text('Announcements and nearby alerts from Firebase Cloud Messaging will appear here.',
                  textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF64748B))),
            ],
          ),
        ),
      ),
    );
  }
}
