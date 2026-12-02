from drf_spectacular.helpers import forced_singular_serializer
from drf_spectacular.utils import OpenApiExample, OpenApiResponse

from rating_app.constants import MAX_RATING_VALUE, MIN_RATING_VALUE
from rating_app.serializers import (
    CommentListSerializer,
    CommentReadSerializer,
    CourseDetailSerializer,
    CourseInstructorListSerializer,
    CourseListResponseSerializer,
    FeatureFlagsSerializer,
    FeedPageSerializer,
    FilterOptionsSerializer,
    InstructorListResponseSerializer,
    InstructorSerializer,
    PersonalPlanSerializer,
    PromoBannerResponseSerializer,
    RatingReadSerializer,
    RatingsWithUserListSerializer,
    RatingVoteReadSerializer,
    StudentRatingsDetailedSerializer,
    StudentRatingsLightSerializer,
)
from rating_app.serializers import ErrorEnvelopeSerializer as Err
from rating_app.serializers.analytics import CourseAnalyticsSerializer
from rating_app.serializers.auth import CSRFTokenSerializer, SessionSerializer
from rating_app.serializers.course_offering import (
    CourseOfferingListResponseSerializer,
    CourseOfferingSerializer,
)
from rating_app.serializers.notification import (
    NotificationGroupSerializer,
    UnreadCountSerializer,
)
from rating_app.serializers.sync import (
    SyncChangeListResponseSerializer,
    SyncPendingResponseSerializer,
    SyncPolicyChangeListResponseSerializer,
    SyncPolicyListResponseSerializer,
    SyncPolicySerializer,
    SyncRunListResponseSerializer,
)
from rating_app.serializers.sync_actions import (
    SyncDecisionResponseSerializer,
    SyncJournalResponseSerializer,
    SyncPreviewResponseSerializer,
    SyncRefusalSerializer,
    SyncRevertResponseSerializer,
)
from rating_app.serializers.sync_review import (
    SyncApprovalListResponseSerializer,
    SyncQuestionAnswerResponseSerializer,
    SyncQuestionListResponseSerializer,
    SyncQuestionSettleResponseSerializer,
    SyncSummarySerializer,
)
from rating_app.serializers.ukma_data import (
    UkmaDataDecideForbiddenSerializer,
    UkmaDataDecisionResponseSerializer,
    UkmaDataDepartmentPageSerializer,
    UkmaDataFacultyPageSerializer,
    UkmaDataOfferingPageSerializer,
    UkmaDataProgrammePageSerializer,
    UkmaDataRecordListSerializer,
    UkmaDataReviewCasePageSerializer,
    UkmaDataStatusSerializer,
    UkmaDataStudentCaseSerializer,
    UkmaDataTermPageSerializer,
)

NOT_FOUND = "Not found"
BAD_REQUEST = "Bad request"
UNAUTHORIZED = "Unauthorized"
FORBIDDEN = "Forbidden"
INVALID_VALUE = "Invalid value"

RATING_NOT_FOUND_MSG = "Rating not found"
CONFLICT_RATING_EXISTS = "Conflict - Rating already exists"

EX_400 = OpenApiExample(
    "Validation error",
    value={
        "detail": "Validation failed",
        "status": 400,
        "fields": {"difficulty": [f"Must be between {MIN_RATING_VALUE} and {MAX_RATING_VALUE}."]},
    },
    status_codes=["400"],
)
EX_400_VOTE = OpenApiExample(
    "Validation error",
    value={
        "detail": "Validation failed",
        "status": 400,
        "fields": {"vote_type": ["Must be either UPVOTE or DOWNVOTE."]},
    },
    status_codes=["400"],
)
EX_400_FEED_CURSOR = OpenApiExample(
    "Malformed cursor",
    value={"detail": "Invalid feed cursor", "status": 400},
    status_codes=["400"],
)
EX_401 = OpenApiExample(
    "Unauthorized",
    value={"detail": "Authentication credentials were not provided", "status": 401},
    status_codes=["401"],
)
EX_403 = OpenApiExample(
    "Forbidden",
    value={
        "detail": "You do not have permission to perform this action",
        "status": 403,
    },
    status_codes=["403"],
)
EX_403_UKMA_DATA = OpenApiExample(
    "UKMA Data key refused",
    value={
        "detail": "Ключ UKMA Data цього сервера не має доступу до цього розділу",
        "code": "ukma_data_forbidden",
        "status": 403,
    },
    status_codes=["403"],
)
EX_502_UKMA_DATA = OpenApiExample(
    "UKMA Data unavailable",
    value={"detail": "UKMA Data did not answer in time.", "status": 502},
    status_codes=["502"],
)
EX_503_UKMA_DATA = OpenApiExample(
    "UKMA Data not configured",
    value={
        "detail": "UKMA Data is not configured: set UKMA_DATA_URL and UKMA_DATA_API_KEY.",
        "status": 503,
    },
    status_codes=["503"],
)
EX_404 = OpenApiExample(
    NOT_FOUND,
    value={"detail": NOT_FOUND, "status": 404},
    status_codes=["404"],
)
EX_409 = OpenApiExample(
    CONFLICT_RATING_EXISTS,
    value={
        "detail": "You have already rated this course offering",
        "status": 409,
    },
    status_codes=["409"],
)


