import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/api_error.dart';
import '../api/models.dart';
import '../state/play_controller.dart';
import '../state/providers.dart';
import '../state/wallet_controller.dart';
import '../util/naira.dart';
import 'theme.dart';

/// The Play screen: balance, stakes, Play button, last result.
/// Pull down to refresh the balance; it also refreshes when the app returns
/// to the foreground (like the web refetching on window focus).
class PlayScreen extends ConsumerStatefulWidget {
  const PlayScreen({super.key});

  @override
  ConsumerState<PlayScreen> createState() => _PlayScreenState();
}

class _PlayScreenState extends ConsumerState<PlayScreen> {
  late final AppLifecycleListener _lifecycle;
  int? _selectedStake;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: () => ref.read(walletProvider.notifier).refresh());
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final game = ref.watch(gameProvider);
    final wallet = ref.watch(walletProvider);
    final online = ref.watch(onlineProvider).value ?? true;

    // A 401 anywhere means the token is no good: say so plainly.
    if (wallet.error?.code == 'unauthorized') return const _SignedOut();

    return Scaffold(
      appBar: AppBar(
        title: const _Logo(),
        centerTitle: false,
        scrolledUnderElevation: 0,
      ),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(lastPlayProvider);
            await ref.read(walletProvider.notifier).refresh();
          },
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
            children: [
              if (!online) const _OfflineBanner(),
              const WalletCard(),
              const SizedBox(height: 20),
              game.when(
                data: (config) => _PlayPanel(
                  config: config,
                  online: online,
                  selected: _selectedStake ?? config.stakes[config.stakes.length ~/ 2],
                  onSelect: (s) => setState(() => _selectedStake = s),
                ),
                loading: () => const Padding(
                  padding: EdgeInsets.all(32),
                  child: Center(child: CircularProgressIndicator()),
                ),
                error: (e, _) => _Notice(
                  message: "Couldn't load Lucky Box. ${errorMessage(toApiError(e))}",
                  action: TextButton(onPressed: () => ref.invalidate(gameProvider), child: const Text('Try again')),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Logo extends StatelessWidget {
  const _Logo();

  @override
  Widget build(BuildContext context) {
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Container(
        width: 28,
        height: 28,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: Theme.of(context).colorScheme.primary, borderRadius: BorderRadius.circular(6)),
        child: const Text('M', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
      ),
      const SizedBox(width: 8),
      const Text('Mobilotto', style: TextStyle(fontWeight: FontWeight.w800)),
    ]);
  }
}

class _OfflineBanner extends StatelessWidget {
  const _OfflineBanner();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(color: walletColor(context), borderRadius: BorderRadius.circular(10)),
      child: const Text(
        "You're offline. Your balance may be out of date and plays are paused.",
        textAlign: TextAlign.center,
        style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
      ),
    );
  }
}

/// The balance, exactly as the server last reported it.
class WalletCard extends ConsumerWidget {
  const WalletCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(walletProvider);
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: walletColor(context), borderRadius: BorderRadius.circular(18)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Text('WALLET BALANCE', style: TextStyle(color: Color(0xFFFF8A85), fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 2)),
          const Spacer(),
          if (s.loading && s.wallet != null)
            const Text('Updating…', style: TextStyle(color: Colors.white70, fontSize: 12)),
        ]),
        const SizedBox(height: 8),
        if (s.wallet != null)
          Semantics(
            liveRegion: true,
            label: 'Wallet balance ${formatNaira(s.wallet!.balance)}',
            child: ExcludeSemantics(
              child: Text(
                formatNaira(s.wallet!.balance),
                key: const Key('balance'),
                style: const TextStyle(color: Colors.white, fontSize: 36, fontWeight: FontWeight.w800),
              ),
            ),
          )
        else if (s.error != null)
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(errorMessage(s.error!), style: const TextStyle(color: Colors.white)),
            TextButton(
              onPressed: () => ref.read(walletProvider.notifier).refresh(),
              child: const Text('Try again', style: TextStyle(color: Colors.white)),
            ),
          ])
        else
          const SizedBox(height: 44, child: Align(alignment: Alignment.centerLeft, child: CircularProgressIndicator(color: Colors.white))),
        // Had a balance, but the latest refresh failed: say so, never pretend it's current.
        if (s.wallet != null && s.error != null)
          const Padding(
            padding: EdgeInsets.only(top: 4),
            child: Text("Couldn't refresh just now. Showing the last balance we received.",
                style: TextStyle(color: Colors.white70, fontSize: 12)),
          ),
      ]),
    );
  }
}

class _PlayPanel extends ConsumerStatefulWidget {
  const _PlayPanel({required this.config, required this.online, required this.selected, required this.onSelect});

  final LuckyBoxConfig config;
  final bool online;
  final int selected;
  final ValueChanged<int> onSelect;

