import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'play_screen.dart';
import 'theme.dart';
import 'web_play_screen.dart';

class MobilottoApp extends StatelessWidget {
  const MobilottoApp({super.key, this.showWebTab});

  /// The WebView tab needs Android/iOS. Tests can switch it off.
  final bool? showWebTab;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Mobilotto · Lucky Box',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(Brightness.light),
      darkTheme: buildTheme(Brightness.dark),
      themeMode: ThemeMode.system,
      home: HomeShell(showWebTab: showWebTab ?? (!kIsWeb && (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS))),
    );
  }
}

/// Bottom tabs: the native Play screen, and (stretch goal A) the web Play
/// screen inside a WebView, talking to the app over a JavaScript bridge.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.showWebTab});
  final bool showWebTab;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tab = 0;

  /// The WebView (a whole browser engine) is only created the first time the
  /// player opens the Web tab, so the app's first load stays fast on a cheap phone.
  bool _webOpened = false;

  @override
  Widget build(BuildContext context) {
    if (!widget.showWebTab) return const PlayScreen();
    return Scaffold(
      body: IndexedStack(index: _tab, children: [
        const PlayScreen(),
        _webOpened ? const WebPlayScreen() : const SizedBox.shrink(),
      ]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() {
          _tab = i;
          if (i == 1) _webOpened = true;
        }),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.casino_outlined), selectedIcon: Icon(Icons.casino), label: 'Play'),
          NavigationDestination(icon: Icon(Icons.public_outlined), selectedIcon: Icon(Icons.public), label: 'Web'),
        ],
      ),
    );
  }
}
