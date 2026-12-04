import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../api/api_error.dart';
import '../api/models.dart';
import 'pending_play_store.dart';
import 'providers.dart';
import 'wallet_controller.dart';

class PlayState {
  const PlayState({
    this.playing = false,
    this.retryCount = 0,
    this.pending,
    this.result,
    this.error,
    this.cooldownUntil,
  });

  final bool playing;

  /// Automatic retries so far for the current tap.
  final int retryCount;

  /// A play we sent but never got a clear answer for.
  final PendingPlay? pending;

  /// The result of a play made in this session (animates in).
  final Play? result;
  final ApiError? error;

  /// 429: Play is blocked until then.
  final DateTime? cooldownUntil;

  /// The play to offer as "Retry ₦200 play" (only when nothing is in flight).
  PendingPlay? get unconfirmed => playing ? null : pending;
}

/// "One tap is one play." Same rules as the web app's usePlay:
/// 1. a deliberate tap creates a NEW Idempotency-Key, saved to disk BEFORE sending
/// 2. taps while a play is in flight are ignored
/// 3. network errors / timeouts / 503 are retried automatically with the SAME key;
///    if those fail too, the next tap retries the same key ("Retry ₦200 play")
/// 4. final answers (402, 409, 400, 401) clear the pending play
/// 5. the balance comes from the server's balance_after, then GET /wallet confirms
class PlayController extends Notifier<PlayState> {
  static const _uuid = Uuid();
  bool _inFlight = false;

  @override
  PlayState build() {
    // Restore an unconfirmed play left behind if the app was killed mid-play.
    Future.microtask(() async {
      final saved = await ref.read(pendingPlayStoreProvider).load();
      if (saved != null && ref.mounted && !state.playing) state = PlayState(pending: saved);
    });
    return const PlayState();
  }

  Future<void> play(int stake) async {
    if (_inFlight) return; // double-tap guard (synchronous, before any await)
    _inFlight = true;

    final store = ref.read(pendingPlayStoreProvider);
    final wallet = ref.read(walletProvider.notifier);
    final previous = state.pending;
    final attempt = previous != null && previous.stake == stake
        ? previous // retry of an unconfirmed play → same key
        : PendingPlay(idempotencyKey: _uuid.v4(), stake: stake); // a new play → new key

    state = PlayState(playing: true, pending: attempt, result: state.result);
    wallet.pausePolling();
    try {
      await store.save(attempt);
      final play = await _sendWithRetries(attempt);
      await store.save(null);
      if (!ref.mounted) return;
      state = PlayState(result: play);
      wallet.setFromServer(play.balanceAfter); // the server's number, never our maths
      ref.invalidate(lastPlayProvider);
      wallet.refresh(); // confirm with GET /wallet
    } on ApiError catch (e) {
      final keep = e.isRetryable;
      if (!keep) await store.save(null);
      if (!ref.mounted) return;
      state = PlayState(
        pending: keep ? attempt : null,
        result: state.result,
        error: e,
        cooldownUntil: e.code == 'rate_limited' ? DateTime.now().add(Duration(seconds: e.retryAfterSeconds ?? 5)) : null,
      );
      // The play may or may not have happened (e.g. a 503 after the server
      // recorded it): re-read the truth.
      wallet.refresh();
      ref.invalidate(lastPlayProvider);
    } finally {
      _inFlight = false;
      wallet.resumePolling();
    }
  }

  Future<Play> _sendWithRetries(PendingPlay attempt) async {
    final policy = ref.read(retryPolicyProvider);
    final api = ref.read(apiProvider);
    for (var n = 0;; n++) {
      try {
        return await api.play(stake: attempt.stake, idempotencyKey: attempt.idempotencyKey);
      } on ApiError catch (e) {
        final retry = n < policy.autoRetries && e.isRetryable && e.kind != ApiErrorKind.offline;
        if (!retry) rethrow;
        state = PlayState(playing: true, pending: attempt, retryCount: n + 1, result: state.result);
        await Future<void>.delayed(policy.delay(n + 1));
        if (!ref.mounted) rethrow;
      }
    }
  }

  /// The player gives up on an unconfirmed play: forget it and re-read the truth.
  Future<void> discardPending() async {
    await ref.read(pendingPlayStoreProvider).save(null);
    state = PlayState(result: state.result);
    ref.read(walletProvider.notifier).refresh();
    ref.invalidate(lastPlayProvider);
  }

  void clearCooldown() {
    if (state.cooldownUntil != null) {
      state = PlayState(pending: state.pending, result: state.result, error: state.error);
    }
  }
}

final playControllerProvider = NotifierProvider<PlayController, PlayState>(PlayController.new);
