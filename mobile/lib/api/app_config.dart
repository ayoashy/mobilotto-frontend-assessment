import 'package:flutter/foundation.dart';

/// Where the mock lives and which token to use (sign-in is skipped, as the
/// brief allows: "start with a token from your mock").
///
/// Override any of these at launch:
///   flutter run --dart-define=API_URL=http://192.168.1.20:4000 --dart-define=API_TOKEN=tok_demo
class AppConfig {
  const AppConfig({required this.apiUrl, required this.webUrl, required this.token});

  final String apiUrl;
  final String webUrl; // the Next.js app, for the "Web" tab (WebView + JS bridge)
  final String token;

  factory AppConfig.fromEnvironment() {
    // The Android emulator reaches the Mac at 10.0.2.2; Chrome/desktop use localhost.
    final host = (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) ? '10.0.2.2' : 'localhost';
    const api = String.fromEnvironment('API_URL');
    const web = String.fromEnvironment('WEB_URL');
    const token = String.fromEnvironment('API_TOKEN', defaultValue: 'tok_demo');
    return AppConfig(
      apiUrl: api.isNotEmpty ? api : 'http://$host:4000',
      webUrl: web.isNotEmpty ? web : 'http://$host:3000',
      token: token,
    );
  }
}
