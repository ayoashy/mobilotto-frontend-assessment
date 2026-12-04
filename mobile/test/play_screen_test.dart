import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobilotto/api/models.dart';
import 'package:mobilotto/state/pending_play_store.dart';
import 'package:mobilotto/state/providers.dart';
import 'package:mobilotto/ui/app.dart';

import 'fake_api.dart';

Future<FakeApi> pumpApp(WidgetTester tester, {FakeApi? api, bool online = true}) async {
  final fake = api ?? FakeApi();
  await tester.pumpWidget(ProviderScope(
    overrides: [
      apiProvider.overrideWithValue(fake),
      pendingPlayStoreProvider.overrideWithValue(MemoryPendingPlayStore()),
      retryPolicyProvider.overrideWithValue(const RetryPolicy(autoRetries: 0)),
      onlineProvider.overrideWith((ref) => Stream.value(online)),
    ],
    child: const MobilottoApp(showWebTab: false),
  ));
  await tester.pumpAndSettle();
  return fake;
}

Finder playButton() => find.byKey(const Key('play-button'));

void main() {
  testWidgets('shows the server balance, the stakes and Play ₦200 by default', (tester) async {
    await pumpApp(tester);
    expect(find.byKey(const Key('balance')), findsOneWidget);
    expect(find.text('₦2,500'), findsOneWidget);
    expect(find.text('₦100'), findsOneWidget);
    expect(find.text('₦500'), findsOneWidget);
    expect(find.text('PLAY ₦200'), findsOneWidget);
  });

  testWidgets('one tap is one play: Play is disabled while in flight, then the result and new balance show', (tester) async {
    final api = FakeApi();
    final hold = Completer<Play>();
    api.playAnswers.add(hold);
    await pumpApp(tester, api: api);

    await tester.tap(playButton());
    await tester.pump();
    expect(find.text('PLAYING…'), findsOneWidget);
    expect(tester.widget<FilledButton>(playButton()).onPressed, isNull); // disabled
    await tester.tap(playButton(), warnIfMissed: false);

    hold.complete(makePlay(balanceAfter: 3300));
    await tester.pumpAndSettle();
    expect(api.playCalls, hasLength(1));
    expect(find.text('₦3,300'), findsOneWidget);
    expect(find.text('Win · ₦1,000'), findsOneWidget);
  });

  testWidgets('network error → "Retry ₦200 play" with the same key, and a clear message', (tester) async {
    final api = FakeApi()..playAnswers.addAll([networkError, makePlay()]);
    await pumpApp(tester, api: api);

    await tester.tap(playButton());
    await tester.pumpAndSettle();
    expect(find.text('RETRY ₦200 PLAY'), findsOneWidget);
    expect(find.textContaining("won't be charged again"), findsOneWidget);

    await tester.tap(playButton());
    await tester.pumpAndSettle();
    expect(api.playCalls[1].key, api.playCalls[0].key);
    expect(find.text('PLAY ₦200'), findsOneWidget);
  });

  testWidgets('402: says not enough balance, with the numbers', (tester) async {
    final api = FakeApi(balance: 150)..playAnswers.add(insufficientFunds);
    await pumpApp(tester, api: api);
    await tester.tap(playButton());
    await tester.pumpAndSettle();
    expect(find.textContaining('Not enough balance'), findsOneWidget);
    expect(find.textContaining('Your balance is ₦150; this play needs ₦200.'), findsOneWidget);
  });

  testWidgets('offline: banner shown and Play disabled', (tester) async {
    await pumpApp(tester, online: false);
    expect(find.textContaining("You're offline"), findsOneWidget);
    expect(tester.widget<FilledButton>(playButton()).onPressed, isNull);
  });
}