def common_errors(include_400=True, include_401=True, include_403=True, include_404=False):
    errors = {}
    if include_400:
        errors[400] = OpenApiResponse(Err, BAD_REQUEST, [EX_400])
    if include_401:
        errors[401] = OpenApiResponse(Err, UNAUTHORIZED, [EX_401])
    if include_403:
        errors[403] = OpenApiResponse(Err, FORBIDDEN, [EX_403])
    if include_404:
        errors[404] = OpenApiResponse(Err, NOT_FOUND, [EX_404])
    return errors


R_COURSE_LIST = {
    200: OpenApiResponse(forced_singular_serializer(CourseListResponseSerializer), "OK"),
    **common_errors(include_404=False),
}

R_COURSE = {
    200: OpenApiResponse(CourseDetailSerializer, "OK"),
    **common_errors(include_404=True),
}

R_FILTER_OPTIONS = {
    200: OpenApiResponse(FilterOptionsSerializer, "OK"),
    **common_errors(include_400=False, include_404=False),
}

R_RATING_LIST = {
    200: OpenApiResponse(forced_singular_serializer(RatingsWithUserListSerializer), "OK"),
    **common_errors(include_404=True),
}

R_RATING_CREATE = {
    201: RatingReadSerializer,
    **common_errors(include_404=True),
    409: OpenApiResponse(Err, CONFLICT_RATING_EXISTS, [EX_409]),
}

R_RATING = {
    200: RatingReadSerializer,
    **common_errors(include_404=True),
}

R_COMMENT_LIST = {
    200: OpenApiResponse(forced_singular_serializer(CommentListSerializer), "OK"),
    **common_errors(include_404=True),
}

R_COMMENT = {
    200: OpenApiResponse(CommentReadSerializer, "OK"),
    **common_errors(include_404=True),
}

R_COMMENT_CREATE = {
    201: CommentReadSerializer,
    **common_errors(include_404=True),
}

R_NO_CONTENT = {
    204: OpenApiResponse(description="Deleted"),
    **common_errors(include_400=False, include_404=True),
}

R_REDIRECT = {
    302: OpenApiResponse(description="Found: Temporary Redirect"),
}

R_OAUTH = {
    **R_REDIRECT,
    400: OpenApiResponse(Err, BAD_REQUEST, [EX_400]),
    404: OpenApiResponse(Err, NOT_FOUND, [EX_404]),
}

R_LOGIN = {
    200: OpenApiResponse(description="Logged in"),
    **common_errors(include_403=False, include_404=False),
}

R_LOGOUT = {
    **R_OAUTH,
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
}

R_SESSION = {
    200: OpenApiResponse(SessionSerializer, "Session state"),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
}

R_CSRF_TOKEN = {
    200: OpenApiResponse(CSRFTokenSerializer, "CSRF token"),
}

R_INSTRUCTOR = {
    200: OpenApiResponse(InstructorSerializer, "OK"),
    **common_errors(include_404=True),
}

R_INSTRUCTOR_LIST = {
    200: OpenApiResponse(forced_singular_serializer(InstructorListResponseSerializer), "OK"),
    **common_errors(include_404=False),
}

R_COURSE_INSTRUCTORS = {
    200: OpenApiResponse(CourseInstructorListSerializer, "OK"),
    **common_errors(include_404=False),
}

R_STUDENT_RATINGS = {
    200: OpenApiResponse(StudentRatingsLightSerializer(many=True), "OK"),
    **common_errors(),
}

R_STUDENT_RATINGS_DETAILED = {
    200: OpenApiResponse(StudentRatingsDetailedSerializer, "OK"),
    **common_errors(),
}
R_ANALYTICS = {
    200: OpenApiResponse(CourseAnalyticsSerializer, "OK"),
    **common_errors(include_404=True),
}

R_COURSE_OFFERING_LIST = {
    200: OpenApiResponse(forced_singular_serializer(CourseOfferingListResponseSerializer), "OK"),
    **common_errors(include_404=True),
}

R_COURSE_OFFERING = {
    200: OpenApiResponse(CourseOfferingSerializer, "OK"),
    **common_errors(include_404=True),
}

R_VOTE_LIST = {
    200: OpenApiResponse(RatingVoteReadSerializer(many=True), "Vote listed successfully"),
    **common_errors(include_404=True),
}

