"""Handlers that write one kind of sync change to Rate UKMA.

A handler runs inside the apply's transaction and writes exactly the rows its
kind describes. ``exists`` answers whether the row a ``new`` change would
create is already there, so the stale pre-pass can supersede it as ``exists``
and a dependency can be checked without applying anything. A ``link`` kind's
``exists`` answers whether its row is linked, so ``requires`` naming it is met
once it applied.

Catalog writes are set-based, so a catalog handler registers with
``register_batch``: the apply passes it every ready change of that kind and it
writes them in a few statements instead of one per row.

A handler returns an optional report (counts a person should see, such as a
merge's old -> new course ids); the apply folds it into the approval's counts.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from rating_app.models import SyncChange

HandlerReport = dict[str, object]
HandlerFunction = Callable[[SyncChange], HandlerReport | None]
ManyHandlerFunction = Callable[[list[SyncChange]], HandlerReport | None]


class ChangeNotReadyError(Exception):
    """The handler cannot apply this change yet; the apply leaves it proposed."""


class ChangeStaleError(Exception):
    """The change's premise no longer holds; the apply supersedes it as stale."""


class MissingRowError(LookupError):
    """A batch handler could not find a row one change needs.

    It carries that change so the apply names the change that failed instead of
    the batch's first row.
    """

    def __init__(self, change: SyncChange, reason: str) -> None:
        super().__init__(reason)
        self.change = change


@dataclass(frozen=True)
class Handler:
    apply: HandlerFunction
    exists: Callable[[str], bool] | None = None
    apply_many: ManyHandlerFunction | None = None


HANDLERS: dict[str, Handler] = {}


def register(
    kind: str,
    *,
    exists: Callable[[str], bool] | None = None,
) -> Callable[[HandlerFunction], HandlerFunction]:
    def decorator(handler: HandlerFunction) -> HandlerFunction:
        HANDLERS[kind] = Handler(apply=handler, exists=exists)
        return handler

    return decorator


def register_batch(
    kind: str,
    *,
    exists: Callable[[str], bool] | None = None,
) -> Callable[[ManyHandlerFunction], ManyHandlerFunction]:
    """Register a batch function; ``apply`` passes it a batch of one."""

    def decorator(handler: ManyHandlerFunction) -> ManyHandlerFunction:
        HANDLERS[kind] = Handler(
            apply=lambda change: handler([change]), exists=exists, apply_many=handler
        )
        return handler

    return decorator


def handler_for(kind: str) -> Handler | None:
    return HANDLERS.get(kind)


from rating_app.sync.handlers import (  # noqa: E402,F401  # register kinds
    catalog,
    enrollments,
    mapping,
    teachers,
)