  @override
  ConsumerState<_PlayPanel> createState() => _PlayPanelState();
}

class _PlayPanelState extends ConsumerState<_PlayPanel> {
  Timer? _tick;

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  /// 429: repaint once a second until the cooldown is over.
  void _watchCooldown(DateTime? until) {
    if (until == null || !until.isAfter(DateTime.now())) {
      _tick?.cancel();
      _tick = null;
      return;
    }
    _tick ??= Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (!until.isAfter(DateTime.now())) {
        _tick?.cancel();
        _tick = null;
        ref.read(playControllerProvider.notifier).clearCooldown();
      }
      setState(() {});
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(playControllerProvider);
    final wallet = ref.watch(walletProvider).wallet;
    final lastPlay = ref.watch(lastPlayProvider).value;
    final controller = ref.read(playControllerProvider.notifier);
    _watchCooldown(s.cooldownUntil);

    final unconfirmed = s.unconfirmed;
    final stake = unconfirmed?.stake ?? widget.selected;
    final cooldown = s.cooldownUntil == null ? 0 : (s.cooldownUntil!.difference(DateTime.now()).inMilliseconds / 1000).ceil().clamp(0, 999);
    final blocked = s.playing || !widget.online || cooldown > 0;

    final label = s.playing
        ? (s.retryCount > 0 ? 'Still trying… (retry ${s.retryCount})' : 'Playing…')
        : cooldown > 0
            ? 'Wait ${cooldown}s'
            : unconfirmed != null
                ? 'Retry ${formatNaira(unconfirmed.stake)} play'
                : 'Play ${formatNaira(stake)}';

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Text('CHOOSE A STAKE', style: labelStyle),
      const SizedBox(height: 8),
      _StakePicker(
        stakes: widget.config.stakes,
        selected: stake,
        // Locked while a play is unconfirmed: the retry must be the SAME request.
        enabled: !s.playing && unconfirmed == null,
        onSelect: widget.onSelect,
      ),
      const SizedBox(height: 16),
      FilledButton(
        key: const Key('play-button'),
        onPressed: blocked ? null : () => controller.play(stake),
        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          if (s.playing) ...[
            // The button is disabled (grey) while playing, so the spinner uses the
            // disabled text colour, not white, to stay visible.
            SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2, color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6)),
            ),
            const SizedBox(width: 10),
          ],
          Flexible(child: Text(label.toUpperCase(), overflow: TextOverflow.ellipsis)),
        ]),
      ),
      const SizedBox(height: 16),
      if (unconfirmed != null)
        _Notice(
          tone: _Tone.warn,
          message: '${s.error != null ? '${errorMessage(s.error!, play: true)} ' : "Your last play wasn't confirmed. "}'
              'Tap Retry to finish your ${formatNaira(unconfirmed.stake)} play. If it already went through, '
              "you'll see that result and won't be charged again.",
          action: OutlinedButton(onPressed: controller.discardPending, child: const Text('Cancel this play')),
        )
      else if (s.error != null && !s.playing)
        _Notice(
          message: errorMessage(s.error!, play: true) +
              (s.error!.code == 'insufficient_funds' && wallet != null ? insufficientDetail(wallet.balance, stake) : ''),
        ),
      if (unconfirmed != null || (s.error != null && !s.playing)) const SizedBox(height: 16),
      ResultCard(playing: s.playing, justPlayed: s.result, lastPlay: lastPlay),
      const SizedBox(height: 12),
      Text(
        'Payouts: ${widget.config.multipliers.map((m) => '$m×').join(' · ')} your stake. Results are decided by the server.',
        textAlign: TextAlign.center,
        style: Theme.of(context).textTheme.bodySmall,
      ),
    ]);
  }
}

class _StakePicker extends StatelessWidget {
  const _StakePicker({required this.stakes, required this.selected, required this.enabled, required this.onSelect});

  final List<int> stakes;
  final int selected;
  final bool enabled;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Row(children: [
      for (final (i, stake) in stakes.indexed) ...[
        if (i > 0) const SizedBox(width: 8),
        Expanded(
          child: Semantics(
            inMutuallyExclusiveGroup: true,
            checked: stake == selected,
            button: true,
            label: 'Stake ${formatNaira(stake)}',
            child: Opacity(
              opacity: enabled ? 1 : 0.6,
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: enabled ? () => onSelect(stake) : null,
                child: Container(
                  height: 52,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: stake == selected ? scheme.primary.withValues(alpha: 0.12) : null,
                    border: Border.all(color: stake == selected ? scheme.primary : scheme.outlineVariant, width: 1.5),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: ExcludeSemantics(
                    child: Text(
                      formatNaira(stake),
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: stake == selected ? scheme.primary : null),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    ]);
  }
}

enum _Tone { error, warn }

class _Notice extends StatelessWidget {
  const _Notice({required this.message, this.action, this.tone = _Tone.error});

  final String message;
  final Widget? action;
  final _Tone tone;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final color = tone == _Tone.error ? scheme.errorContainer : scheme.tertiaryContainer;
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(12)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(message),
          if (action != null) ...[const SizedBox(height: 8), action!],
        ]),
      ),
    );
  }
}