R_VOTE_UPSERT = {
    200: OpenApiResponse(RatingVoteReadSerializer, "Vote updated successfully"),
    201: OpenApiResponse(RatingVoteReadSerializer, "Vote created successfully"),
    400: OpenApiResponse(Err, BAD_REQUEST, [EX_400_VOTE]),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
    403: OpenApiResponse(Err, FORBIDDEN, [EX_403]),
    404: OpenApiResponse(Err, NOT_FOUND, [EX_404]),
}

R_VOTE_DELETE = {
    204: OpenApiResponse(description="Deleted"),
    400: OpenApiResponse(Err, BAD_REQUEST, [EX_400]),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
    403: OpenApiResponse(Err, FORBIDDEN, [EX_403]),
    404: OpenApiResponse(Err, NOT_FOUND, [EX_404]),
}

R_NOTIFICATION_LIST = {
    200: OpenApiResponse(NotificationGroupSerializer(many=True), "OK"),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
}

R_NOTIFICATION_UNREAD_COUNT = {
    200: OpenApiResponse(UnreadCountSerializer, "OK"),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
}

R_NOTIFICATION_MARK_READ = {
    204: OpenApiResponse(description="All notifications marked as read"),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
}

R_NOTIFICATION_GROUP_MARK_READ = {
    204: OpenApiResponse(description="Notification group marked as read"),
    400: OpenApiResponse(Err, BAD_REQUEST, [EX_400]),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
}

R_PRODUCT_EVENT_CREATE = {
    204: OpenApiResponse(description="Event recorded"),
    400: OpenApiResponse(Err, BAD_REQUEST, [EX_400]),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
}

R_FLAGS = {
    200: OpenApiResponse(forced_singular_serializer(FeatureFlagsSerializer), "OK"),
    **common_errors(include_400=False, include_404=False),
}

R_PROMO_BANNER = {
    200: OpenApiResponse(forced_singular_serializer(PromoBannerResponseSerializer), "OK"),
    **common_errors(include_400=False, include_404=False),
}

R_FEED = {
    200: OpenApiResponse(forced_singular_serializer(FeedPageSerializer), "OK"),
    400: OpenApiResponse(Err, "Malformed cursor", [EX_400_FEED_CURSOR]),
    401: OpenApiResponse(Err, UNAUTHORIZED, [EX_401]),
}


def ukma_data_responses(serializer, include_400=True) -> dict:
    return {
        200: OpenApiResponse(serializer, "OK"),
        **common_errors(include_400=include_400),
        403: OpenApiResponse(Err, FORBIDDEN, [EX_403_UKMA_DATA]),
        502: OpenApiResponse(Err, "UKMA Data is down or failed", [EX_502_UKMA_DATA]),
        503: OpenApiResponse(Err, "UKMA Data is not configured", [EX_503_UKMA_DATA]),
    }


R_UKMA_DATA_STATUS = ukma_data_responses(UkmaDataStatusSerializer, include_400=False)
R_UKMA_DATA_TERMS = ukma_data_responses(UkmaDataTermPageSerializer)
R_UKMA_DATA_FACULTIES = ukma_data_responses(UkmaDataFacultyPageSerializer)
R_UKMA_DATA_DEPARTMENTS = ukma_data_responses(UkmaDataDepartmentPageSerializer)
R_UKMA_DATA_PROGRAMMES = ukma_data_responses(UkmaDataProgrammePageSerializer)
R_UKMA_DATA_OFFERINGS = ukma_data_responses(UkmaDataOfferingPageSerializer)
R_UKMA_DATA_REVIEW_CASES = ukma_data_responses(UkmaDataReviewCasePageSerializer)

EX_403_UKMA_DATA_READONLY = OpenApiExample(
    "UKMA Data decisions disabled",
    value={
        "detail": "Тут лише перегляд: рішення змінюють спільні дані САЗ",
        "code": "ukma_data_forbidden",
        "status": 403,
    },
    status_codes=["403"],
)
EX_409_UKMA_DATA_REFUSED = OpenApiExample(
    "UKMA Data refused the decision",
    value={
        "detail": "Дисципліни різного рівня: об'єднати можна лише однакові.",
        "code": "ukma_data_refused",
        "status": 409,
    },
    status_codes=["409"],
)
EX_404_UKMA_DATA = OpenApiExample(
    "UKMA Data does not know the case or course",
    value={
        "detail": "UKMA Data не знає такої справи або дисципліни",
        "code": "ukma_data_not_found",
        "status": 404,
    },
    status_codes=["404"],
)

