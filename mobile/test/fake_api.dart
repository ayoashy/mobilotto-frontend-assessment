import 'dart:async';
import 'dart:collection';

import 'package:mobilotto/api/api_error.dart';
import 'package:mobilotto/api/lucky_box_api.dart';
import 'package:mobilotto/api/models.dart';

/// A fake server. Each test queues what the play endpoint should answer.
class FakeApi implements LuckyBoxApi {
  FakeApi({this.balance = 2500});

  int balance;
  final playCalls = <({int stake, String key})>[];

  /// Answers for the next plays: a Play, an ApiError, or a `Completer<Play>` (to hold a play "in flight").
  final playAnswers = Queue<Object>();

  @override
  Future<Wallet> getWallet() async => Wallet(balance: balance);

  @override
  Future<LuckyBoxConfig> getLuckyBox() async => const LuckyBoxConfig(stakes: [100, 200, 500], multipliers: [2, 5, 20]);

  @override
  Future<PlaysPage> getPlays({String? cursor}) async => const PlaysPage(items: [], nextCursor: null);

  @override
  Future<Play> play({required int stake, required String idempotencyKey}) async {
    playCalls.add((stake: stake, key: idempotencyKey));
    final answer = playAnswers.isEmpty ? makePlay(stake: stake, balanceAfter: balance - stake) : playAnswers.removeFirst();
    if (answer is Completer<Play>) {
      final play = await answer.future;
      balance = play.balanceAfter; // the "server" now holds the new balance
      return play;
    }
    if (answer is ApiError) throw answer;
    final play = answer as Play;
    balance = play.balanceAfter;
    return play;
  }
}

Play makePlay({String id = 'pl_1', int stake = 200, int multiplier = 5, int? payout, int balanceAfter = 3300}) => Play(
      playId: id,
      stake: stake,
      outcome: multiplier > 0 ? 'win' : 'lose',
      multiplier: multiplier,
      payout: payout ?? stake * multiplier,
      balanceAfter: balanceAfter,
      playedAt: DateTime.utc(2026, 11, 15, 10, 42),
    );

const networkError = ApiError(kind: ApiErrorKind.network, code: 'network');
const unavailable = ApiError(kind: ApiErrorKind.http, status: 503, code: 'unavailable');
const insufficientFunds = ApiError(kind: ApiErrorKind.http, status: 402, code: 'insufficient_funds');
