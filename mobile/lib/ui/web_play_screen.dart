import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../state/providers.dart';
import '../state/wallet_controller.dart';
import '../util/naira.dart';
import 'theme.dart';

/// Only the web app's own origin may load in the WebView.
bool isAllowedWebNavigation(Uri target, Uri webApp) =>
    target.scheme == webApp.scheme && target.host == webApp.host && target.port == webApp.port;

/// Stretch goal A: the web Play screen inside the app.
///
/// App → web: the token goes in the URL fragment (/play#token=…). The web app
///            adopts it before rendering and strips it from the address bar.
/// Web → app: after each confirmed play the web posts
///            {"type":"play","play":{…}} to the "MobilottoApp" JavaScript
///            channel. The app treats it as a HINT only: it re-reads the
///            balance and last play from the server. It never shows money that
///            arrived over the bridge, because any script running in the
///            WebView can post to the channel ("the screen never lies").
/// Navigation is limited to the web app's own origin, so no other site can be
/// loaded into a WebView that holds the token and the channel.
class WebPlayScreen extends ConsumerStatefulWidget {
  const WebPlayScreen({super.key});

  @override
  ConsumerState<WebPlayScreen> createState() => _WebPlayScreenState();
}

class _WebPlayScreenState extends ConsumerState<WebPlayScreen> {
  late final WebViewController _web;
  bool _loading = true;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    final config = ref.read(appConfigProvider);
    final webApp = Uri.parse(config.webUrl);
    _web = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..addJavaScriptChannel('MobilottoApp', onMessageReceived: (message) => _onBridgeMessage(message.message))
      ..setNavigationDelegate(NavigationDelegate(
        onNavigationRequest: (request) => isAllowedWebNavigation(Uri.parse(request.url), webApp)
            ? NavigationDecision.navigate
            : NavigationDecision.prevent,
        onPageFinished: (_) => setState(() => _loading = false),
        onWebResourceError: (e) {
          if (e.isForMainFrame ?? true) setState(() => _loadError = e.description);
        },
      ))
      ..loadRequest(Uri.parse('${config.webUrl}/play#token=${Uri.encodeComponent(config.token)}'));
  }

  Future<void> _onBridgeMessage(String raw) async {
    try {
      final msg = jsonDecode(raw) as Map<String, dynamic>;
      if (msg['type'] != 'play') return;
    } catch (_) {
      return; // Ignore anything that isn't our message shape.
    }
    // A hint, not a source of truth: fetch the real balance and last play.
    ref.invalidate(lastPlayProvider);
    await ref.read(walletProvider.notifier).refresh();
    if (!mounted) return;
    final balance = ref.read(walletProvider).wallet?.balance;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      duration: const Duration(seconds: 2),
      content: Text(balance == null
          ? 'Played on the web. Refreshing your balance…'
          : 'Played on the web. Balance from the server: ${formatNaira(balance)}'),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final balance = ref.watch(walletProvider).wallet?.balance;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Web Play (WebView)', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(tooltip: 'Reload', icon: const Icon(Icons.refresh), onPressed: () {
            setState(() {
              _loading = true;
              _loadError = null;
            });
            _web.reload();
          }),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(36),
          child: Container(
            width: double.infinity,
            color: walletColor(context),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Text(
              'Native app balance: ${balance == null ? '…' : formatNaira(balance)}  (re-read from the server after each web play)',
              key: const Key('native-balance'),
              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
            ),
          ),
        ),
      ),
      body: _loadError != null
          ? Padding(
              padding: const EdgeInsets.all(24),
              child: Text("Couldn't open the web app ($_loadError). Is it running? Start it with: npm run dev"),
            )
          : Stack(children: [
              WebViewWidget(controller: _web),
              if (_loading) const LinearProgressIndicator(),
            ]),
    );
  }
}