R_UKMA_DATA_DECISION = {
    200: OpenApiResponse(UkmaDataDecisionResponseSerializer, "Decision written to UKMA Data"),
    **common_errors(include_400=False),
    403: OpenApiResponse(
        UkmaDataDecideForbiddenSerializer, "Read-only", [EX_403_UKMA_DATA_READONLY]
    ),
    404: OpenApiResponse(Err, "Unknown case or course", [EX_404_UKMA_DATA]),
    409: OpenApiResponse(Err, "UKMA Data refused the decision", [EX_409_UKMA_DATA_REFUSED]),
    502: OpenApiResponse(Err, "UKMA Data is down or failed", [EX_502_UKMA_DATA]),
    503: OpenApiResponse(Err, "UKMA Data is not configured", [EX_503_UKMA_DATA]),
}

R_UKMA_DATA_STUDENT_CASE = {
    **ukma_data_responses(UkmaDataStudentCaseSerializer, include_400=False),
    404: OpenApiResponse(Err, "Unknown case, or not a student case", [EX_404_UKMA_DATA]),
}

R_UKMA_DATA_RECORDS = {
    200: OpenApiResponse(forced_singular_serializer(UkmaDataRecordListSerializer), "OK"),
    **common_errors(include_400=True, include_404=False),
}

R_UKMA_DATA_MERGE = {
    **R_UKMA_DATA_DECISION,
    400: OpenApiResponse(Err, BAD_REQUEST, [EX_400]),
}


def sync_responses(serializer, include_400=True, include_404=False) -> dict:
    return {
        200: OpenApiResponse(serializer, "OK"),
        **common_errors(include_400=include_400, include_404=include_404),
    }


R_SYNC_RUNS = sync_responses(
    forced_singular_serializer(SyncRunListResponseSerializer), include_400=True
)
R_SYNC_CHANGES = sync_responses(
    forced_singular_serializer(SyncChangeListResponseSerializer), include_404=True
)
R_SYNC_PENDING = sync_responses(
    forced_singular_serializer(SyncPendingResponseSerializer), include_400=True
)
R_SYNC_POLICIES = sync_responses(forced_singular_serializer(SyncPolicyListResponseSerializer))
R_SYNC_POLICY_UPDATE = sync_responses(SyncPolicySerializer, include_400=True, include_404=True)
R_SYNC_POLICY_CHANGES = sync_responses(
    forced_singular_serializer(SyncPolicyChangeListResponseSerializer), include_400=True
)
R_SYNC_SUMMARY = sync_responses(SyncSummarySerializer, include_404=True)
R_SYNC_QUESTIONS = sync_responses(
    forced_singular_serializer(SyncQuestionListResponseSerializer),
    include_400=True,
    include_404=True,
)
R_SYNC_QUESTION_ANSWER = sync_responses(SyncQuestionAnswerResponseSerializer, include_404=True)
R_SYNC_QUESTION_SETTLE = sync_responses(SyncQuestionSettleResponseSerializer, include_400=False)
R_SYNC_APPROVALS = sync_responses(
    forced_singular_serializer(SyncApprovalListResponseSerializer),
    include_400=True,
    include_404=True,
)


def sync_action_responses(serializer) -> dict:
    return {
        200: OpenApiResponse(serializer, "OK"),
        **common_errors(include_400=True, include_404=True),
        409: OpenApiResponse(SyncRefusalSerializer, "Refused: nothing written"),
        422: OpenApiResponse(
            SyncRefusalSerializer, "Nothing to apply or preview, or past the deadline"
        ),
        500: OpenApiResponse(SyncRefusalSerializer, "Apply failed"),
    }


R_SYNC_PREVIEW = sync_action_responses(SyncPreviewResponseSerializer)
R_SYNC_APPLY = sync_action_responses(SyncDecisionResponseSerializer)
R_SYNC_REJECT = sync_action_responses(SyncDecisionResponseSerializer)
R_SYNC_REVERT = {
    200: OpenApiResponse(SyncRevertResponseSerializer, "Revert result"),
    **common_errors(include_400=True, include_404=False),
    404: OpenApiResponse(SyncRevertResponseSerializer, "Unknown decision"),
    409: OpenApiResponse(SyncRevertResponseSerializer, "Refused: nothing written"),
    500: OpenApiResponse(SyncRevertResponseSerializer, "Revert failed"),
}
R_SYNC_JOURNAL = sync_responses(
    forced_singular_serializer(SyncJournalResponseSerializer), include_400=True
)
R_PERSONAL_PLAN = {
    200: OpenApiResponse(PersonalPlanSerializer, "OK"),
    **common_errors(include_400=False),
}

R_PERSONAL_PLAN_PLACE = {
    200: OpenApiResponse(PersonalPlanSerializer, "The plan after the change"),
    **common_errors(include_404=True),
    409: OpenApiResponse(Err, "Conflict - the course is taken or mandatory"),
}

R_PERSONAL_PLAN_REMOVE = {
    204: OpenApiResponse(description="Removed"),
    **common_errors(include_404=True),
    409: OpenApiResponse(Err, "Conflict - the course is taken or mandatory"),
}
