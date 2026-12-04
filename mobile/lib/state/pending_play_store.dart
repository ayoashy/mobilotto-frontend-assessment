import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// A play we sent but never got a clear answer for (same idea as the web).
class PendingPlay {
  const PendingPlay({required this.idempotencyKey, required this.stake});

  final String idempotencyKey;
  final int stake;

  Map<String, dynamic> toJson() => {'idempotencyKey': idempotencyKey, 'stake': stake};

  static PendingPlay? tryParse(String? raw) {
    if (raw == null) return null;
    try {
      final m = jsonDecode(raw) as Map<String, dynamic>;
      return PendingPlay(idempotencyKey: m['idempotencyKey'] as String, stake: m['stake'] as int);
    } catch (_) {
      return null; // corrupted: treat as none
    }
  }
}

/// Keeps the pending play on disk, so if Android kills the app mid-play the
/// next tap still retries with the same Idempotency-Key.
abstract interface class PendingPlayStore {
  Future<PendingPlay?> load();
  Future<void> save(PendingPlay? play);
}

class SharedPrefsPendingPlayStore implements PendingPlayStore {
  static const _key = 'mobilotto.pending-play';

  @override
  Future<PendingPlay?> load() async => PendingPlay.tryParse((await SharedPreferences.getInstance()).getString(_key));

  @override
  Future<void> save(PendingPlay? play) async {
    final prefs = await SharedPreferences.getInstance();
    if (play == null) {
      await prefs.remove(_key);
    } else {
      await prefs.setString(_key, jsonEncode(play.toJson()));
    }
  }
}

/// For tests.
class MemoryPendingPlayStore implements PendingPlayStore {
  MemoryPendingPlayStore([this.value]);
  PendingPlay? value;

  @override
  Future<PendingPlay?> load() async => value;

  @override
  Future<void> save(PendingPlay? play) async => value = play;
}
