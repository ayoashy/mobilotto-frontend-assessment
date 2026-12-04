import 'package:flutter_test/flutter_test.dart';
import 'package:mobilotto/ui/web_play_screen.dart';

void main() {
  final webApp = Uri.parse('http://10.0.2.2:3000');

  test('the WebView may only navigate within the web app origin', () {
    expect(isAllowedWebNavigation(Uri.parse('http://10.0.2.2:3000/play#token=x'), webApp), isTrue);
    expect(isAllowedWebNavigation(Uri.parse('http://10.0.2.2:3000/history'), webApp), isTrue);
    expect(isAllowedWebNavigation(Uri.parse('https://evil.example/play'), webApp), isFalse);
    expect(isAllowedWebNavigation(Uri.parse('http://10.0.2.2:4000/wallet'), webApp), isFalse); // other port
    expect(isAllowedWebNavigation(Uri.parse('https://10.0.2.2:3000/play'), webApp), isFalse); // other scheme
  });
}
