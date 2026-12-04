import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/api_error.dart';
import '../api/models.dart';
import 'providers.dart';

/// What the balance card shows. `wallet` is ALWAYS a server answer; on a failed
/// refresh we keep the last one and set `error`, never a guess.
class WalletState {
  const WalletState({this.wallet, this.loading = false, this.error});

  final Wallet? wallet;
  final bool loading;
  final ApiError? error;
}

/// The balance, from the server only:
/// - fetched on start, on pull-to-refresh, when the app comes back to the
///   foreground, and every 30 s
/// - polling pauses while a play is in flight
/// - every fetch has a generation number; a fetch that started BEFORE a newer
///   server balance arrived is ignored when it lands (no stale overwrite)
class WalletController extends Notifier<WalletState> {
  static const pollEvery = Duration(seconds: 30);

  Timer? _poll;
  int _generation = 0;
  bool _paused = false;

  @override
  WalletState build() {
    ref.onDispose(() => _poll?.cancel());
    _poll = Timer.periodic(pollEvery, (_) {
      if (!_paused) refresh();
    });
    Future.microtask(refresh);
    return const WalletState(loading: true);
  }

  Future<void> refresh() async {
    final generation = ++_generation;
    state = WalletState(wallet: state.wallet, loading: true, error: null);
    try {
      final wallet = await ref.read(apiProvider).getWallet();
      if (!ref.mounted || generation != _generation) return; // a newer answer already won
      state = WalletState(wallet: wallet);
    } on ApiError catch (e) {
      if (!ref.mounted || generation != _generation) return;
      state = WalletState(wallet: state.wallet, error: e);
    }
  }

  /// A play answered with balance_after: use the server's number and make any
  /// older in-flight fetch irrelevant.
  void setFromServer(int balance) {
    _generation++;
    state = WalletState(wallet: Wallet(balance: balance));
  }

  void pausePolling() => _paused = true;
  void resumePolling() => _paused = false;
}

final walletProvider = NotifierProvider<WalletController, WalletState>(WalletController.new);
