import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../firebase/firebase_bootstrap.dart';

class AdminDashboardScreen extends StatefulWidget {
  const AdminDashboardScreen({super.key});

  /// Checks whether the current Firebase user is an active admin.
  static Future<bool> checkIsAdmin() async {
    if (!FirebaseBootstrap.initialized) return false;
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return false;
    try {
      final token = await user.getIdTokenResult();
      if (token.claims?['admin'] == true) return true;
    } catch (_) {}
    try {
      final doc = await FirebaseFirestore.instance
          .collection('adminUsers')
          .doc(user.uid)
          .get()
          .timeout(const Duration(seconds: 4));
      return doc.exists && (doc.data()?['active'] != false);
    } catch (_) {
      return false;
    }
  }

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  int _tab = 0; // 0: Shops, 1: Products, 2: Services, 3: Reports
  String _statusFilter = 'pending';
  bool _loading = true;
  bool _isAdmin = false;

  List<Map<String, dynamic>> _shops = [];
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _services = [];
  List<Map<String, dynamic>> _reports = [];

  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _shopSub;
  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _prodSub;
  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _svcSub;
  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _repSub;

  @override
  void initState() {
    super.initState();
    _initAdmin();
  }

  @override
  void dispose() {
    _shopSub?.cancel();
    _prodSub?.cancel();
    _svcSub?.cancel();
    _repSub?.cancel();
    super.dispose();
  }

  Future<void> _initAdmin() async {
    final ok = await AdminDashboardScreen.checkIsAdmin();
    if (!mounted) return;
    if (!ok) {
      setState(() {
        _isAdmin = false;
        _loading = false;
      });
      return;
    }
    setState(() => _isAdmin = true);
    final db = FirebaseFirestore.instance;

    _shopSub = db.collection('businesses').snapshots().listen((snap) {
      final list = snap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
      list.sort((a, b) => (b['createdAt'] ?? '').toString().compareTo((a['createdAt'] ?? '').toString()));
      if (mounted) {
        setState(() {
          _shops = list;
          _loading = false;
        });
      }
    });

    _prodSub = db.collection('products').snapshots().listen((snap) {
      final list = snap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
      list.sort((a, b) => (b['createdAt'] ?? '').toString().compareTo((a['createdAt'] ?? '').toString()));
      if (mounted) setState(() => _products = list);
    });

    _svcSub = db.collection('services').snapshots().listen((snap) {
      final list = snap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
      list.sort((a, b) => (b['createdAt'] ?? '').toString().compareTo((a['createdAt'] ?? '').toString()));
      if (mounted) setState(() => _services = list);
    });

    _repSub = db.collection('reports').snapshots().listen((snap) {
      final list = snap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
      list.sort((a, b) => (b['createdAt'] ?? '').toString().compareTo((a['createdAt'] ?? '').toString()));
      if (mounted) setState(() => _reports = list);
    });
  }

