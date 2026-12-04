import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobilotto/api/api_error.dart';
import 'package:mobilotto/api/models.dart';
import 'package:mobilotto/state/pending_play_store.dart';
import 'package:mobilotto/state/play_controller.dart';
import 'package:mobilotto/state/providers.dart';
import 'package:mobilotto/state/wallet_controller.dart';
import 'package:mobilotto/util/naira.dart';

import 'fake_api.dart';

ProviderContainer makeContainer(FakeApi api, {PendingPlayStore? store, int autoRetries = 0}) {
  final c = ProviderContainer(overrides: [
    apiProvider.overrideWithValue(api),
    pendingPlayStoreProvider.overrideWithValue(store ?? MemoryPendingPlayStore()),
    retryPolicyProvider.overrideWithValue(RetryPolicy(autoRetries: autoRetries, delay: (_) => Duration.zero)),
    onlineProvider.overrideWith((ref) => Stream.value(true)),
  ]);
  addTearDown(c.dispose);
  c.read(walletProvider); // start the wallet
  return c;
}

void main() {
  test('formatNaira matches the web: ₦2,500', () {
    expect(formatNaira(2500), '₦2,500');
    expect(formatNaira(1000000), '₦1,000,000');
    expect(formatNaira(0), '₦0');
  });

  test('the balance comes from the server balance_after, not from maths', () async {
    final api = FakeApi()..playAnswers.add(makePlay(balanceAfter: 9999)); // maths would say 3,300
    final c = makeContainer(api);
    await c.read(playControllerProvider.notifier).play(200);
    expect(c.read(walletProvider).wallet!.balance, 9999);
  });

  test('a double tap sends ONE request', () async {
    final api = FakeApi();
    final hold = Completer<Play>();
    api.playAnswers.add(hold);
    final c = makeContainer(api);
    final ctrl = c.read(playControllerProvider.notifier);
    final first = ctrl.play(200);
    final second = ctrl.play(200); // same frame, while the first is in flight
    hold.complete(makePlay());
    await Future.wait([first, second]);
    expect(api.playCalls, hasLength(1));
  });

  test('a retry after a network error reuses the key; the next deliberate play gets a new key', () async {
    final api = FakeApi()
      ..playAnswers.addAll([networkError, makePlay(id: 'a'), makePlay(id: 'b')]);
    final c = makeContainer(api);
    final ctrl = c.read(playControllerProvider.notifier);

    await ctrl.play(200);
    expect(c.read(playControllerProvider).unconfirmed?.stake, 200); // "Retry ₦200 play"
    await ctrl.play(200); // the retry
    await ctrl.play(200); // a new play

    final keys = api.playCalls.map((c) => c.key).toList();
    expect(keys[1], keys[0]);
    expect(keys[2], isNot(keys[0]));
  });

  test('automatic retries on 503 use the same key, and the player is charged once', () async {
    final api = FakeApi()..playAnswers.addAll([unavailable, unavailable, makePlay()]);
    final c = makeContainer(api, autoRetries: 2);
    await c.read(playControllerProvider.notifier).play(200);
    expect(api.playCalls.map((c) => c.key).toSet(), hasLength(1));
    expect(c.read(playControllerProvider).result?.playId, 'pl_1');
  });

  test('402 is final: nothing pending, next play gets a new key', () async {
    final api = FakeApi()..playAnswers.addAll([insufficientFunds, makePlay()]);
    final c = makeContainer(api);
    final ctrl = c.read(playControllerProvider.notifier);
    await ctrl.play(500);
    expect(c.read(playControllerProvider).pending, isNull);
    expect(c.read(playControllerProvider).error?.code, 'insufficient_funds');
    await ctrl.play(100);
    expect(api.playCalls[1].key, isNot(api.playCalls[0].key));
  });

  test('after the app is killed mid-play, the saved key is retried', () async {
    final store = MemoryPendingPlayStore(const PendingPlay(idempotencyKey: 'key-before-kill', stake: 500));
    final api = FakeApi();
    final c = makeContainer(api, store: store);
    c.read(playControllerProvider);
    await Future<void>.delayed(Duration.zero); // let it load from disk
    expect(c.read(playControllerProvider).unconfirmed?.idempotencyKey, 'key-before-kill');
    await c.read(playControllerProvider.notifier).play(500);
    expect(api.playCalls.single.key, 'key-before-kill');
    expect(store.value, isNull);
  });

  test('every contract error has a clear message', () {
    for (final code in ['unauthorized', 'insufficient_funds', 'duplicate_play', 'rate_limited', 'unavailable', 'offline', 'network']) {
      final msg = errorMessage(ApiError(kind: ApiErrorKind.http, status: 400, code: code));
      expect(msg, isNot(contains('Something went wrong')), reason: code);
    }
  });
}
