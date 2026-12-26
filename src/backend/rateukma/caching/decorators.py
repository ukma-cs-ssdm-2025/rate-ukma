from collections.abc import Callable
from functools import wraps
from typing import Any, get_type_hints

from .instances import cache_type_extension_registry, redis_cache_manager


def rcached[**P, RT](
    ttl: int | None = None,
    return_type: type[RT] | None = None,
    versioned_by: str | list[str] | Callable[..., str | list[str] | None] | None = None,
) -> Callable[[Callable[P, RT]], Callable[P, RT]]:
    """
    Decorator that caches the result of a function in Redis.

    Args:
        ttl: Time to live for the cached value in seconds (defaults to 300 seconds)
        return_type: Optional return type to use for the cached value
           (defaults to the function return type annotation)

    Usage:
        @rcached(ttl=300)
        def my_function() -> int:
            return 42

        @rcached(ttl=300, return_type=int)
        def my_function():
            return 42

        @rcached(ttl=300)
        def my_service_method(self) -> MyPydanticModel:
            return MyPydanticModel(name="Test", age=20)
    """

    def decorator(func: Callable[P, RT]) -> Callable[P, RT]:
        type_hints = get_type_hints(func)
        annotated_return = type_hints.get("return")
        cached_value_type = return_type or annotated_return

        @wraps(func)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> RT:
            cache_manager = redis_cache_manager()
            extension_registry = cache_type_extension_registry()

            if cached_value_type is None:
                raise ValueError(
                    "No return type provided. \
                    Please provide a return type annotation or  \
                    use the @rcached decorator with a return type parameter."
                )

            # try to get cached data
            ext = extension_registry.get_extension(cached_value_type)
            cache_key = ext.get_cache_key(func, args, kwargs)
            cache_key = _build_versioned_cache_key(
                cache_manager,
                cache_key,
                _resolve_version_namespaces(versioned_by, args, kwargs),
            )
            cached_data = cache_manager.get(cache_key)

            # deserialize it and return
            if cached_data is not None:
                return ext.deserialize(cached_data, cached_value_type)

            # execute the function and cache the result
            result = func(*args, **kwargs)
            serialized_result = ext.serialize(result, cached_value_type)
            cache_manager.set(cache_key, serialized_result, ttl)

            return result

        return wrapper

    return decorator


def _resolve_version_namespaces(
    versioned_by: str | list[str] | Callable[..., str | list[str] | None] | None,
    args: tuple[Any, ...],
    kwargs: dict[str, Any],
) -> list[str]:
    if versioned_by is None:
        return []

    namespaces = versioned_by(*args, **kwargs) if callable(versioned_by) else versioned_by
    if namespaces is None:
        return []
    if isinstance(namespaces, str):
        return [namespaces]
    return list(namespaces)


def _build_versioned_cache_key(cache_manager, cache_key: str, namespaces: list[str]) -> str:
    if not namespaces:
        return cache_key

    version_suffix = "|".join(
        f"{namespace}={cache_manager.get_version(namespace)}" for namespace in sorted(namespaces)
    )
    return f"{cache_key}:v:{version_suffix}"
