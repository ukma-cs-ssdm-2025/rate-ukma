import json
from dataclasses import asdict, dataclass
from unittest.mock import Mock, patch
from urllib.parse import urlencode

from rest_framework.request import Request
from rest_framework.response import Response

import pytest
from redis.exceptions import ConnectionError as RedisConnectionError

from rateukma.caching.cache_manager import ICacheManager, InMemoryCacheManager, RedisCacheManager
from rateukma.caching.decorators import (
    invalidate_cache_for,
    rcached,
)
from rateukma.caching.types_extensions import (
    CacheKeyContextProvider,
    DRFResponseCacheTypeExtension,
    TypeAdapterCacheExtension,
)


@pytest.fixture
def mock_redis_client():
    client = Mock()
    client.get.return_value = None
    client.setex.return_value = True
    client.set.return_value = True
    client.expire.return_value = True
    client.scan.return_value = (0, [])  # cursor=0 (done), keys=[]
    client.incr.return_value = 1
    return client


@pytest.fixture
def cache_manager(mock_redis_client) -> ICacheManager:
    return RedisCacheManager(
        redis_client=mock_redis_client,
        key_prefix="test",
        default_ttl=300,
        ignore_exceptions=True,
    )


@pytest.fixture
def cache_key_context_provider() -> CacheKeyContextProvider:
    return CacheKeyContextProvider()


@pytest.mark.integration
@pytest.mark.usefixtures("cache_manager", "mock_redis_client")
class TestCacheDataclasses:
    @dataclass(frozen=True)
    class _TestData:
        name: str
        value: int
        active: bool = True

    def test_cache_dataclasses(self, cache_key_context_provider):
        # Arrange
        test_data = self._TestData(name="test", value=42, active=False)
        ext = TypeAdapterCacheExtension(cache_key_context_provider)

        # Act and Assert - serialize
        result = ext.serialize(test_data, self._TestData)
        expected = asdict(test_data)
        assert result == expected

        # Act and Assert - deserialize
        deserialized = ext.deserialize(result, self._TestData)
        assert isinstance(deserialized, self._TestData)
        assert deserialized.name == test_data.name
        assert deserialized.value == test_data.value
        assert deserialized.active == test_data.active

        # cache key generation
        cache_key = ext.get_cache_key(lambda: None, (), {})
        assert "lambda" in cache_key


@pytest.mark.integration
@pytest.mark.usefixtures("cache_manager", "mock_redis_client")
class TestCacheDRFResponses:
    @pytest.mark.parametrize(
        ("response", "expected_result"),
        [
            (
                Response(
                    {"data": "test"}, status=200, headers={"Content-Type": "application/json"}
                ),
                {
                    "_wrapped": False,
                    "data": "test",
                    "status_code": 200,
                    "headers": {"Content-Type": "application/json"},
                },
            ),
            (
                Response(
                    ["item1", "item2"], status=200, headers={"Content-Type": "application/json"}
                ),
                {
                    "_wrapped": True,
                    "data": ["item1", "item2"],
                    "status_code": 200,
                    "headers": {"Content-Type": "application/json"},
                },
            ),
        ],
    )
    def test_cache_drf_responses(self, response, expected_result, cache_key_context_provider):
        # Arrange
        ext = DRFResponseCacheTypeExtension(cache_key_context_provider)

        mock_request = Mock(spec=Request)
        mock_request.method = "GET"
        mock_request.path = "/api/test"
        mock_request.query_params = {"param": "value"}
        mock_request.headers = {"Content-Type": "application/json"}

        # Act and Assert - serialize
        result = ext.serialize(response, Response)
        assert result == expected_result

        # Act and Assert - deserialize
        deserialized = ext.deserialize(result, Response)
        assert isinstance(deserialized, Response)
        assert deserialized.data == response.data
        assert deserialized.status_code == response.status_code
        assert deserialized.headers == response.headers

        # Act and Assert - get cache key
        cache_key = ext.get_cache_key(lambda: None, (mock_request,), {})
        expected_func_pattern = (
            f"{mock_request.method}:{mock_request.path}?{urlencode(mock_request.query_params)}"
        )
        assert expected_func_pattern in cache_key


