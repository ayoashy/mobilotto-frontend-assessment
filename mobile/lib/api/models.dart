// Typed shapes of the API contract (same contract as the web app).

class Wallet {
  const Wallet({required this.balance, this.currency = 'NGN'});

  final int balance; // whole Naira
  final String currency;

  factory Wallet.fromJson(Map<String, dynamic> json) =>
      Wallet(balance: json['balance'] as int, currency: json['currency'] as String? ?? 'NGN');
}

class LuckyBoxConfig {
  const LuckyBoxConfig({required this.stakes, required this.multipliers});

  final List<int> stakes;
  final List<int> multipliers;

  factory LuckyBoxConfig.fromJson(Map<String, dynamic> json) => LuckyBoxConfig(
        stakes: (json['stakes'] as List).cast<int>(),
        multipliers: (json['multipliers'] as List).cast<int>(),
      );
}

class Play {
  const Play({
    required this.playId,
    required this.stake,
    required this.outcome,
    required this.multiplier,
    required this.payout,
    required this.balanceAfter,
    required this.playedAt,
  });

  final String playId;
  final int stake;
  final String outcome; // "win" | "lose"
  final int multiplier;
  final int payout;
  final int balanceAfter;
  final DateTime playedAt;

  bool get isWin => outcome == 'win';

  factory Play.fromJson(Map<String, dynamic> json) => Play(
        playId: json['play_id'] as String,
        stake: json['stake'] as int,
        outcome: json['outcome'] as String,
        multiplier: json['multiplier'] as int,
        payout: json['payout'] as int,
        balanceAfter: json['balance_after'] as int,
        playedAt: DateTime.parse(json['played_at'] as String),
      );
}

class PlaysPage {
  const PlaysPage({required this.items, required this.nextCursor});

  final List<Play> items;
  final String? nextCursor;

  factory PlaysPage.fromJson(Map<String, dynamic> json) => PlaysPage(
        items: (json['items'] as List).map((e) => Play.fromJson(e as Map<String, dynamic>)).toList(),
        nextCursor: json['next_cursor'] as String?,
      );
}