  Future<void> _decide(String col, String id, String decision, {String? entityName}) async {
    String reason = '';
    if (decision == 'reject' || decision == 'suspend') {
      final ctrl = TextEditingController();
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('${decision == 'reject' ? 'Reject' : 'Suspend'} ${entityName ?? 'Item'}'),
          content: TextField(
            controller: ctrl,
            decoration: const InputDecoration(hintText: 'Reason (optional)'),
            maxLines: 2,
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: Colors.redAccent),
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(decision == 'reject' ? 'Reject' : 'Suspend'),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
      reason = ctrl.text.trim();
    }

    final statusMap = {
      'approve': 'approved',
      'restore': 'approved',
      'reject': 'rejected',
      'suspend': 'suspended',
    };
    final nextStatus = statusMap[decision] ?? 'pending';
    final now = DateTime.now().toUtc().toIso8601String();
    final adminUid = FirebaseAuth.instance.currentUser?.uid ?? '';

    try {
      await FirebaseFirestore.instance.collection(col).doc(id).update({
        'status': nextStatus,
        'approvalStatus': nextStatus,
        'verified': nextStatus == 'approved',
        if (nextStatus == 'approved') 'approvedAt': now,
        if (reason.isNotEmpty) 'rejectionReason': reason,
        'reviewerId': adminUid,
        'updatedAt': now,
      });

      // Also sync matching pending approvalRequests docs if any
      try {
        final reqSnap = await FirebaseFirestore.instance
            .collection('approvalRequests')
            .where('entityId', isEqualTo: id)
            .get();
        for (final r in reqSnap.docs) {
          await r.reference.update({'status': nextStatus, 'updatedAt': now});
        }
      } catch (_) {}

      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${entityName ?? 'Listing'} marked as ${nextStatus.toUpperCase()}.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Action failed: $e')),
      );
    }
  }

  Future<void> _resolveReport(String id) async {
    try {
      await FirebaseFirestore.instance.collection('reports').doc(id).update({
        'status': 'resolved',
        'updatedAt': DateTime.now().toUtc().toIso8601String(),
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Report marked resolved.')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed: $e')));
    }
  }

  List<Map<String, dynamic>> _filterList(List<Map<String, dynamic>> src) {
    if (_statusFilter == 'all') return src;
    return src.where((item) {
      final st = (item['status'] ?? item['approvalStatus'] ?? 'pending').toString().toLowerCase();
      if (_statusFilter == 'approved') return st == 'approved' || st == 'active';
      return st == _statusFilter;
    }).toList();
  }

  Color _statusBg(String st) {
    if (st == 'approved' || st == 'active') return const Color(0xFFDCFCE7);
    if (st == 'rejected' || st == 'suspended') return const Color(0xFFFEE2E2);
    return const Color(0xFFFEF3C7);
  }

  Color _statusFg(String st) {
    if (st == 'approved' || st == 'active') return const Color(0xFF15803D);
    if (st == 'rejected' || st == 'suspended') return const Color(0xFFB91C1C);
    return const Color(0xFF92400E);
  }

  @override
  Widget build(BuildContext context) {
    final pendingShops = _shops.where((s) => (s['status'] ?? 'pending') == 'pending').length;
    final pendingProds = _products.where((p) => (p['status'] ?? 'pending') == 'pending').length;
    final pendingSvcs = _services.where((s) => (s['status'] ?? 'pending') == 'pending').length;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Admin Dashboard', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh',
            onPressed: _initAdmin,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : !_isAdmin
              ? const Center(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.admin_panel_settings_outlined, size: 54, color: Colors.redAccent),
                        SizedBox(height: 12),
                        Text('Admin Access Required', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                        SizedBox(height: 6),
                        Text(
                          'This account does not have active admin privileges in Cloud Firestore (adminUsers).',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: Color(0xFF64748B)),
                        ),
                      ],
                    ),
                  ),
                )
              : Column(
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
                      child: Row(
                        children: [
                          _kpi('Pending Shops', '$pendingShops', const Color(0xFFD97706)),
                          const SizedBox(width: 8),
                          _kpi('Pending Products', '$pendingProds', const Color(0xFF2563EB)),
                          const SizedBox(width: 8),
                          _kpi('Pending Services', '$pendingSvcs', const Color(0xFF0D9488)),
                        ],
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                      child: SegmentedButton<int>(
                        segments: const [
                          ButtonSegment(value: 0, label: Text('Shops')),
                          ButtonSegment(value: 1, label: Text('Products')),
                          ButtonSegment(value: 2, label: Text('Services')),
                          ButtonSegment(value: 3, label: Text('Reports')),
                        ],
                        selected: {_tab},
                        onSelectionChanged: (s) => setState(() => _tab = s.first),
                      ),
                    ),
                    if (_tab != 3)
                      SizedBox(
                        height: 38,
                        child: ListView(
                          scrollDirection: Axis.horizontal,
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                          children: [
                            for (final f in [
                              ('pending', 'Pending'),
                              ('approved', 'Approved'),
                              ('rejected', 'Rejected'),
                              ('suspended', 'Suspended'),
                              ('all', 'All'),
                            ])
                              Padding(
                                padding: const EdgeInsets.only(right: 8),
                                child: ChoiceChip(
                                  label: Text(f.$2, style: const TextStyle(fontSize: 12)),
                                  selected: _statusFilter == f.$1,
                                  onSelected: (_) => setState(() => _statusFilter = f.$1),
                                ),
                              ),
                          ],
                        ),
                      ),
                    const SizedBox(height: 6),
                    Expanded(
                      child: _buildTabBody(),
                    ),
                  ],
                ),
    );
  }

  Widget _buildTabBody() {
    if (_tab == 3) {
      if (_reports.isEmpty) {
        return const Center(child: Text('No reports submitted.', style: TextStyle(color: Color(0xFF64748B))));
      }
      return ListView.builder(
        padding: const EdgeInsets.all(14),
        itemCount: _reports.length,
        itemBuilder: (_, i) {
          final r = _reports[i];
          final st = (r['status'] ?? 'open').toString();
          return Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: ListTile(
              title: Text(r['placeName']?.toString() ?? 'Reported Place', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text('${r['reason'] ?? ''}\nStatus: $st'),
              isThreeLine: true,
              trailing: st == 'resolved'
                  ? const Icon(Icons.check_circle_rounded, color: Color(0xFF15803D))
                  : TextButton(onPressed: () => _resolveReport(r['id'].toString()), child: const Text('Resolve')),
            ),
          );
        },
      );
    }

    final colName = _tab == 0 ? 'businesses' : _tab == 1 ? 'products' : 'services';
    final raw = _tab == 0 ? _shops : _tab == 1 ? _products : _services;
    final items = _filterList(raw);

    if (items.isEmpty) {
      return Center(
        child: Text(
          'No $_statusFilter ${_tab == 0 ? "shops" : _tab == 1 ? "products" : "services"} found.',
          style: const TextStyle(color: Color(0xFF64748B)),
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(14),
      itemCount: items.length,
      itemBuilder: (_, i) {
        final item = items[i];
        final id = item['id'].toString();
        final name = item['name']?.toString() ?? 'Listing';
        final st = (item['status'] ?? item['approvalStatus'] ?? 'pending').toString().toLowerCase();
        final isApproved = st == 'approved' || st == 'active';
        final isSuspended = st == 'suspended';

        return Card(
          margin: const EdgeInsets.only(bottom: 10),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(name, style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800)),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                      decoration: BoxDecoration(color: _statusBg(st), borderRadius: BorderRadius.circular(14)),
                      child: Text(
                        st.toUpperCase(),
                        style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: _statusFg(st)),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                if (_tab == 0) ...[
                  Text(
                    '${item['category'] ?? ''} · ${item['address'] ?? ''} ${item['city'] ?? ''}',
                    style: const TextStyle(fontSize: 12.5, color: Color(0xFF64748B)),
                  ),
                  if ((item['ownerName'] ?? '').toString().isNotEmpty || (item['phone'] ?? '').toString().isNotEmpty)
                    Text(
                      'Owner: ${item['ownerName'] ?? '-'} · ${item['phone'] ?? '-'}',
                      style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                    ),
                ] else if (_tab == 1) ...[
                  Text(
                    '₹${item['sellingPrice'] ?? 0} (MRP ₹${item['originalPrice'] ?? 0}) · Shop: ${item['businessName'] ?? '-'}',
                    style: const TextStyle(fontSize: 12.5, color: Color(0xFF0D9488), fontWeight: FontWeight.w600),
                  ),
                ] else ...[
                  Text(
                    '${item['pricing'] ?? ''} · Shop: ${item['businessName'] ?? '-'}',
                    style: const TextStyle(fontSize: 12.5, color: Color(0xFF0D9488), fontWeight: FontWeight.w600),
                  ),
                ],
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    if (!isApproved && !isSuspended)
                      FilledButton.icon(
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFF15803D),
                          visualDensity: VisualDensity.compact,
                        ),
                        onPressed: () => _decide(colName, id, 'approve', entityName: name),
                        icon: const Icon(Icons.check_rounded, size: 16),
                        label: const Text('Approve'),
                      ),
                    if (!isApproved && !isSuspended)
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.redAccent,
                          visualDensity: VisualDensity.compact,
                        ),
                        onPressed: () => _decide(colName, id, 'reject', entityName: name),
                        icon: const Icon(Icons.close_rounded, size: 16),
                        label: const Text('Reject'),
                      ),
                    if (isApproved)
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.redAccent,
                          visualDensity: VisualDensity.compact,
                        ),
                        onPressed: () => _decide(colName, id, 'suspend', entityName: name),
                        icon: const Icon(Icons.block_rounded, size: 16),
                        label: const Text('Suspend'),
                      ),
                    if (isSuspended)
                      FilledButton.icon(
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFF2563EB),
                          visualDensity: VisualDensity.compact,
                        ),
                        onPressed: () => _decide(colName, id, 'restore', entityName: name),
                        icon: const Icon(Icons.restore_rounded, size: 16),
                        label: const Text('Restore'),
                      ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _kpi(String label, String value, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          children: [
            Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: color)),
            Text(label, textAlign: TextAlign.center, style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: Color(0xFF64748B))),
          ],
        ),
      ),
    );
  }
}