/// Three boxes: they wobble while the play is in flight, then the middle one
/// opens and the result pops in. Skipped when the OS asks for less motion
/// (MediaQuery.disableAnimations, e.g. Android "Remove animations").
class ResultCard extends StatelessWidget {
  const ResultCard({super.key, required this.playing, required this.justPlayed, required this.lastPlay});

  final bool playing;
  final Play? justPlayed;
  final Play? lastPlay;

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.of(context).disableAnimations;
    final shown = justPlayed ?? lastPlay;
    final scheme = Theme.of(context).colorScheme;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        border: Border.all(color: scheme.outlineVariant),
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (playing || justPlayed != null)
          _Boxes(key: ValueKey(playing ? 'playing' : justPlayed!.playId), play: playing ? null : justPlayed, animate: !reduceMotion),
        const Text('LAST PLAY', style: labelStyle),
        const SizedBox(height: 4),
        AnimatedSwitcher(
          duration: reduceMotion ? Duration.zero : const Duration(milliseconds: 350),
          transitionBuilder: (child, a) => ScaleTransition(scale: Tween(begin: 0.9, end: 1.0).animate(a), child: FadeTransition(opacity: a, child: child)),
          child: Semantics(
            key: ValueKey(playing ? 'playing' : shown?.playId ?? 'none'),
            liveRegion: true,
            child: playing
                ? const Text('Opening your boxes…', style: TextStyle(fontWeight: FontWeight.w700))
                : shown == null
                    ? const Text('Your first result will show here.')
                    : Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(shown.isWin ? 'Win · ${formatNaira(shown.payout)}' : 'No win this time',
                                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                            Text('Stake ${formatNaira(shown.stake)} · balance after ${formatNaira(shown.balanceAfter)}',
                                style: Theme.of(context).textTheme.bodySmall),
                          ]),
                        ),
                        Text('${shown.multiplier}×',
                            style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: shown.isWin ? scheme.primary : scheme.outline)),
                      ]),
          ),
        ),
      ]),
    );
  }
}

class _Boxes extends StatefulWidget {
  const _Boxes({super.key, required this.play, required this.animate});

  final Play? play; // null = still playing (wobble)
  final bool animate;

  @override
  State<_Boxes> createState() => _BoxesState();
}

class _BoxesState extends State<_Boxes> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 500));

  @override
  void initState() {
    super.initState();
    if (!widget.animate) {
      _c.value = 1;
    } else if (widget.play == null) {
      _c.repeat(reverse: true);
    } else {
      _c.forward();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).colorScheme.primary;
    final grey = Theme.of(context).colorScheme.outline.withValues(alpha: 0.5);
    return ExcludeSemantics(
      child: Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: AnimatedBuilder(
          animation: _c,
          builder: (context, _) => Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (var i = 0; i < 3; i++)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                child: Transform.rotate(
                  angle: widget.play == null && widget.animate ? math.sin((_c.value + i * 0.3) * math.pi * 2) * 0.1 : 0,
                  child: Column(children: [
                    Transform.translate(
                      offset: Offset(0, i == 1 && widget.play != null ? -10 * _c.value : 0),
                      child: Transform.rotate(
                        angle: i == 1 && widget.play != null ? -0.3 * _c.value : 0,
                        alignment: Alignment.bottomLeft,
                        child: Container(width: 54, height: 10, decoration: BoxDecoration(color: i == 1 ? brand : grey, borderRadius: BorderRadius.circular(3))),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Container(
                      width: 46,
                      height: 40,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: i == 1 ? brand.withValues(alpha: 0.85) : grey,
                        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(6)),
                      ),
                      child: i == 1 && widget.play != null
                          ? Opacity(
                              opacity: _c.value,
                              child: Text(widget.play!.isWin ? '${widget.play!.multiplier}×' : '–',
                                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                            )
                          : null,
                    ),
                  ]),
                ),
              ),
          ]),
        ),
      ),
    );
  }
}

class _SignedOut extends ConsumerWidget {
  const _SignedOut();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Signed out', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            const Text("Your session ended (the mock may have restarted). Start the mock again, then tap Try again."),
            const SizedBox(height: 16),
            FilledButton(onPressed: () => ref.read(walletProvider.notifier).refresh(), child: const Text('TRY AGAIN')),
          ]),
        ),
      ),
    );
  }
}