@pytest.mark.integration
class TestRCachedComponents:
    @pytest.mark.parametrize(
        ("primitive_value", "expected_type"),
        [
            (42, int),
            ("hello world", str),
            (True, bool),
            (False, bool),
            ([1, 2, 3], list),
            ({"key": "value"}, dict),
        ],
    )
    def test_rcached_decorator_with_primitives(
        self, cache_manager, mock_redis_client, primitive_value, expected_type, settings
    ):
        settings.ENABLE_CACHE = True
        with patch("rateukma.caching.decorators.redis_cache_manager", return_value=cache_manager):
            # Arrange
            @rcached(ttl=60, return_type=expected_type)
            def get_primitive():
                return primitive_value

            mock_redis_client.get.return_value = None  # Cache miss

            # Act and Assert - first call
            result1 = get_primitive()
            assert result1 == primitive_value
            assert mock_redis_client.setex.called

            # Arrange - reset mock for second call
            mock_redis_client.reset_mock()

            # Act and Assert - second call
            cached_data = json.dumps(primitive_value).encode()
            mock_redis_client.get.return_value = cached_data
            result2 = get_primitive()
            assert result2 == primitive_value

    def test_rcached_decorator_with_versioned_namespace(self, settings):
        settings.ENABLE_CACHE = True
        cache_manager = InMemoryCacheManager()
        calls = {"count": 0}

        with patch("rateukma.caching.decorators.redis_cache_manager", return_value=cache_manager):

            @rcached(ttl=60, return_type=int, versioned_by="courses:list")
            def get_value():
                calls["count"] += 1
                return 42

            assert get_value() == 42
            assert get_value() == 42
            assert calls["count"] == 1

            cache_manager.bump_version("courses:list")
            assert get_value() == 42
            assert calls["count"] == 2

    def test_bump_version_sets_ttl(self, cache_manager, mock_redis_client):
        cache_manager.bump_version("courses:list")
        mock_redis_client.expire.assert_called_with("test:version:courses:list", 60 * 60 * 24 * 30)


@pytest.mark.integration
class TestRCachedOverRedis:
    @dataclass(frozen=True)
    class _Course:
        title: str
        credits: int

    @pytest.fixture
    def get_course(self, cache_manager, monkeypatch):
        monkeypatch.setattr(
            "rateukma.caching.decorators.redis_cache_manager", lambda: cache_manager
        )

        @rcached(ttl=60, versioned_by="courses:list")
        def get_course(course_id: str) -> TestRCachedOverRedis._Course:
            return self._Course(title="computed", credits=4)

        return get_course

    @pytest.fixture
    def stored_key(self, get_course) -> str:
        name = f"{get_course.__module__}.{get_course.__qualname__}"
        return f"""test:{name}:{{"arg_0": "'c1'"}}:v:courses:list=3"""

    def test_reads_an_already_stored_entry(self, get_course, stored_key, mock_redis_client):
        entry = b'{"title": "stored", "credits": 4}'
        stored = {"test:version:courses:list": b"3", stored_key: entry}
        mock_redis_client.get.side_effect = stored.get

        assert get_course("c1") == self._Course(title="stored", credits=4)

    def test_stores_a_miss_in_the_same_format(self, get_course, stored_key, mock_redis_client):
        mock_redis_client.get.side_effect = {"test:version:courses:list": b"3"}.get

        assert get_course("c1") == self._Course(title="computed", credits=4)
        entry = b'{"title": "computed", "credits": 4}'
        mock_redis_client.setex.assert_called_once_with(stored_key, 60, entry)

    def test_computes_the_value_when_redis_is_down(self, get_course, mock_redis_client):
        mock_redis_client.get.side_effect = RedisConnectionError("down")
        mock_redis_client.setex.side_effect = RedisConnectionError("down")

        assert get_course("c1") == self._Course(title="computed", credits=4)


