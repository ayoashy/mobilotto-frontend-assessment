import 'package:flutter/material.dart';

// Same palette as the web app (and the brief's design): red brand, dark wallet card.
class Brand {
  static const red = Color(0xFFE5322D);
  static const redDark = Color(0xFFFF4D47);
  static const wallet = Color(0xFF1F2A37);
  static const walletDark = Color(0xFF232F3D);
  static const win = Color(0xFF0F7B4A);
}

ThemeData buildTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final scheme = ColorScheme.fromSeed(
    seedColor: Brand.red,
    brightness: brightness,
    primary: dark ? Brand.redDark : Brand.red,
    surface: dark ? const Color(0xFF0F141A) : Colors.white,
  );
  return ThemeData(
    colorScheme: scheme,
    scaffoldBackgroundColor: scheme.surface,
    useMaterial3: true,
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(56),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, letterSpacing: 1.2),
      ),
    ),
  );
}

Color walletColor(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? Brand.walletDark : Brand.wallet;

const labelStyle = TextStyle(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 2);
