from collections.abc import Callable

from django.http import HttpRequest, HttpResponse
from django.urls import path, register_converter
from django.urls.converters import StringConverter

from rateukma.ioc.decorators import once

from ..application_schemas.ukma_data_params import UKMA_DATA_ID_PATTERN
from ..views import (
    AnalyticsViewSet,
    CommentViewset,
    CourseOfferingViewSet,
    CourseViewSet,
    FeedViewSet,
    FlagsViewSet,
    InstructorViewSet,
    NotificationViewSet,
    PersonalPlanViewSet,
    ProductEventViewSet,
    PromoBannerViewSet,
    RatingViewSet,
    RatingVoteViewSet,
    StudentStatisticsViewSet,
    SyncActionsViewSet,
    SyncReviewViewSet,
    SyncViewSet,
    UkmaDataViewSet,
)
from ..views.auth import csrf_token, login, logout, microsoft_login, session
from ..views.course_page_view import CoursePageView
from .services import (
    comment_service,
    course_offering_service,
    course_page_service,
    course_service,
    feed_service,
    instructor_service,
    notification_service,
    personal_plan_service,
    product_event_service,
    promo_banner_service,
    rating_service,
    student_service,
    ukma_data_service,
    vote_service,
)


class UkmaDataIdConverter(StringConverter):
    regex = UKMA_DATA_ID_PATTERN


register_converter(UkmaDataIdConverter, "ukma_data_id")


@once
def course_list_view():
    return CourseViewSet.as_view(
        {"get": "list"},
        course_service=course_service(),
    )


@once
def course_detail_view():
    return CourseViewSet.as_view(
        {"get": "retrieve"},
        course_service=course_service(),
    )


@once
def course_filter_options_view():
    return CourseViewSet.as_view(
        {"get": "filter_options"},
        course_service=course_service(),
    )


# TODO: move post request under a different endpoint
@once
def course_ratings_list_create_view():
    return RatingViewSet.as_view(
        {"get": "list", "post": "create"},
        rating_service=rating_service(),
        student_service=student_service(),
    )


@once
def course_rating_detail_view():
    return RatingViewSet.as_view(
        {"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"},
        rating_service=rating_service(),
        student_service=student_service(),
    )


@once
def course_rating_votes_view():
    return RatingVoteViewSet.as_view(
        {"put": "upsert", "delete": "destroy"},
        vote_service=vote_service(),
        rating_service=rating_service(),
        student_service=student_service(),
    )


@once
def comment_create_view():
    return CommentViewset.as_view(
        {"get": "list", "post": "create"},
        comment_service=comment_service(),
    )


@once
def comment_replies_view():
    return CommentViewset.as_view(
        {"get": "list_replies"},
        comment_service=comment_service(),
    )


@once
def comment_detail_view():
    return CommentViewset.as_view(
        {"put": "update", "patch": "partial_update", "delete": "destroy"},
        comment_service=comment_service(),
    )


@once
def course_rating_stats():
    return StudentStatisticsViewSet.as_view(
        {"get": "get_ratings"}, student_service=student_service()
    )


@once
def course_detailed_rating_stats():
    return StudentStatisticsViewSet.as_view(
        {"get": "get_detailed_ratings"}, student_service=student_service()
    )


@once
def student_rating_suggestions():
    return StudentStatisticsViewSet.as_view(
        {"get": "get_rating_suggestions"}, student_service=student_service()
    )


@once
def personal_plan_view():
    return PersonalPlanViewSet.as_view(
        {"get": "retrieve"},
        student_service=student_service(),
        personal_plan_service=personal_plan_service(),
    )


@once
def personal_plan_course_view():
    return PersonalPlanViewSet.as_view(
        {"put": "place", "delete": "remove"},
        student_service=student_service(),
        personal_plan_service=personal_plan_service(),
    )


@once
def instructor_detail_view():
    return InstructorViewSet.as_view({"get": "retrieve"}, instructor_service=instructor_service())


@once
def instructor_list_view():
    return InstructorViewSet.as_view({"get": "list"}, instructor_service=instructor_service())


@once
def course_instructors_view():
    return InstructorViewSet.as_view(
        {"get": "course_instructors"}, instructor_service=instructor_service()
    )


@once
def microsoft_login_view() -> Callable[[HttpRequest], HttpResponse]:
    return microsoft_login


@once
def login_view() -> Callable[[HttpRequest], HttpResponse]:
    return login


