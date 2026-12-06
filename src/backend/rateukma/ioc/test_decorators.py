import pytest

from . import once

# * Default generated tests for the decorators


def test_circular_dependency_detection():
    call_count = 0

    @once
    def func_a():
        nonlocal call_count
        call_count += 1
        return 100 + func_a()

    with pytest.raises(RuntimeError) as excinfo:
        func_a()

    assert "Circular dependency detected" in str(excinfo.value)
    assert call_count == 1
