import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../firebase/firebase_bootstrap.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import 'admin_dashboard_screen.dart';
import 'auth_screen.dart';
import 'marketplace_screen.dart';
import 'my_shop_products_screen.dart';
import 'register_shop_screen.dart';

class ProfileSettingsScreen extends StatelessWidget {
  const ProfileSettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final st = context.watch<AppState>();
    User? user;
    if (FirebaseBootstrap.initialized) {
      user = FirebaseAuth.instance.currentUser;
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Profile & Settings', style: TextStyle(fontWeight: FontWeight.w800))),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              leading: CircleAvatar(
                radius: 24,
                backgroundColor: const Color(0xFF2563EB),
                child: Text(
                  (user?.displayName ?? user?.email ?? 'N').substring(0, 1).toUpperCase(),
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 18),
                ),
              ),
              title: Text(
                user?.displayName?.isNotEmpty == true
                    ? user!.displayName!
                    : (st.isGuest ? 'Guest Explorer' : 'NearNest User'),
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
              subtitle: Text(user?.email ?? 'Sign in to sync across devices'),
            ),
          ),
          const SizedBox(height: 16),
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.storefront_rounded, color: Color(0xFF2563EB)),
                  title: const Text('Verified Marketplace', style: TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: const Text('Browse approved shops, products & services'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const MarketplaceScreen())),
                ),
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.add_business_rounded, color: Color(0xFF14B8A6)),
                  title: const Text('Register Your Shop', style: TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: const Text('List your business for admin verification'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterShopScreen())),
                ),
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.inventory_2_rounded, color: Color(0xFF4F46E5)),
                  title: const Text('My Shop & Products', style: TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: const Text('Add, edit & maintain your shop products'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const MyShopProductsScreen())),
                ),
                FutureBuilder<bool>(
                  future: AdminDashboardScreen.checkIsAdmin(),
                  builder: (context, snap) {
                    if (snap.data != true) return const SizedBox.shrink();
                    return Column(
                      children: [
                        const Divider(height: 1),
                        ListTile(
                          leading: const Icon(Icons.admin_panel_settings_rounded, color: Color(0xFFDC2626)),
                          title: const Text('Admin Dashboard', style: TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: const Text('Approve shops, products, services & reports'),
                          trailing: const Icon(Icons.chevron_right_rounded),
                          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AdminDashboardScreen())),
                        ),
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Card(
            child: Column(
              children: [
                SwitchListTile(
                  title: const Text('Dark Mode', style: TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: const Text('Switch light/dark appearance'),
                  value: st.darkMode,
                  onChanged: (_) => st.toggleTheme(),
                ),
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.radar_rounded, color: Color(0xFF2563EB)),
                  title: const Text('Default Search Radius', style: TextStyle(fontWeight: FontWeight.w600)),
                  trailing: DropdownButton<double>(
                    value: st.radiusKm,
                    underline: const SizedBox(),
                    items: const [1.0, 2.0, 5.0, 10.0, 20.0, 50.0]
                        .map((r) => DropdownMenuItem(value: r, child: Text(r >= 50 ? 'All' : '${r.toInt()} km')))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) st.setRadius(v);
                    },
                  ),
                ),
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.cleaning_services_rounded, color: Color(0xFF8B8B87)),
                  title: const Text('Clear Map Cache', style: TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: const Text('Force fresh OpenStreetMap data on next load'),
                  onTap: () {
                    NearNestApiService.clearCache();
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Map cache cleared!')),
                    );
                  },
                ),
                const Divider(height: 1),
                const ListTile(
                  leading: Icon(Icons.info_outline_rounded, color: Color(0xFF14B8A6)),
                  title: Text('Map Data Attribution', style: TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: Text('© OpenStreetMap contributors · Nominatim · Overpass · OSRM'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: user != null ? const Color(0xFF141416) : const Color(0xFF2563EB),
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
            onPressed: () async {
              if (FirebaseBootstrap.initialized && user != null) {
                await FirebaseAuth.instance.signOut();
              }
              if (!context.mounted) return;
              Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const AuthScreen()));
            },
            icon: Icon(user != null ? Icons.logout_rounded : Icons.login_rounded),
            label: Text(user != null ? 'Sign Out' : 'Sign In / Create Account'),
          ),
        ],
      ),
    );
  }
}
