import 'package:dio/dio.dart';

import 'api_error.dart';
import 'models.dart';

/// The API the app needs. Widgets and state never touch dio directly; tests
/// replace this with a fake.
abstract interface class LuckyBoxApi {
  Future<Wallet> getWallet();
  Future<LuckyBoxConfig> getLuckyBox();

  /// A NEW key for each deliberate play, the SAME key when retrying it.
  Future<Play> play({required int stake, required String idempotencyKey});
  Future<PlaysPage> getPlays({String? cursor});
}

/// dio is Flutter's axios: one instance, interceptors, timeouts.
class DioLuckyBoxApi implements LuckyBoxApi {
  DioLuckyBoxApi({required String baseUrl, required String token, required bool Function() isOffline, Dio? dio})
      : _isOffline = isOffline,
        _dio = dio ??
            Dio(BaseOptions(
              baseUrl: baseUrl,
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 15), // the mock's slow answers take 2 s
              headers: {'Content-Type': 'application/json'},
            )) {
    // Like the web's axios request interceptor: every request carries the token.
    _dio.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      options.headers['Authorization'] = 'Bearer $token';
      handler.next(options);
    }));
  }

  final Dio _dio;
  final bool Function() _isOffline;

  Future<T> _send<T>(Future<Response<dynamic>> Function() request, T Function(Map<String, dynamic>) parse) async {
    try {
      final response = await request();
      return parse(response.data as Map<String, dynamic>);
    } catch (e) {
      throw toApiError(e, offline: _isOffline());
    }
  }

  @override
  Future<Wallet> getWallet() => _send(() => _dio.get('/wallet'), Wallet.fromJson);

  @override
  Future<LuckyBoxConfig> getLuckyBox() => _send(() => _dio.get('/games/lucky-box'), LuckyBoxConfig.fromJson);

  @override
  Future<Play> play({required int stake, required String idempotencyKey}) => _send(
        () => _dio.post(
          '/games/lucky-box/plays',
          data: {'stake': stake},
          options: Options(headers: {'Idempotency-Key': idempotencyKey}),
        ),
        Play.fromJson,
      );

  @override
  Future<PlaysPage> getPlays({String? cursor}) => _send(
        () => _dio.get('/plays', queryParameters: {'limit': 10, 'cursor': ?cursor}),
        PlaysPage.fromJson,
      );
}
