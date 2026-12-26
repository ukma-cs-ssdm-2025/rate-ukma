import json
from collections.abc import Callable
from dataclasses import asdict, is_dataclass
from typing import Any, Protocol, TypeVar, get_origin

from pydantic import BaseModel, TypeAdapter

from ..protocols.generic import IProvider
from .cache_manager import CacheJsonDataEncoder, JSON_Serializable

V = TypeVar("V")
JSONValue = JSON_Serializable


class CacheKeyContextProvider(IProvider[[Callable, tuple, dict], str]):
    def provide(self, func: Callable, args: tuple, kwargs: dict) -> str:
        return self._make_cache_key_from_context(func, args, kwargs)

    def _make_cache_key_from_context(self, func: Callable, args: tuple, kwargs: dict) -> str:
        func_name = f"{func.__module__}.{func.__qualname__}"

        params_dict = self._parse_args(args)
        params_dict.update(self._parse_kwargs(kwargs))

        params_str = json.dumps(params_dict, sort_keys=True, cls=CacheJsonDataEncoder)
        return f"{func_name}:{params_str}"

    def _parse_args(self, args: tuple) -> dict[str, Any]:
        parsed: dict[str, Any] = {}
        for i, arg in enumerate(args):
            normalized = self._normalize_value(arg)
            if normalized is not None:
                parsed[f"arg_{i}"] = normalized
        return parsed

    def _parse_kwargs(self, kwargs: dict) -> dict[str, Any]:
        params_dict: dict[str, Any] = {}
        for key, val in kwargs.items():
            if key in {"self", "cls", "request"}:
                continue
            normalized = self._normalize_value(val)
            if normalized is not None:
                params_dict[key] = normalized
        return params_dict

    def _normalize_value(self, value: Any) -> Any:
        # serialize function parameters to JSON
        if isinstance(value, BaseModel):
            return value.model_dump(mode="python", by_alias=True)
        if is_dataclass(value) and not isinstance(value, type):
            return asdict(value)
        # skip objects with complex state to avoid unstable repr
        if hasattr(value, "__dict__") and not isinstance(
            value, (str | int | float | bool | list | dict | tuple)
        ):
            return None
        return repr(value)


class ICacheTypeExtension[V](Protocol):
    """
    Cache type extension that handles serialization/deserialization
    and cache key generation from function context
    """

    def get_cache_key(self, func: Callable, args: tuple, kwargs: dict) -> str: ...
    def serialize(self, value: V, value_type: type[V]) -> JSONValue: ...
    def deserialize(self, data: JSONValue, value_type: type[V]) -> V: ...


class TypeAdapterCacheExtension(ICacheTypeExtension[Any]):
    def __init__(self, cache_key_provider: CacheKeyContextProvider):
        self._cache_key_provider = cache_key_provider
        self._adapter_cache: dict[type, TypeAdapter[Any]] = {}

    def get_cache_key(self, func: Callable, args: tuple, kwargs: dict) -> str:
        return self._cache_key_provider.provide(func, args, kwargs)

    def serialize(self, value: Any, value_type: type[Any]) -> JSONValue:
        adapter = self._adapter_for(value_type)
        return adapter.dump_python(value)

    def deserialize(self, data: JSONValue, value_type: type[Any]) -> Any:
        adapter = self._adapter_for(value_type)
        return adapter.validate_python(data)

    def _adapter_for(self, value_type: type[Any]) -> TypeAdapter[Any]:
        adapter = self._adapter_cache.get(value_type)
        if adapter is None:
            adapter = TypeAdapter(value_type)
            self._adapter_cache[value_type] = adapter
        return adapter


class CacheTypeExtensionRegistry:
    TYPEADAPTER_SUPPORTED_TYPES = [int, float, str, bool, list, dict, tuple, type(None), BaseModel]

    def __init__(
        self,
        custom_extensions: dict[type, ICacheTypeExtension],
        generic_extension: ICacheTypeExtension[Any],
    ):
        self._extensions = custom_extensions
        self._generic = generic_extension

    def get_extension(self, extension_type: type) -> ICacheTypeExtension:
        origin = get_origin(extension_type)
        candidate_type = origin or extension_type

        if isinstance(candidate_type, type) and candidate_type in self._extensions:
            return self._extensions[candidate_type]

        if is_dataclass(candidate_type) or self._is_typeadapter_supported_type(candidate_type):
            return self._generic

        raise TypeError(f"No cache extension registered for type: {extension_type}")

    def _is_typeadapter_supported_type(self, extension_type: type) -> bool:
        return extension_type in self.TYPEADAPTER_SUPPORTED_TYPES