@once
def logout_view() -> Callable[[HttpRequest], HttpResponse]:
    return logout


@once
def session_view() -> Callable[[HttpRequest], HttpResponse]:
    return session


@once
def csrf_token_view() -> Callable[[HttpRequest], HttpResponse]:
    return csrf_token


@once
def analytics_list_view():
    return AnalyticsViewSet.as_view(
        {"get": "list"},
        course_service=course_service(),
    )


@once
def analytics_detail_view():
    return AnalyticsViewSet.as_view(
        {"get": "retrieve"},
        course_service=course_service(),
    )


@once
def course_offering_list_view():
    return CourseOfferingViewSet.as_view(
        {"get": "list"},
        course_offering_service=course_offering_service(),
    )


@once
def course_offering_detail_view():
    return CourseOfferingViewSet.as_view(
        {"get": "retrieve"},
        course_offering_service=course_offering_service(),
    )


@once
def notification_list_view():
    return NotificationViewSet.as_view(
        {"get": "list"},
        notification_service=notification_service(),
    )


@once
def notification_unread_count_view():
    return NotificationViewSet.as_view(
        {"get": "unread_count"},
        notification_service=notification_service(),
    )


@once
def notification_mark_read_view():
    return NotificationViewSet.as_view(
        {"post": "mark_read"},
        notification_service=notification_service(),
    )


@once
def notification_mark_group_read_view():
    return NotificationViewSet.as_view(
        {"post": "mark_group_read"},
        notification_service=notification_service(),
    )


@once
def product_event_create_view():
    return ProductEventViewSet.as_view(
        {"post": "create"},
        product_event_service=product_event_service(),
    )


@once
def course_page_view():
    return CoursePageView.as_view(course_page_service=course_page_service())


@once
def flags_list_view():
    return FlagsViewSet.as_view({"get": "list"})


@once
def feed_list_view():
    return FeedViewSet.as_view(
        {"get": "list"},
        feed_service=feed_service(),
    )


@once
def promo_banner_list_view():
    return PromoBannerViewSet.as_view(
        {"get": "list"},
        promo_banner_service=promo_banner_service(),
    )


