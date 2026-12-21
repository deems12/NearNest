import 'dart:convert';
import 'dart:typed_data';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import 'my_shop_products_screen.dart';

class RegisterShopScreen extends StatefulWidget {
  const RegisterShopScreen({super.key});

  @override
  State<RegisterShopScreen> createState() => _RegisterShopScreenState();
}

class _RegisterShopScreenState extends State<RegisterShopScreen> {
  final _ownerCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _shopCtrl = TextEditingController();
  final _addrCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _zipCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _hoursCtrl = TextEditingController(text: 'Mon-Sat 09:00-21:00');
  final MapController _mapCtrl = MapController();
  final ImagePicker _picker = ImagePicker();

  String _category = 'shopping';
  late LatLng _pin;
  bool _busy = false;
  bool _locating = false;
  String? _status;
  bool _isError = false;
  final List<Uint8List> _photoBytes = [];
  final List<String> _photoDataUrls = [];

  @override
  void initState() {
    super.initState();
    final st = context.read<AppState>();
    _pin = LatLng(st.locationResolved ? st.lat : 20.5937, st.locationResolved ? st.lon : 78.9629);
    final user = FirebaseAuth.instance.currentUser;
    _ownerCtrl.text = user?.displayName ?? '';
    _emailCtrl.text = user?.email ?? '';
  }

  @override
  void dispose() {
    _ownerCtrl.dispose();
    _phoneCtrl.dispose();
    _emailCtrl.dispose();
    _shopCtrl.dispose();
    _addrCtrl.dispose();
    _cityCtrl.dispose();
    _zipCtrl.dispose();
    _descCtrl.dispose();
    _hoursCtrl.dispose();
    super.dispose();
  }

  Future<void> _fillAddressFromCoords(double lat, double lon) async {
    final details = await NearNestApiService.reverseGeocodeDetails(lat, lon);
    if (!mounted) return;
    setState(() {
      if ((details['address'] ?? '').isNotEmpty) _addrCtrl.text = details['address']!;
      if ((details['city'] ?? '').isNotEmpty) _cityCtrl.text = details['city']!;
      if ((details['postalCode'] ?? '').isNotEmpty) _zipCtrl.text = details['postalCode']!;
    });
  }

  Future<void> _useCurrentLocation() async {
    setState(() {
      _locating = true;
      _status = null;
    });
    final st = context.read<AppState>();
    final ok = await st.detectGps(startLive: true);
    if (!mounted) return;
    if (!ok) {
      setState(() {
        _locating = false;
        _isError = true;
        _status = 'Unable to get current GPS location. Please check location permissions.';
      });
      return;
    }
    final target = LatLng(st.lat, st.lon);
    setState(() => _pin = target);
    _mapCtrl.move(target, 15.5);
    await _fillAddressFromCoords(st.lat, st.lon);
    if (mounted) {
      setState(() => _locating = false);
    }
  }

