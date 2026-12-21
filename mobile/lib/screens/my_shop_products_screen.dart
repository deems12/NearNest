import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../firebase/firebase_bootstrap.dart';
import 'auth_screen.dart';
import 'register_shop_screen.dart';

class MyShopProductsScreen extends StatefulWidget {
  const MyShopProductsScreen({super.key});

  @override
  State<MyShopProductsScreen> createState() => _MyShopProductsScreenState();
}

class _MyShopProductsScreenState extends State<MyShopProductsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _shops = [];
  List<Map<String, dynamic>> _products = [];
  String? _selectedShopId;
  String _statusFilter = 'all';
  final _searchCtrl = TextEditingController();
  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _shopsSub;
  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _prodsSub;

  static const _productCategories = [
    'Grocery & Essentials',
    'Electronics & Mobile',
    'Pharmacy & Health',
    'Food & Bakery',
    'Fashion & Clothing',
    'Home & Hardware',
    'Books & Stationery',
    'General',
  ];

  @override
  void initState() {
    super.initState();
    _startRealtimeListeners();
  }

  @override
  void dispose() {
    _shopsSub?.cancel();
    _prodsSub?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _startRealtimeListeners() {
    if (!FirebaseBootstrap.initialized) {
      setState(() {
        _loading = false;
        _error = 'Firebase is not initialized on this device.';
      });
      return;
    }
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      setState(() {
        _loading = false;
        _shops = [];
        _products = [];
      });
      return;
    }

    _shopsSub?.cancel();
    _prodsSub?.cancel();
    setState(() {
      _loading = true;
      _error = null;
    });

    final db = FirebaseFirestore.instance;
    _shopsSub = db
        .collection('businesses')
        .where('ownerUid', isEqualTo: user.uid)
        .snapshots()
        .listen((snap) {
      final shops = snap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
      shops.sort((a, b) {
        final ta = a['updatedAt']?.toString() ?? a['createdAt']?.toString() ?? '';
        final tb = b['updatedAt']?.toString() ?? b['createdAt']?.toString() ?? '';
        return tb.compareTo(ta);
      });
      if (!mounted) return;
      setState(() {
        _shops = shops;
        if (_shops.isNotEmpty && (_selectedShopId == null || !_shops.any((s) => s['id'] == _selectedShopId))) {
          _selectedShopId = _shops.first['id']?.toString();
        }
        _loading = false;
      });
    }, onError: (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Failed to stream your shop: $e';
      });
    });

    _prodsSub = db
        .collection('products')
        .where('ownerUid', isEqualTo: user.uid)
        .snapshots()
        .listen((snap) {
      final products = snap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
      products.sort((a, b) {
        final ta = a['updatedAt']?.toString() ?? a['createdAt']?.toString() ?? '';
        final tb = b['updatedAt']?.toString() ?? b['createdAt']?.toString() ?? '';
        return tb.compareTo(ta);
      });
      if (!mounted) return;
      setState(() {
        _products = products;
        _loading = false;
      });
    });
  }

  Future<void> _loadData() async {
    _startRealtimeListeners();
  }

  Map<String, dynamic>? get _selectedShop {
    if (_shops.isEmpty) return null;
    return _shops.firstWhere(
      (s) => s['id'] == _selectedShopId,
      orElse: () => _shops.first,
    );
  }

  List<Map<String, dynamic>> get _filteredProducts {
    final q = _searchCtrl.text.trim().toLowerCase();
    return _products.where((p) {
      if (_selectedShopId != null && p['businessId']?.toString() != _selectedShopId) {
        return false;
      }
      final st = (p['status'] ?? p['approvalStatus'] ?? 'pending').toString().toLowerCase();
      if (_statusFilter != 'all' && st != _statusFilter) {
        return false;
      }
      if (q.isNotEmpty) {
        final name = (p['name'] ?? '').toString().toLowerCase();
        final cat = (p['category'] ?? '').toString().toLowerCase();
        final brand = (p['brand'] ?? '').toString().toLowerCase();
        return name.contains(q) || cat.contains(q) || brand.contains(q);
      }
      return true;
    }).toList();
  }

  Future<void> _openProductSheet({Map<String, dynamic>? existing}) async {
    final user = FirebaseAuth.instance.currentUser;
    final shop = _selectedShop;
    if (user == null || shop == null) return;
    if (shop['status']?.toString().toLowerCase() != 'approved') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Only admin-approved shops can add or edit products.')),
      );
      return;
    }

    final isEdit = existing != null;
    final isApproved = isEdit && (existing['status']?.toString() == 'approved');

    final nameCtrl = TextEditingController(text: existing?['name']?.toString() ?? '');
    final brandCtrl = TextEditingController(text: existing?['brand']?.toString() ?? '');
    final origPriceCtrl = TextEditingController(text: existing?['originalPrice']?.toString() ?? '');
    final sellPriceCtrl = TextEditingController(text: existing?['sellingPrice']?.toString() ?? '');
    final stockCtrl = TextEditingController(text: (existing?['stock'] ?? 10).toString());
    final descCtrl = TextEditingController(text: existing?['description']?.toString() ?? '');
    final imgCtrl = TextEditingController(text: existing?['imageUrl']?.toString() ?? '');
    String category = existing?['category']?.toString() ?? _productCategories.first;
    if (!_productCategories.contains(category)) {
      category = _productCategories.first;
    }
    bool available = existing?['available'] != false;
    bool saving = false;
    String? formError;

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          final mrp = double.tryParse(origPriceCtrl.text.trim()) ?? 0;
          final sell = double.tryParse(sellPriceCtrl.text.trim()) ?? 0;
          final discountPct = (mrp > 0 && sell > 0 && sell < mrp)
              ? (((mrp - sell) / mrp) * 100).round()
              : 0;

          return Padding(
            padding: EdgeInsets.only(
              left: 18,
              right: 18,
              top: 16,
              bottom: MediaQuery.of(ctx).viewInsets.bottom + 18,
            ),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          isEdit ? 'Edit Product' : 'Add New Product',
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () => Navigator.pop(ctx, false),
                      ),
                    ],
                  ),
                  if (isApproved)
                    Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF3C7),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Text(
                        'This product is already live. Edits will be submitted as a pending update while keeping the current listing live.',
                        style: TextStyle(fontSize: 12, color: Color(0xFF92400E), fontWeight: FontWeight.w600),
                      ),
                    ),
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(labelText: 'Product Name *'),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: category,
                    decoration: const InputDecoration(labelText: 'Category'),
                    items: _productCategories
                        .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setModalState(() => category = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: brandCtrl,
                    decoration: const InputDecoration(labelText: 'Brand (optional)'),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: origPriceCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(labelText: 'MRP / Original (₹) *'),
                          onChanged: (_) => setModalState(() {}),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: sellPriceCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(labelText: 'Selling Price (₹) *'),
                          onChanged: (_) => setModalState(() {}),
                        ),
                      ),
                    ],
                  ),
                  if (discountPct > 0)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(
                        'Customer discount: $discountPct% OFF',
                        style: const TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.w700, fontSize: 12),
                      ),
                    ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: stockCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Stock Qty'),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('In Stock', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
                          value: available,
                          onChanged: (v) => setModalState(() => available = v),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: descCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(labelText: 'Description'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: imgCtrl,
                    decoration: const InputDecoration(labelText: 'Image URL (optional)'),
                  ),
                  if (formError != null) ...[
                    const SizedBox(height: 10),
                    Text(formError!, style: const TextStyle(color: Colors.redAccent, fontSize: 12.5, fontWeight: FontWeight.w600)),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: saving
                        ? null
                        : () async {
                            final name = nameCtrl.text.trim();
                            final orig = double.tryParse(origPriceCtrl.text.trim());
                            final sell = double.tryParse(sellPriceCtrl.text.trim());
                            final stock = int.tryParse(stockCtrl.text.trim()) ?? 0;

                            if (name.isEmpty || orig == null || sell == null) {
                              setModalState(() => formError = 'Enter product name, original price, and selling price.');
                              return;
                            }
                            setModalState(() {
                              saving = true;
                              formError = null;
                            });

                            try {
                              final db = FirebaseFirestore.instance;
                              final now = DateTime.now().toUtc().toIso8601String();
                              final productPayload = {
                                'name': name,
                                'category': category,
                                'brand': brandCtrl.text.trim(),
                                'description': descCtrl.text.trim(),
                                'originalPrice': orig,
                                'sellingPrice': sell,
                                'discountPercent': (orig > 0 && sell < orig) ? (((orig - sell) / orig) * 100).round() : 0,
                                'stock': stock,
                                'available': available,
                                'imageUrl': imgCtrl.text.trim(),
                                'businessId': shop['id'],
                                'businessName': shop['name'] ?? '',
                                'ownerUid': user.uid,
                                'ownerEmail': user.email ?? '',
                                'updatedAt': now,
                              };

                              if (isEdit && isApproved) {
                                final updRef = await db.collection('productUpdates').add({
                                  'productId': existing['id'],
                                  'businessId': shop['id'],
                                  'ownerUid': user.uid,
                                  'proposedChanges': productPayload,
                                  'status': 'pending',
                                  'createdAt': now,
                                  'updatedAt': now,
                                });
                                await db.collection('approvalRequests').add({
                                  'entityType': 'product_update',
                                  'entityId': updRef.id,
                                  'productId': existing['id'],
                                  'entityName': name,
                                  'ownerUid': user.uid,
                                  'ownerEmail': user.email ?? '',
                                  'summary': 'Product update from mobile: $name (${shop['name'] ?? ''})',
                                  'status': 'pending',
                                  'createdAt': now,
                                  'updatedAt': now,
                                });
                              } else if (isEdit) {
                                await db.collection('products').doc(existing['id'].toString()).update({
                                  ...productPayload,
                                  'status': 'pending',
                                  'approvalStatus': 'pending',
                                });
                              } else {
                                final prodRef = await db.collection('products').add({
                                  ...productPayload,
                                  'status': 'pending',
                                  'approvalStatus': 'pending',
                                  'createdAt': now,
                                });
                                await db.collection('approvalRequests').add({
                                  'entityType': 'product',
                                  'entityId': prodRef.id,
                                  'entityName': name,
                                  'ownerUid': user.uid,
                                  'ownerEmail': user.email ?? '',
                                  'summary': 'New product from mobile: $name (${shop['name'] ?? ''})',
                                  'status': 'pending',
                                  'createdAt': now,
                                  'updatedAt': now,
                                });
                              }
                              if (ctx.mounted) Navigator.pop(ctx, true);
                            } catch (e) {
                              setModalState(() {
                                saving = false;
                                formError = 'Save failed: $e';
                              });
                            }
                          },
                    child: saving
                        ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : Text(isEdit ? (isApproved ? 'Submit Update for Approval' : 'Save & Resubmit') : 'Add Product'),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );

    if (saved == true) {
      await _loadData();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            isApproved
                ? 'Update submitted for admin approval.'
                : isEdit
                    ? 'Product updated and sent for review.'
                    : 'Product added! Submitted for admin approval.',
          ),
        ),
      );
    }
  }

  Future<void> _deleteProduct(Map<String, dynamic> product) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Product?'),
        content: Text('Remove "${product['name']}" from your product list?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.redAccent),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await FirebaseFirestore.instance.collection('products').doc(product['id'].toString()).delete();
      await _loadData();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Product deleted.')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Delete failed: $e')));
    }
  }

  Color _statusBg(String status) {
    switch (status) {
      case 'approved':
        return const Color(0xFFDCFCE7);
      case 'rejected':
      case 'suspended':
        return const Color(0xFFFEE2E2);
      default:
        return const Color(0xFFFEF3C7);
    }
  }

  Color _statusFg(String status) {
    switch (status) {
      case 'approved':
        return const Color(0xFF15803D);
      case 'rejected':
      case 'suspended':
        return const Color(0xFFB91C1C);
      default:
        return const Color(0xFF92400E);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = FirebaseBootstrap.initialized ? FirebaseAuth.instance.currentUser : null;
    final shop = _selectedShop;
    final shopStatus = (shop?['status'] ?? 'pending').toString().toLowerCase();
    final isShopApproved = shop != null && shopStatus == 'approved';
    final shopProducts = _products.where((p) => _selectedShopId == null || p['businessId']?.toString() == _selectedShopId).toList();
    final approvedCount = shopProducts.where((p) => p['status'] == 'approved').length;
    final pendingCount = shopProducts.where((p) => p['status'] == 'pending' || p['status'] == 'draft').length;
    final filtered = _filteredProducts;

    return Scaffold(
      appBar: AppBar(
        title: const Text('My Shop & Products', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh',
            onPressed: _loadData,
          ),
        ],
      ),
      floatingActionButton: user != null && isShopApproved
          ? FloatingActionButton.extended(
              onPressed: () => _openProductSheet(),
              backgroundColor: const Color(0xFF2563EB),
              foregroundColor: Colors.white,
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add Product', style: TextStyle(fontWeight: FontWeight.w700)),
            )
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : user == null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.storefront_rounded, size: 52, color: Color(0xFF2563EB)),
                        const SizedBox(height: 12),
                        const Text('Sign in to manage your shop & products', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                        const SizedBox(height: 6),
                        const Text('Shop owners can add products, track admin approval, and update inventory here.',
                            textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF64748B))),
                        const SizedBox(height: 16),
                        FilledButton(
                          onPressed: () async {
                            await Navigator.push(context, MaterialPageRoute(builder: (_) => const AuthScreen()));
                            _loadData();
                          },
                          child: const Text('Sign In / Register'),
                        ),
                      ],
                    ),
                  ),
                )
              : _error != null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Colors.redAccent)),
                            const SizedBox(height: 12),
                            FilledButton(onPressed: _loadData, child: const Text('Retry')),
                          ],
                        ),
                      ),
                    )
                  : _shops.isEmpty
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(Icons.add_business_rounded, size: 56, color: Color(0xFF14B8A6)),
                                const SizedBox(height: 12),
                                const Text('No Shop Registered Yet', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                                const SizedBox(height: 6),
                                const Text(
                                  'Register your shop first. Once registered, you can immediately add and manage your product catalog here.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(color: Color(0xFF64748B)),
                                ),
                                const SizedBox(height: 16),
                                FilledButton.icon(
                                  onPressed: () async {
                                    await Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterShopScreen()));
                                    _loadData();
                                  },
                                  icon: const Icon(Icons.add_business_rounded),
                                  label: const Text('Register Your Shop'),
                                ),
                              ],
                            ),
                          ),
                        )
                      : RefreshIndicator(
                          onRefresh: _loadData,
                          child: ListView(
                            padding: const EdgeInsets.fromLTRB(16, 10, 16, 90),
                            children: [
                              // Shop selector & status card
                              Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      if (_shops.length > 1)
                                        DropdownButtonFormField<String>(
                                          initialValue: _selectedShopId,
                                          decoration: const InputDecoration(labelText: 'Select Shop'),
                                          items: _shops
                                              .map((s) => DropdownMenuItem(
                                                    value: s['id'].toString(),
                                                    child: Text(s['name']?.toString() ?? 'Shop'),
                                                  ))
                                              .toList(),
                                          onChanged: (v) => setState(() => _selectedShopId = v),
                                        )
                                      else
                                        Row(
                                          children: [
                                            const Icon(Icons.store_rounded, color: Color(0xFF2563EB)),
                                            const SizedBox(width: 8),
                                            Expanded(
                                              child: Text(
                                                shop?['name']?.toString() ?? 'My Shop',
                                                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                                              ),
                                            ),
                                            Builder(builder: (_) {
                                              final st = (shop?['status'] ?? 'pending').toString();
                                              return Container(
                                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                                decoration: BoxDecoration(
                                                  color: _statusBg(st),
                                                  borderRadius: BorderRadius.circular(20),
                                                ),
                                                child: Text(
                                                  st.toUpperCase(),
                                                  style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: _statusFg(st)),
                                                ),
                                              );
                                            }),
                                          ],
                                        ),
                                      const SizedBox(height: 10),
                                      if (!isShopApproved) ...[
                                        Container(
                                          width: double.infinity,
                                          padding: const EdgeInsets.all(10),
                                          margin: const EdgeInsets.only(bottom: 10),
                                          decoration: BoxDecoration(
                                            color: _statusBg(shopStatus),
                                            borderRadius: BorderRadius.circular(12),
                                          ),
                                          child: Row(
                                            children: [
                                              Icon(Icons.hourglass_top_rounded, size: 18, color: _statusFg(shopStatus)),
                                              const SizedBox(width: 8),
                                              Expanded(
                                                child: Text(
                                                  shopStatus == 'pending'
                                                      ? 'Shop approval pending. You can add products once an admin approves your shop.'
                                                      : 'Shop status is "$shopStatus". Only admin-approved shops can add products.',
                                                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: _statusFg(shopStatus)),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                      Row(
                                        children: [
                                          _statChip('Total', '${shopProducts.length}', const Color(0xFF2563EB)),
                                          const SizedBox(width: 8),
                                          _statChip('Approved', '$approvedCount', const Color(0xFF15803D)),
                                          const SizedBox(width: 8),
                                          _statChip('Pending', '$pendingCount', const Color(0xFFB45309)),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                              const SizedBox(height: 12),
                              TextField(
                                controller: _searchCtrl,
                                decoration: InputDecoration(
                                  hintText: 'Search your products...',
                                  prefixIcon: const Icon(Icons.search_rounded),
                                  suffixIcon: _searchCtrl.text.isNotEmpty
                                      ? IconButton(
                                          icon: const Icon(Icons.clear_rounded),
                                          onPressed: () {
                                            _searchCtrl.clear();
                                            setState(() {});
                                          },
                                        )
                                      : null,
                                ),
                                onChanged: (_) => setState(() {}),
                              ),
                              const SizedBox(height: 10),
                              SizedBox(
                                height: 38,
                                child: ListView(
                                  scrollDirection: Axis.horizontal,
                                  children: [
                                    for (final f in [
                                      ('all', 'All'),
                                      ('approved', 'Approved'),
                                      ('pending', 'Pending'),
                                      ('rejected', 'Rejected'),
                                    ])
                                      Padding(
                                        padding: const EdgeInsets.only(right: 8),
                                        child: ChoiceChip(
                                          label: Text(f.$2),
                                          selected: _statusFilter == f.$1,
                                          onSelected: (_) => setState(() => _statusFilter = f.$1),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 12),
                              if (filtered.isEmpty)
                                Container(
                                  padding: const EdgeInsets.all(24),
                                  decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(color: const Color(0xFFE2E8F0)),
                                  ),
                                  child: Column(
                                    children: [
                                      const Icon(Icons.inventory_2_outlined, size: 42, color: Color(0xFF8B8B87)),
                                      const SizedBox(height: 8),
                                      const Text('No products found', style: TextStyle(fontWeight: FontWeight.w700)),
                                      const SizedBox(height: 4),
                                      Text(
                                        isShopApproved
                                            ? 'Tap "Add Product" below to list an item in your shop.'
                                            : 'Product additions unlock automatically after admin approves your shop.',
                                        textAlign: TextAlign.center,
                                        style: const TextStyle(fontSize: 12.5, color: Color(0xFF64748B)),
                                      ),
                                      if (isShopApproved) ...[
                                        const SizedBox(height: 12),
                                        FilledButton.icon(
                                          onPressed: () => _openProductSheet(),
                                          icon: const Icon(Icons.add_rounded),
                                          label: const Text('Add First Product'),
                                        ),
                                      ],
                                    ],
                                  ),
                                )
                              else
                                ...filtered.map((p) {
                                  final st = (p['status'] ?? 'pending').toString();
                                  final sell = p['sellingPrice'] ?? 0;
                                  final orig = p['originalPrice'] ?? 0;
                                  final stock = p['stock'] ?? 0;
                                  final avail = p['available'] != false;
                                  final reason = p['rejectionReason']?.toString() ?? '';

                                  return Card(
                                    margin: const EdgeInsets.only(bottom: 10),
                                    child: Padding(
                                      padding: const EdgeInsets.all(14),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Container(
                                                width: 44,
                                                height: 44,
                                                decoration: BoxDecoration(
                                                  color: const Color(0xFF2563EB).withValues(alpha: 0.1),
                                                  borderRadius: BorderRadius.circular(12),
                                                ),
                                                child: const Icon(Icons.inventory_2_rounded, color: Color(0xFF2563EB)),
                                              ),
                                              const SizedBox(width: 12),
                                              Expanded(
                                                child: Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      p['name']?.toString() ?? 'Product',
                                                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                                                    ),
                                                    const SizedBox(height: 2),
                                                    Text(
                                                      '${p['category'] ?? 'General'}${(p['brand'] ?? '').toString().isNotEmpty ? ' · ${p['brand']}' : ''}',
                                                      style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              Container(
                                                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                                                decoration: BoxDecoration(
                                                  color: _statusBg(st),
                                                  borderRadius: BorderRadius.circular(16),
                                                ),
                                                child: Text(
                                                  st.toUpperCase(),
                                                  style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: _statusFg(st)),
                                                ),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 10),
                                          Row(
                                            children: [
                                              Text(
                                                '₹$sell',
                                                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF0D9488)),
                                              ),
                                              if (orig != 0 && orig != sell) ...[
                                                const SizedBox(width: 8),
                                                Text(
                                                  '₹$orig',
                                                  style: const TextStyle(
                                                    fontSize: 12.5,
                                                    color: Color(0xFF94A3B8),
                                                    decoration: TextDecoration.lineThrough,
                                                  ),
                                                ),
                                              ],
                                              const Spacer(),
                                              Text(
                                                avail ? 'Stock: $stock' : 'Out of Stock',
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w700,
                                                  color: avail ? const Color(0xFF475569) : Colors.redAccent,
                                                ),
                                              ),
                                            ],
                                          ),
                                          if (reason.isNotEmpty) ...[
                                            const SizedBox(height: 8),
                                            Text(
                                              'Rejection reason: $reason',
                                              style: const TextStyle(fontSize: 12, color: Colors.redAccent, fontWeight: FontWeight.w600),
                                            ),
                                          ],
                                          const SizedBox(height: 8),
                                          Row(
                                            mainAxisAlignment: MainAxisAlignment.end,
                                            children: [
                                              TextButton.icon(
                                                onPressed: () => _openProductSheet(existing: p),
                                                icon: const Icon(Icons.edit_rounded, size: 17),
                                                label: const Text('Edit'),
                                              ),
                                              const SizedBox(width: 4),
                                              TextButton.icon(
                                                style: TextButton.styleFrom(foregroundColor: Colors.redAccent),
                                                onPressed: () => _deleteProduct(p),
                                                icon: const Icon(Icons.delete_outline_rounded, size: 17),
                                                label: const Text('Delete'),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    ),
                                  );
                                }),
                            ],
                          ),
                        ),
    );
  }

  Widget _statChip(String label, String value, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 10),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Text(value, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: color)),
            Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
          ],
        ),
      ),
    );
  }
}
