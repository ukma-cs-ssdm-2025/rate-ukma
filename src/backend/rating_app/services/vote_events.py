from dataclasses import dataclass
from enum import StrEnum

from rating_app.application_schemas.rating_vote import RatingVote as RatingVoteDTO


class VoteAction(StrEnum):
    CREATED = "created"
    UPDATED = "updated"
    DELETED = "deleted"


@dataclass(frozen=True)
class VoteEvent:
    vote: RatingVoteDTO
    action: VoteAction