  Future<void> _pickPhoto(ImageSource source) async {
    if (_photoDataUrls.length >= 2) return;
    try {
      final file = await _picker.pickImage(
        source: source,
        maxWidth: 800,
        maxHeight: 800,
        imageQuality: 65,
      );
      if (file == null) return;
      final bytes = await file.readAsBytes();
      final b64 = base64Encode(bytes);
      if (!mounted) return;
      setState(() {
        _photoBytes.add(bytes);
        _photoDataUrls.add('data:image/jpeg;base64,$b64');
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not pick photo: $e')),
      );
    }
  }

  void _showPhotoSourceSheet() {
    showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_library_rounded, color: Color(0xFF2563EB)),
              title: const Text('Choose from Gallery'),
              onTap: () {
                Navigator.pop(ctx);
                _pickPhoto(ImageSource.gallery);
              },
            ),
            ListTile(
              leading: const Icon(Icons.camera_alt_rounded, color: Color(0xFF14B8A6)),
              title: const Text('Take a Photo'),
              onTap: () {
                Navigator.pop(ctx);
                _pickPhoto(ImageSource.camera);
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _submitDirectFirestore(User user, Map<String, dynamic> payload) async {
    final db = FirebaseFirestore.instance;
    final now = DateTime.now().toUtc().toIso8601String();
    final bizRef = await db.collection('businesses').add({
      'name': payload['businessName'],
      'category': payload['category'],
      'description': payload['description'],
      'address': payload['address'],
      'city': payload['city'],
      'postalCode': payload['postalCode'],
      'lat': payload['lat'],
      'lon': payload['lon'],
      'phone': payload['phone'],
      'openingHours': payload['openingHours'],
      'photos': payload['photos'],
      'ownerUid': user.uid,
      'ownerName': payload['ownerName'],
      'ownerEmail': payload['email'],
      'status': 'pending',
      'approvalStatus': 'pending',
      'verified': false,
      'temporarilyClosed': false,
      'viewCount': 0,
      'favouriteCount': 0,
      'reviewCount': 0,
      'createdAt': now,
      'updatedAt': now,
    });
    await db.collection('approvalRequests').add({
      'entityType': 'business',
      'entityId': bizRef.id,
      'entityName': payload['businessName'],
      'ownerUid': user.uid,
      'ownerEmail': payload['email'],
      'summary': 'New shop registration from mobile: ${payload['businessName']} (${payload['city']})',
      'status': 'pending',
      'createdAt': now,
      'updatedAt': now,
    });
  }

  Future<void> _submit() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      setState(() {
        _isError = true;
        _status = 'Please sign in first to register your shop.';
      });
      return;
    }
    if (_ownerCtrl.text.trim().isEmpty || _shopCtrl.text.trim().isEmpty || _addrCtrl.text.trim().isEmpty) {
      setState(() {
        _isError = true;
        _status = 'Please fill in owner name, shop name, and address.';
      });
      return;
    }
    setState(() {
      _busy = true;
      _status = null;
      _isError = false;
    });

    final payload = {
      'ownerName': _ownerCtrl.text.trim(),
      'email': _emailCtrl.text.trim().isNotEmpty ? _emailCtrl.text.trim() : (user.email ?? ''),
      'phone': _phoneCtrl.text.trim(),
      'businessName': _shopCtrl.text.trim(),
      'category': _category,
      'description': _descCtrl.text.trim(),
      'address': _addrCtrl.text.trim(),
      'city': _cityCtrl.text.trim(),
      'postalCode': _zipCtrl.text.trim(),
      'lat': _pin.latitude,
      'lon': _pin.longitude,
      'openingHours': _hoursCtrl.text.trim(),
      'photos': _photoDataUrls,
    };

    try {
      bool savedViaApi = false;
      if (NearNestApiService.apiBaseUrl.isNotEmpty) {
        try {
          final token = await user.getIdToken();
          final resp = await http
              .post(
                Uri.parse('${NearNestApiService.apiBaseUrl}/api/marketplace/register-shop-owner'),
                headers: {
                  'Content-Type': 'application/json',
                  if (token != null) 'Authorization': 'Bearer $token',
                },
                body: jsonEncode(payload),
              )
              .timeout(const Duration(seconds: 6));
          if (resp.statusCode == 200) savedViaApi = true;
        } catch (_) {}
      }

      if (!savedViaApi) {
        await _submitDirectFirestore(user, payload);
      }
      NearNestApiService.clearCache();

      if (!mounted) return;
      setState(() {
        _isError = false;
        _status = 'Shop registered! It is now visible in Admin → Marketplace → Shop Approvals and awaiting verification.';
      });
    } catch (e) {
      setState(() {
        _isError = true;
        _status = 'Could not register shop: $e';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Register Your Shop', style: TextStyle(fontWeight: FontWeight.w800))),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text(
            'Register your business independently. Your shop will go live publicly after admin verification.',
            style: TextStyle(fontSize: 13, color: Color(0xFF64748B)),
          ),
          const SizedBox(height: 14),
          _field(_ownerCtrl, 'Owner Full Name'),
          _field(_phoneCtrl, 'Phone Number', keyboard: TextInputType.phone),
          _field(_emailCtrl, 'Email Address', keyboard: TextInputType.emailAddress),
          _field(_shopCtrl, 'Business / Shop Name'),
          DropdownButtonFormField<String>(
            initialValue: _category,
            decoration: const InputDecoration(
              labelText: 'Category',
              border: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(14))),
            ),
            items: const [
              DropdownMenuItem(value: 'shopping', child: Text('Shopping & Grocery')),
              DropdownMenuItem(value: 'food', child: Text('Food & Restaurants')),
              DropdownMenuItem(value: 'healthcare', child: Text('Healthcare & Pharmacy')),
              DropdownMenuItem(value: 'local_services', child: Text('Local Services & Repair')),
              DropdownMenuItem(value: 'transportation', child: Text('Transportation & EV')),
              DropdownMenuItem(value: 'banking', child: Text('Banking')),
            ],
            onChanged: (v) {
              if (v != null) setState(() => _category = v);
            },
          ),
          const SizedBox(height: 12),
          FilledButton.tonalIcon(
            onPressed: _locating ? null : _useCurrentLocation,
            icon: _locating
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.my_location_rounded, color: Color(0xFF0D9488)),
            label: Text(_locating ? 'Detecting location & address...' : 'Use Current Location (Auto-fill Address)'),
          ),
          const SizedBox(height: 12),
          _field(_addrCtrl, 'Street Address'),
          Row(children: [
            Expanded(child: _field(_cityCtrl, 'City')),
            const SizedBox(width: 10),
            Expanded(child: _field(_zipCtrl, 'Postal Code')),
          ]),
          _field(_hoursCtrl, 'Opening Hours'),
          _field(_descCtrl, 'Business Description', maxLines: 2),
          const SizedBox(height: 8),
          const Text('Shop Photos (1–2 Photos, optional):', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Row(
            children: [
              for (int i = 0; i < 2; i++)
                Expanded(
                  child: Padding(
                    padding: EdgeInsets.only(right: i == 0 ? 10 : 0),
                    child: i < _photoBytes.length
                        ? Stack(
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(14),
                                child: Image.memory(
                                  _photoBytes[i],
                                  height: 96,
                                  width: double.infinity,
                                  fit: BoxFit.cover,
                                ),
                              ),
                              Positioned(
                                top: 4,
                                right: 4,
                                child: InkWell(
                                  onTap: () {
                                    setState(() {
                                      _photoBytes.removeAt(i);
                                      _photoDataUrls.removeAt(i);
                                    });
                                  },
                                  child: const CircleAvatar(
                                    radius: 12,
                                    backgroundColor: Colors.black54,
                                    child: Icon(Icons.close_rounded, size: 14, color: Colors.white),
                                  ),
                                ),
                              ),
                            ],
                          )
                        : OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(double.infinity, 96),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                            ),
                            onPressed: _showPhotoSourceSheet,
                            icon: const Icon(Icons.add_a_photo_rounded, size: 18),
                            label: Text('Photo ${i + 1}', style: const TextStyle(fontSize: 12)),
                          ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 14),
          const Text('Tap map to pin exact shop location:', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          SizedBox(
            height: 200,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: FlutterMap(
                mapController: _mapCtrl,
                options: MapOptions(
                  initialCenter: _pin,
                  initialZoom: 13,
                  onTap: (_, latLng) {
                    setState(() => _pin = latLng);
                    _fillAddressFromCoords(latLng.latitude, latLng.longitude);
                  },
                ),
                children: [
                  TileLayer(urlTemplate: NearNestApiService.osmTileUrl, userAgentPackageName: 'app.nearnest.mobile'),
                  MarkerLayer(markers: [
                    Marker(
                      point: _pin,
                      width: 40,
                      height: 40,
                      child: const Icon(Icons.location_on_rounded, color: Color(0xFF2563EB), size: 38),
                    ),
                  ]),
                ],
              ),
            ),
          ),
          if (_status != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: _isError ? Colors.red.shade50 : const Color(0xFFCCFBF1),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                _status!,
                style: TextStyle(fontSize: 12, color: _isError ? Colors.red.shade800 : const Color(0xFF172554)),
              ),
            ),
          ],
          const SizedBox(height: 16),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFF2563EB),
              padding: const EdgeInsets.symmetric(vertical: 15),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
            onPressed: _busy ? null : _submit,
            child: Text(_busy ? 'Submitting...' : 'Submit Shop for Approval', style: const TextStyle(fontWeight: FontWeight.w700)),
          ),
          if (_status != null && !_isError) ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              ),
              onPressed: () => Navigator.pushReplacement(
                context,
                MaterialPageRoute(builder: (_) => const MyShopProductsScreen()),
              ),
              icon: const Icon(Icons.storefront_rounded),
              label: const Text('View My Shop Status', style: TextStyle(fontWeight: FontWeight.w700)),
            ),
          ],
        ],
      ),
    );
  }

  Widget _field(TextEditingController c, String label, {TextInputType? keyboard, int maxLines = 1}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextField(
        controller: c,
        keyboardType: keyboard,
        maxLines: maxLines,
        decoration: InputDecoration(
          labelText: label,
          border: const OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(14))),
        ),
      ),
    );
  }
}
