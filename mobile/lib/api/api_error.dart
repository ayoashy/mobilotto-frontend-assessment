import 'package:dio/dio.dart';

import '../util/naira.dart';

/// Every failure the UI can see, in one shape (same idea as the web's ApiError).
enum ApiErrorKind { http, offline, network, timeout }

class ApiError implements Exception {
  const ApiError({required this.kind, required this.code, this.status, this.retryAfterSeconds});

  final ApiErrorKind kind;
  final int? status;

  /// Contract codes ("insufficient_funds", "unavailable", …) or "offline" / "network" / "timeout".
  final String code;

  /// Seconds the server asked us to wait (429 Retry-After).
  final int? retryAfterSeconds;

  /// Could it have failed in transit, so sending the SAME request again
  /// (same Idempotency-Key) is the right move? 4xx answers are final.
  bool get isRetryable => kind != ApiErrorKind.http || (status ?? 0) >= 500;

  @override
  String toString() => 'ApiError($kind, $status, $code)';
}

/// Converts whatever dio threw into an ApiError.
ApiError toApiError(Object error, {bool offline = false}) {
  if (error is ApiError) return error;
  if (error is DioException) {
    final response = error.response;
    if (response != null) {
      final data = response.data;
      final code = data is Map && data['error'] is String
          ? data['error'] as String
          : (response.statusCode == 503 ? 'unavailable' : 'unknown');
      final retryAfter = int.tryParse(response.headers.value('retry-after') ?? '');
      return ApiError(
        kind: ApiErrorKind.http,
        status: response.statusCode,
        code: code,
        retryAfterSeconds: retryAfter != null && retryAfter > 0 ? retryAfter : null,
      );
    }
    if (offline) return const ApiError(kind: ApiErrorKind.offline, code: 'offline');
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return const ApiError(kind: ApiErrorKind.timeout, code: 'timeout');
      default:
        return const ApiError(kind: ApiErrorKind.network, code: 'network');
    }
  }
  return ApiError(kind: offline ? ApiErrorKind.offline : ApiErrorKind.network, code: offline ? 'offline' : 'unknown');
}

/// One clear sentence for the player. Same wording as the web app.
String errorMessage(ApiError e, {bool play = false}) {
  final safeRetry = play ? " Retrying won't charge you twice." : '';
  switch (e.code) {
    case 'insufficient_funds':
      return 'Not enough balance for this stake. Choose a smaller stake or top up your wallet.';
    case 'unauthorized':
      return "You've been signed out. Please sign in again.";
    case 'rate_limited':
      return e.retryAfterSeconds != null
          ? 'Too many requests. Please wait ${e.retryAfterSeconds}s and try again.'
          : 'Too many requests. Please wait a moment and try again.';
    case 'unavailable':
      return 'The service is temporarily down.$safeRetry';
    case 'offline':
      return "You're offline. Check your connection.$safeRetry";
    case 'network':
    case 'timeout':
      return "We couldn't reach Mobilotto. Check your connection.$safeRetry";
    case 'duplicate_play':
      return "That play conflicted with an earlier request. We've refreshed your balance. Please play again.";
    case 'invalid_stake':
      return "That stake isn't available. Please pick one of the stakes shown.";
    default:
      return (e.status ?? 0) >= 500 ? 'The service is temporarily down.$safeRetry' : 'Something went wrong. Please try again.';
  }
}

/// Extra sentence for 402: "Your balance is ₦150; this play needs ₦200."
String insufficientDetail(int balance, int stake) =>
    ' Your balance is ${formatNaira(balance)}; this play needs ${formatNaira(stake)}.';
