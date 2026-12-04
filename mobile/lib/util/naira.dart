import 'package:intl/intl.dart';

// Same format as the web app: whole Naira, thousands separators → ₦2,500.
final _naira = NumberFormat.currency(locale: 'en_US', symbol: '₦', decimalDigits: 0);

String formatNaira(int amount) => _naira.format(amount);
