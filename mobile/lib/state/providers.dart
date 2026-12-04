import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/app_config.dart';
import '../api/lucky_box_api.dart';
import '../api/models.dart';
import 'pending_play_store.dart';

// The wiring. Tests replace any of these with ProviderScope(overrides: [...]).

final appConfigProvider = Provider<AppConfig>((ref) => AppConfig.fromEnvironment());

/// true while the device has a network connection.
final onlineProvider = StreamProvider<bool>((ref) async* {
  final connectivity = Connectivity();
  bool online(List<ConnectivityResult> r) => r.any((c) => c != ConnectivityResult.none);
  yield online(await connectivity.checkConnectivity());
  yield* connectivity.onConnectivityChanged.map(online);
});

bool isOnline(Ref ref) => ref.read(onlineProvider).value ?? true;

final apiProvider = Provider<LuckyBoxApi>((ref) {
  final config = ref.watch(appConfigProvider);
  return DioLuckyBoxApi(baseUrl: config.apiUrl, token: config.token, isOffline: () => !isOnline(ref));
});

final pendingPlayStoreProvider = Provider<PendingPlayStore>((ref) => SharedPrefsPendingPlayStore());

/// How the play is retried automatically on network errors / 503 (same key each time).
class RetryPolicy {
  const RetryPolicy({this.autoRetries = 2, this.delay = _backoff});
  final int autoRetries;
  final Duration Function(int attempt) delay;
  static Duration _backoff(int attempt) => Duration(seconds: attempt == 1 ? 2 : 4);
}

final retryPolicyProvider = Provider<RetryPolicy>((ref) => const RetryPolicy());

/// Stakes and multipliers from GET /games/lucky-box.
final gameProvider = FutureProvider<LuckyBoxConfig>((ref) => ref.watch(apiProvider).getLuckyBox());

/// The newest play from GET /plays, for the "Last play" card on first open.
final lastPlayProvider = FutureProvider<Play?>((ref) async {
  final page = await ref.watch(apiProvider).getPlays();
  return page.items.isEmpty ? null : page.items.first;
});