@once
def ukma_data_status_view():
    return UkmaDataViewSet.as_view(
        {"get": "get_status"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_terms_view():
    return UkmaDataViewSet.as_view(
        {"get": "terms"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_faculties_view():
    return UkmaDataViewSet.as_view(
        {"get": "faculties"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_departments_view():
    return UkmaDataViewSet.as_view(
        {"get": "departments"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_programmes_view():
    return UkmaDataViewSet.as_view(
        {"get": "programmes"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_offerings_view():
    return UkmaDataViewSet.as_view(
        {"get": "offerings"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_review_cases_view():
    return UkmaDataViewSet.as_view(
        {"get": "review_cases"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_records_view():
    return UkmaDataViewSet.as_view({"get": "records"})


@once
def ukma_data_student_case_view():
    return UkmaDataViewSet.as_view(
        {"get": "student_case"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_review_case_decide_view():
    return UkmaDataViewSet.as_view(
        {"post": "decide_case"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_course_merge_view():
    return UkmaDataViewSet.as_view(
        {"post": "merge_course"},
        ukma_data_service=ukma_data_service(),
    )


@once
def ukma_data_course_unmerge_view():
    return UkmaDataViewSet.as_view(
        {"post": "unmerge_course"},
        ukma_data_service=ukma_data_service(),
    )


@once
def sync_runs_view():
    return SyncViewSet.as_view({"get": "runs"})


@once
def sync_run_changes_view():
    return SyncViewSet.as_view({"get": "run_changes"})


@once
def sync_pending_view():
    return SyncViewSet.as_view({"get": "pending"})


@once
def sync_policies_view():
    return SyncViewSet.as_view({"get": "policies"})


@once
def sync_policy_changes_view():
    return SyncViewSet.as_view({"get": "policy_changes"})


@once
def sync_preview_view():
    return SyncActionsViewSet.as_view({"post": "preview"})


@once
def sync_apply_view():
    return SyncActionsViewSet.as_view({"post": "apply"})


@once
def sync_reject_view():
    return SyncActionsViewSet.as_view({"post": "reject"})


@once
def sync_revert_view():
    return SyncActionsViewSet.as_view({"post": "revert"})


@once
def sync_journal_view():
    return SyncActionsViewSet.as_view({"get": "journal"})


@once
def sync_summary_view():
    return SyncReviewViewSet.as_view({"get": "summary"})


@once
def sync_questions_view():
    return SyncReviewViewSet.as_view({"get": "questions"})


@once
def sync_policy_update_view():
    return SyncViewSet.as_view({"post": "set_policy"})


@once
def sync_question_answer_view():
    return SyncReviewViewSet.as_view({"post": "answer"})


@once
def sync_questions_settle_view():
    return SyncReviewViewSet.as_view({"post": "settle_unrated"})


@once
def sync_run_approvals_view():
    return SyncReviewViewSet.as_view({"get": "run_approvals"})


@once
def sync_run_export_view():
    return SyncReviewViewSet.as_view({"get": "run_export"})


@once
def rest_urlpatterns() -> list:
    return [
        path(
            "auth/login/",
            login_view(),
            name="login",
        ),
        path(
            "auth/login/microsoft/",
            microsoft_login_view(),
            name="microsoft-login",
        ),
        path(
            "auth/logout/",
            logout_view(),
            name="logout",
        ),
        path(
            "auth/session/",
            session_view(),
            name="session",
        ),
        path(
            "auth/csrf/",
            csrf_token_view(),
            name="csrf-token",
        ),
        path(
            "courses/",
            course_list_view(),
            name="course-list",
        ),
        path(
            "courses/filter-options/",
            course_filter_options_view(),
            name="course-filter-options",
        ),
        path(
            "courses/<str:course_id>/",
            course_detail_view(),
            name="course-detail",
        ),
        path(
            "courses/<str:course_id>/ratings/",
            course_ratings_list_create_view(),
            name="course-ratings",
        ),
        path(
            "courses/<str:course_id>/ratings/<str:rating_id>/",
            course_rating_detail_view(),
            name="course-rating-detail",
        ),
        path(
            "ratings/<str:rating_id>/votes/",
            course_rating_votes_view(),
            name="course-rating-votes",
        ),
        path(
            "ratings/<str:rating_id>/comments/",
            comment_create_view(),
            name="comment-get",
        ),
        path(
            "comments/<str:comment_id>/replies/",
            comment_replies_view(),
            name="comment-replies",
        ),
        path(
            "comments/<str:comment_id>/",
            comment_detail_view(),
            name="comment-detail",
        ),
        path(
            "students/me/courses/",
            course_rating_stats(),
            name="student-courses-stats",
        ),
        path(
            "students/me/rating-suggestions/",
            student_rating_suggestions(),
            name="student-rating-suggestions",
        ),
        path(
            "students/me/grades/",
            course_detailed_rating_stats(),
            name="student-courses-grades",
        ),
        path(
            "students/me/plan/",
            personal_plan_view(),
            name="student-personal-plan",
        ),
        path(
            "students/me/plan/courses/<str:course_id>/",
            personal_plan_course_view(),
            name="student-personal-plan-course",
        ),
        path(
            "instructors/",
            instructor_list_view(),
            name="instructor-list",
        ),
        path(
            "instructors/<str:instructor_id>",
            instructor_detail_view(),
            name="instructor-detail",
        ),
        path(
            "analytics/",
            analytics_list_view(),
            name="analytics-list",
        ),
        path(
            "analytics/<str:course_id>/",
            analytics_detail_view(),
            name="analytics-detail",
        ),
        path(
            "courses/<str:course_id>/instructors/",
            course_instructors_view(),
            name="course-instructors",
        ),
        path(
            "courses/<str:course_id>/offerings/",
            course_offering_list_view(),
            name="course-offerings",
        ),
        path(
            "course-offerings/<str:course_offering_id>/",
            course_offering_detail_view(),
            name="course-offering-detail",
        ),
        path(
            "notifications/",
            notification_list_view(),
            name="notification-list",
        ),
        path(
            "notifications/unread-count/",
            notification_unread_count_view(),
            name="notification-unread-count",
        ),
        path(
            "notifications/mark-read/",
            notification_mark_read_view(),
            name="notification-mark-read",
        ),
        path(
            "notifications/mark-group-read/",
            notification_mark_group_read_view(),
            name="notification-mark-group-read",
        ),
        path(
            "events/",
            product_event_create_view(),
            name="product-event-create",
        ),
        path(
            "flags/",
            flags_list_view(),
            name="flags-list",
        ),
        path(
            "promo-banner/",
            promo_banner_list_view(),
            name="promo-banner-list",
        ),
        path(
            "feed/",
            feed_list_view(),
            name="feed-list",
        ),
        path(
            "ukma-data/status/",
            ukma_data_status_view(),
            name="ukma-data-status",
        ),
        path(
            "ukma-data/terms/",
            ukma_data_terms_view(),
            name="ukma-data-terms",
        ),
        path(
            "ukma-data/faculties/",
            ukma_data_faculties_view(),
            name="ukma-data-faculties",
        ),
        path(
            "ukma-data/departments/",
            ukma_data_departments_view(),
            name="ukma-data-departments",
        ),
        path(
            "ukma-data/programmes/",
            ukma_data_programmes_view(),
            name="ukma-data-programmes",
        ),
        path(
            "ukma-data/offerings/",
            ukma_data_offerings_view(),
            name="ukma-data-offerings",
        ),
        path(
            "ukma-data/review-cases/",
            ukma_data_review_cases_view(),
            name="ukma-data-review-cases",
        ),
        path(
            "ukma-data/records/",
            ukma_data_records_view(),
            name="ukma-data-records",
        ),
        path(
            "ukma-data/review-cases/<ukma_data_id:case_id>/",
            ukma_data_student_case_view(),
            name="ukma-data-student-case",
        ),
        path(
            "ukma-data/review-cases/<ukma_data_id:case_id>/decide/",
            ukma_data_review_case_decide_view(),
            name="ukma-data-review-case-decide",
        ),
        path(
            "ukma-data/courses/<ukma_data_id:course_id>/merge/",
            ukma_data_course_merge_view(),
            name="ukma-data-course-merge",
        ),
        path(
            "ukma-data/courses/<ukma_data_id:course_id>/unmerge/",
            ukma_data_course_unmerge_view(),
            name="ukma-data-course-unmerge",
        ),
        path(
            "ukma-data/sync/runs/",
            sync_runs_view(),
            name="ukma-data-sync-runs",
        ),
        path(
            "ukma-data/sync/runs/<str:run_id>/changes/",
            sync_run_changes_view(),
            name="ukma-data-sync-run-changes",
        ),
        path(
            "ukma-data/sync/pending/",
            sync_pending_view(),
            name="ukma-data-sync-pending",
        ),
        path(
            "ukma-data/sync/summary/",
            sync_summary_view(),
            name="ukma-data-sync-summary",
        ),
        path(
            "ukma-data/sync/questions/",
            sync_questions_view(),
            name="ukma-data-sync-questions",
        ),
        path(
            "ukma-data/sync/questions/<int:change_id>/answer/",
            sync_question_answer_view(),
            name="ukma-data-sync-question-answer",
        ),
        path(
            "ukma-data/sync/questions/settle-unrated/",
            sync_questions_settle_view(),
            name="ukma-data-sync-questions-settle",
        ),
        path(
            "ukma-data/sync/runs/<str:run_id>/approvals/",
            sync_run_approvals_view(),
            name="ukma-data-sync-run-approvals",
        ),
        path(
            "ukma-data/sync/runs/<str:run_id>/export.csv",
            sync_run_export_view(),
            name="ukma-data-sync-run-export",
        ),
        path(
            "ukma-data/sync/policies/",
            sync_policies_view(),
            name="ukma-data-sync-policies",
        ),
        path(
            "ukma-data/sync/policies/changes/",
            sync_policy_changes_view(),
            name="ukma-data-sync-policy-changes",
        ),
        path(
            "ukma-data/sync/policies/<str:kind>/",
            sync_policy_update_view(),
            name="ukma-data-sync-policy-update",
        ),
        path(
            "ukma-data/sync/preview/",
            sync_preview_view(),
            name="ukma-data-sync-preview",
        ),
        path(
            "ukma-data/sync/apply/",
            sync_apply_view(),
            name="ukma-data-sync-apply",
        ),
        path(
            "ukma-data/sync/reject/",
            sync_reject_view(),
            name="ukma-data-sync-reject",
        ),
        path(
            "ukma-data/sync/revert/",
            sync_revert_view(),
            name="ukma-data-sync-revert",
        ),
        path(
            "ukma-data/sync/journal/",
            sync_journal_view(),
            name="ukma-data-sync-journal",
        ),
    ]


def urlpatterns() -> list:
    return rest_urlpatterns()
