import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'app_config.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode, this.code});
  final String message;
  final int? statusCode;
  final String? code;
  @override
  String toString() => message;
}

class ApiClient {
  ApiClient(this._storage) {
    _dio = Dio(
      BaseOptions(
        baseUrl: AppConfig.apiBaseUrl,
        connectTimeout: const Duration(seconds: 30),
        receiveTimeout: const Duration(seconds: 150),
        sendTimeout: const Duration(seconds: 30),
        headers: {'Accept': 'application/json'},
      ),
    );
    _refreshDio = Dio(
      BaseOptions(
        baseUrl: AppConfig.apiBaseUrl,
        connectTimeout: const Duration(seconds: 30),
        receiveTimeout: const Duration(seconds: 150),
        headers: {'Accept': 'application/json'},
      ),
    );
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token =
              await _storage.read(key: 'access_token') ??
              await _storage.read(key: 'auth_token');
          if (token != null && token.isNotEmpty)
            options.headers['Authorization'] = 'Bearer $token';
          handler.next(options);
        },
        onError: (error, handler) async {
          if (kDebugMode)
            debugPrint(
              'API ${error.requestOptions.method} ${error.requestOptions.path}: ${error.message}',
            );
          final is401 = error.response?.statusCode == 401;
          final alreadyRetried =
              error.requestOptions.extra['authRetried'] == true;
          final isAuthPath =
              error.requestOptions.path.contains('/api/auth/login') ||
              error.requestOptions.path.contains('/api/auth/refresh');
          if (is401 && !alreadyRetried && !isAuthPath) {
            final refreshed = await _refreshAccessToken();
            if (refreshed) {
              final token = await _storage.read(key: 'access_token');
              final opts = error.requestOptions;
              opts.extra['authRetried'] = true;
              if (token != null)
                opts.headers['Authorization'] = 'Bearer $token';
              try {
                final response = await _dio.fetch(opts);
                return handler.resolve(response);
              } catch (_) {}
            } else if (_refreshTemporarilyUnavailable) {
              return handler.reject(DioException(
                requestOptions: error.requestOptions,
                response: Response(requestOptions: error.requestOptions, statusCode: 503,
                  data: {'error': 'Session verification is temporarily unavailable. Please try again shortly.'}),
                type: DioExceptionType.badResponse,
              ));
            }
          }
          handler.next(error);
        },
      ),
    );
  }

  final FlutterSecureStorage _storage;
  late final Dio _dio;
  late final Dio _refreshDio;
  Future<bool>? _refreshPending;
  bool _refreshTemporarilyUnavailable = false;

  Future<bool> _refreshAccessToken() async {
    return _refreshPending ??= _doRefreshAccessToken().whenComplete(() {
      _refreshPending = null;
    });
  }

  Future<bool> _doRefreshAccessToken() async {
    _refreshTemporarilyUnavailable = false;
    final refresh = await _storage.read(key: 'refresh_token');
    if (refresh == null || refresh.isEmpty) return false;
    try {
      final response = await _refreshDio.post(
        '/api/auth/refresh',
        data: {'refreshToken': refresh},
      );
      final data = response.data;
      if (data is Map && data['accessToken'] != null) {
        await _storage.write(
          key: 'access_token',
          value: data['accessToken'].toString(),
        );
        await _storage.write(
          key: 'auth_token',
          value: data['accessToken'].toString(),
        );
        return true;
      }
    } on DioException catch (error) {
      // A sleeping backend or database outage does not revoke saved sessions.
      if (error.response?.statusCode != 401 && error.response?.statusCode != 403) {
        _refreshTemporarilyUnavailable = true;
        return false;
      }
      await _storage.delete(key: 'access_token');
      await _storage.delete(key: 'auth_token');
      await _storage.delete(key: 'refresh_token');
    } catch (_) {
      return false;
    }
    return false;
  }

  final Map<String, Future<dynamic>> _pendingReads = {};
  DateTime? _unavailableUntil;
  ApiException? _lastAvailabilityError;

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    // One short availability cooldown prevents every screen retrying a suspended
    // backend. It holds only an error, never another user's response data.
    if (_unavailableUntil != null && DateTime.now().isBefore(_unavailableUntil!)) {
      throw _lastAvailabilityError!;
    }
    // Coalesce only simultaneous GETs. No persisted cache can leak across users.
    final token = await _storage.read(key: 'access_token') ?? await _storage.read(key: 'auth_token') ?? '';
    final key = '$token:$path:${query.toString()}';
    final existing = _pendingReads[key];
    if (existing != null) return existing;
    final request = _readWithAvailabilityGuard(path, query);
    _pendingReads[key] = request;
    try { return await request; }
    finally { if (identical(_pendingReads[key], request)) _pendingReads.remove(key); }
  }

  Future<dynamic> _readWithAvailabilityGuard(String path, Map<String, dynamic>? query) async {
    try { return await _request(() => _dio.get(path, queryParameters: query)); }
    on ApiException catch (error) {
      if (![502, 503, 504].contains(error.statusCode)) rethrow;
      _unavailableUntil = DateTime.now().add(const Duration(seconds: 30));
      _lastAvailabilityError = error;
      rethrow;
    }
  }

  Future<dynamic> post(String path, {Object? data}) =>
      _request(() => _dio.post(path, data: data));
  Future<dynamic> put(String path, {Object? data}) =>
      _request(() => _dio.put(path, data: data));
  Future<dynamic> patch(String path, {Object? data}) =>
      _request(() => _dio.patch(path, data: data));
  Future<dynamic> delete(String path, {Object? data}) =>
      _request(() => _dio.delete(path, data: data));

  Future<dynamic> _request(Future<Response<dynamic>> Function() fn) async {
    if (AppConfig.apiBaseUrl.trim().isEmpty) {
      throw ApiException(AppConfig.connectionErrorMessage(
        backendUrl: '', debug: kDebugMode), code: 'BACKEND_URL_MISSING');
    }
    try {
      final response = await fn();
      if (response.data is String && (response.data as String).trimLeft().startsWith('<')) {
        throw ApiException('GreetSync is starting. Please try again shortly.', statusCode: 503, code: 'SERVER_STARTING');
      }
      _unavailableUntil = null;
      _lastAvailabilityError = null;
      return response.data;
    } on DioException catch (e) {
      final data = e.response?.data;
      final status = e.response?.statusCode;
      var message = status == null
          ? 'Unable to connect to GreetSync. Check your connection and try again.'
          : 'GreetSync request failed (HTTP $status). Please try again.';
      String? code;
      if (data is Map) {
        if (data['error'] != null)
          message = data['error'].toString();
        else if (data['message'] != null)
          message = data['message'].toString();
        code = data['code']?.toString();
      } else if ([502, 503, 504].contains(status)) {
        message = 'GreetSync is starting or temporarily unavailable. Please try again shortly.';
      }
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.connectionError) {
        message = AppConfig.connectionErrorMessage(
          backendUrl: e.requestOptions.baseUrl,
          debug: kDebugMode,
          timedOut: e.type != DioExceptionType.connectionError,
        );
      } else if (e.response?.statusCode == 401 &&
          (data == null || data is! Map)) {
        message = 'Your session has expired. Please sign in again.';
      }
      final reference = e.response?.headers.value('x-greetsync-request-id');
      if (status != null && status >= 500 && reference != null) message = '$message Reference: $reference';
      throw ApiException(
        message,
        statusCode: e.response?.statusCode,
        code: code,
      );
    }
  }
}