@pytest.mark.integration
class TestInvalidatePatternSkipKeys:
    SESSION_MARKER = "django.contrib.sessions"

    def test_redis_skip_keys_preserves_session_keys(self):
        app_key = b"rateukma:CourseService.get_course|1"
        version_key = b"rateukma:version:courses:list"
        session_key = b"rateukma:1:django.contrib.sessions.cache<abc123>"

        client = Mock()
        client.scan.return_value = (0, [app_key, version_key, session_key])
        client.delete.return_value = 2
        manager = RedisCacheManager(redis_client=client, key_prefix="rateukma")

        deleted = manager.invalidate_pattern("*", skip_keys=[self.SESSION_MARKER])

        # session key is excluded; only app + version keys are deleted
        client.delete.assert_called_once_with(app_key, version_key)
        assert deleted == 2

    def test_redis_skip_keys_no_delete_when_all_skipped(self):
        session_key = b"rateukma:1:django.contrib.sessions.cache<abc123>"

        client = Mock()
        client.scan.return_value = (0, [session_key])
        manager = RedisCacheManager(redis_client=client, key_prefix="rateukma")

        deleted = manager.invalidate_pattern("*", skip_keys=[self.SESSION_MARKER])

        client.delete.assert_not_called()
        assert deleted == 0

    def test_inmemory_skip_keys_preserves_session_keys(self):
        manager = InMemoryCacheManager()
        manager.set("course:1", 1)
        manager.set("1:django.contrib.sessions.cache<abc123>", "session-data")

        deleted = manager.invalidate_pattern("*", skip_keys=[self.SESSION_MARKER])

        assert deleted == 1
        assert manager.get("course:1") is None
        assert manager.get("1:django.contrib.sessions.cache<abc123>") == "session-data"


@pytest.mark.integration
class TestCacheInvalidation:
    class _TestService:
        pass

    def test_invalidate_cache_with_custom_pattern(self, cache_manager, mock_redis_client):
        with (
            patch("rateukma.caching.decorators.redis_cache_manager", return_value=cache_manager),
            patch.object(cache_manager, "invalidate_pattern") as mock_invalidate,
        ):
            # Arrange
            return_value = "executed"
            pattern = "custom:*"

            @invalidate_cache_for(patterns=pattern)
            def test_operation():
                return return_value

            # Act
            result = test_operation()

            # Assert
            assert result == return_value
            mock_invalidate.assert_called_with(pattern)

    def test_invalidate_cache_with_method_name(self, cache_manager, mock_redis_client):
        service_instance = self._TestService()

        with (
            patch("rateukma.caching.decorators.redis_cache_manager", return_value=cache_manager),
            patch.object(cache_manager, "invalidate_pattern") as mock_invalidate,
        ):
            # Arrange
            return_value = "executed"
            method_name = "test_method"
            expected_pattern = f"*{service_instance.__class__.__name__}.{method_name}*"

            @invalidate_cache_for(method_name)
            def test_operation(self):
                return return_value

            # Act
            result = test_operation(service_instance)

            # Assert
            assert result == return_value
            mock_invalidate.assert_called_with(expected_pattern)

    def test_invalidate_cache_with_multiple_patterns(self, cache_manager, mock_redis_client):
        with (
            patch("rateukma.caching.decorators.redis_cache_manager", return_value=cache_manager),
            patch.object(cache_manager, "invalidate_pattern") as mock_invalidate,
        ):
            # Arrange
            return_value = "executed"
            patterns = ["pattern1:*", "pattern2:*", "*common*"]

            @invalidate_cache_for(patterns=patterns)
            def test_operation():
                return return_value

            # Act
            result = test_operation()

            # Assert
            assert result == return_value
            assert mock_invalidate.call_count == len(patterns)
            mock_invalidate.assert_any_call("pattern1:*")
            mock_invalidate.assert_any_call("pattern2:*")
            mock_invalidate.assert_any_call("*common*")
