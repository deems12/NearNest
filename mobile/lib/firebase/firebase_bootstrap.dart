import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import '../firebase_options.dart';

/// Initializes Firebase for NearNest Android & iOS using FlutterFire options.
class FirebaseBootstrap {
  static bool initialized = false;

  static Future<void> initialize() async {
    try {
      await Firebase.initializeApp(
        options: DefaultFirebaseOptions.currentPlatform,
      );
      initialized = true;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('NearNest: Firebase initialization error ($e). Guest OSM mode remains available.');
      }
    }
  }
}
