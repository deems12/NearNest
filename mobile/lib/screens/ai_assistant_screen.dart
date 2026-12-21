import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import 'main_shell.dart';
import 'place_details_screen.dart';

class AIAssistantScreen extends StatefulWidget {
  const AIAssistantScreen({super.key});

  @override
  State<AIAssistantScreen> createState() => _AIAssistantScreenState();
}

class _AIAssistantScreenState extends State<AIAssistantScreen> {
  final _ctrl = TextEditingController();
  bool _loading = false;
  late List<Map<String, dynamic>> _messages;

  @override
  void initState() {
    super.initState();
    _resetChat();
  }

  void _resetChat() {
    _messages = [
      {
        'role': 'assistant',
        'text': 'Hi! I am NearNest AI. Ask me to find real nearby hospitals, restaurants, ATMs, pharmacies, or petrol pumps.',
        'places': <PlaceModel>[],
      },
    ];
  }

  Future<void> _send([String? preset]) async {
    final text = (preset ?? _ctrl.text).trim();
    if (text.isEmpty || _loading) return;
    _ctrl.clear();
    final st = context.read<AppState>();
    setState(() {
      _messages.add({'role': 'user', 'text': text, 'places': <PlaceModel>[]});
      _loading = true;
    });
    try {
      if (!st.locationResolved) {
        await st.detectGps(startLive: true);
      }
      final res = await NearNestApiService.askAI(query: text, lat: st.lat, lon: st.lon);
      final places = ((res['places'] as List?) ?? [])
          .map((e) => PlaceModel.fromJson(e as Map<String, dynamic>))
          .toList();
      final suggestions = ((res['suggestions'] as List?) ?? []).map((e) => e.toString()).toList();
      if (!mounted) return;
      setState(() {
        _messages.add({
          'role': 'assistant',
          'text': res['reply']?.toString() ?? '',
          'places': places,
          'suggestions': suggestions,
        });
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _messages.add({
          'role': 'assistant',
          'text': 'Could not fetch nearby recommendations right now. Check your internet/GPS and try again.',
          'places': <PlaceModel>[],
        });
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final st = context.read<AppState>();
    return Scaffold(
      appBar: AppBar(
        title: const Text('NearNest AI', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Clear chat',
            onPressed: () => setState(_resetChat),
          ),
        ],
      ),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            child: Row(
              children: ['Best 5-star shops near me', 'Near shops', 'Nearest hospital', 'Restaurants within 3 km', 'Pharmacies nearby']
                  .map((q) => Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ActionChip(label: Text(q, style: const TextStyle(fontSize: 12)), onPressed: () => _send(q)),
                      ))
                  .toList(),
            ),
          ),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.all(14),
              itemCount: _messages.length,
              itemBuilder: (_, i) {
                final m = _messages[i];
                final isUser = m['role'] == 'user';
                final places = m['places'] as List<PlaceModel>;
                final suggestions = (m['suggestions'] as List?)?.cast<String>() ?? const <String>[];
                return Align(
                  alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(12),
                    constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.85),
                    decoration: BoxDecoration(
                      color: isUser ? const Color(0xFF2563EB) : Theme.of(context).cardTheme.color,
                      borderRadius: BorderRadius.circular(18),
                      border: isUser ? null : Border.all(color: Colors.grey.withValues(alpha: 0.2)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(m['text'] as String, style: TextStyle(color: isUser ? Colors.white : null, fontSize: 13.5)),
                        if (places.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          ...places.take(5).map((p) => ListTile(
                                dense: true,
                                contentPadding: EdgeInsets.zero,
                                title: Row(
                                  children: [
                                    Expanded(child: Text(p.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13))),
                                    if (p.rating != null)
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFFFEF3C7),
                                          borderRadius: BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          '★ ${p.rating!.toStringAsFixed(1)}',
                                          style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: Color(0xFFB45309)),
                                        ),
                                      ),
                                  ],
                                ),
                                subtitle: Text(
                                  '${p.categoryLabel}${p.distanceKm != null ? ' · ${p.distanceKm!.toStringAsFixed(2)} km' : ''}',
                                  style: const TextStyle(fontSize: 11),
                                ),
                                trailing: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    IconButton(
                                      icon: const Icon(Icons.directions_rounded, color: Color(0xFF14B8A6), size: 20),
                                      onPressed: () {
                                        st.setPendingRouteTarget(p);
                                        Navigator.of(context).pushReplacement(
                                          MaterialPageRoute(builder: (_) => const MainShell(initialIndex: 1)),
                                        );
                                      },
                                    ),
                                    const Icon(Icons.chevron_right_rounded),
                                  ],
                                ),
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => PlaceDetailsScreen(place: p))),
                              )),
                        ],
                        if (suggestions.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: suggestions
                                .map((s) => ActionChip(
                                      label: Text(s, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
                                      visualDensity: VisualDensity.compact,
                                      onPressed: () => _send(s),
                                    ))
                                .toList(),
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          if (_loading) const LinearProgressIndicator(),
          Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _ctrl,
                    onSubmitted: (_) => _send(),
                    decoration: InputDecoration(
                      hintText: 'Ask NearNest AI...',
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filled(
                  style: IconButton.styleFrom(backgroundColor: const Color(0xFF2563EB)),
                  icon: const Icon(Icons.send_rounded, color: Colors.white),
                  onPressed: () => _send(),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
