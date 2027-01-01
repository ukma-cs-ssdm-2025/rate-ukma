from contextlib import contextmanager


@contextmanager
def lock_free(_key: int):
    """Stands in for `advisory_lock` on SQLite, which has no advisory locks."""
    yield True
