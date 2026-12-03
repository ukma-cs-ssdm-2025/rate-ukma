from .analytics import AnalyticsViewSet
from .comment_viewset import CommentViewset
from .course_offering import CourseOfferingViewSet
from .course_viewset import CourseViewSet
from .feed_viewset import FeedViewSet
from .flags_viewset import FlagsViewSet
from .instructor_viewset import InstructorViewSet
from .notification_viewset import NotificationViewSet
from .personal_plan_viewset import PersonalPlanViewSet
from .product_event_viewset import ProductEventViewSet
from .promo_banner_viewset import PromoBannerViewSet
from .rating_viewset import RatingViewSet
from .student_viewset import StudentStatisticsViewSet
from .sync_actions_viewset import SyncActionsViewSet
from .sync_review_viewset import SyncReviewViewSet
from .sync_viewset import SyncViewSet
from .ukma_data_viewset import UkmaDataViewSet
from .vote_viewset import RatingVoteViewSet

__all__ = [
    "PersonalPlanViewSet",
    "CourseViewSet",
    "RatingViewSet",
    "InstructorViewSet",
    "AnalyticsViewSet",
    "StudentStatisticsViewSet",
    "CourseOfferingViewSet",
    "RatingVoteViewSet",
    "CommentViewset",
    "NotificationViewSet",
    "ProductEventViewSet",
    "FlagsViewSet",
    "PromoBannerViewSet",
    "FeedViewSet",
    "SyncActionsViewSet",
    "SyncReviewViewSet",
    "SyncViewSet",
    "UkmaDataViewSet",
]
