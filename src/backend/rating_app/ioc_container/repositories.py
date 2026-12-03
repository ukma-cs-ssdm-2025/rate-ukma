from rateukma.ioc.decorators import once
from rating_app.models import Course
from rating_app.pagination import GenericQuerysetPaginator
from rating_app.queries.rating_popularity import WilsonPopularityAnnotator
from rating_app.repositories.notification_repository import (
    NotificationCursorRepository,
    NotificationRepository,
)
from rating_app.repositories.product_event_repository import ProductEventRepository
from rating_app.repositories.to_domain_mappers import (
    CourseInstructorMapper,
    CourseOfferingMapper,
    DepartmentMapper,
    EnrollmentMapper,
    FacultyMapper,
    FeedCommentMapper,
    FeedEventRowMapper,
    FeedPostMapper,
    FeedReviewMapper,
    InstructorMapper,
    NotificationGroupMapper,
    PlanCourseSourceMapper,
    PlanOfferingMapper,
    PromoBannerMapper,
    RatingVoteModelMapper,
    SemesterMapper,
    SpecialityMapper,
    StudentMapper,
)

from ..repositories import (
    CommentMapper,
    CommentRepository,
    CourseInstructorRepository,
    CourseMapper,
    CourseOfferingRepository,
    CourseRepository,
    DepartmentRepository,
    EnrollmentRepository,
    FacultyRepository,
    FeedEventRepository,
    FeedPostRepository,
    InstructorRepository,
    PersonalPlanRepository,
    PromoBannerRepository,
    RatingMapper,
    RatingRepository,
    RatingVoteMapper,
    RatingVoteRepository,
    SemesterRepository,
    SpecialityRepository,
    StudentRepository,
    StudentStatisticsRepository,
    UserRepository,
)


@once
def course_mapper() -> CourseMapper:
    return CourseMapper()


@once
def rating_mapper() -> RatingMapper:
    return RatingMapper()


@once
def rating_vote_mapper() -> RatingVoteMapper:
    return RatingVoteMapper()


@once
def comment_mapper() -> CommentMapper:
    return CommentMapper()


@once
def instructor_mapper() -> InstructorMapper:
    return InstructorMapper()


@once
def course_offering_mapper() -> CourseOfferingMapper:
    return CourseOfferingMapper(instructor_mapper())


@once
def student_mapper() -> StudentMapper:
    return StudentMapper()


@once
def department_mapper() -> DepartmentMapper:
    return DepartmentMapper()


@once
def semester_mapper() -> SemesterMapper:
    return SemesterMapper()


@once
def speciality_mapper() -> SpecialityMapper:
    return SpecialityMapper()


@once
def faculty_mapper() -> FacultyMapper:
    return FacultyMapper()


@once
def rating_vote_model_mapper() -> RatingVoteModelMapper:
    return RatingVoteModelMapper()


@once
def course_instructor_mapper() -> CourseInstructorMapper:
    return CourseInstructorMapper()


@once
def enrollment_mapper() -> EnrollmentMapper:
    return EnrollmentMapper()


@once
def promo_banner_mapper() -> PromoBannerMapper:
    return PromoBannerMapper()


@once
def promo_banner_repository() -> PromoBannerRepository:
    return PromoBannerRepository(mapper=promo_banner_mapper())


@once
def feed_post_mapper() -> FeedPostMapper:
    return FeedPostMapper()


@once
def feed_review_mapper() -> FeedReviewMapper:
    return FeedReviewMapper()


@once
def feed_post_repository() -> FeedPostRepository:
    return FeedPostRepository(mapper=feed_post_mapper())


@once
def feed_event_row_mapper() -> FeedEventRowMapper:
    return FeedEventRowMapper()


@once
def feed_event_repository() -> FeedEventRepository:
    return FeedEventRepository(mapper=feed_event_row_mapper())


@once
def course_repository() -> CourseRepository:
    paginator = GenericQuerysetPaginator[Course]()
    return CourseRepository(mapper=course_mapper(), paginator=paginator)


@once
def department_repository() -> DepartmentRepository:
    return DepartmentRepository(mapper=department_mapper())


@once
def faculty_repository() -> FacultyRepository:
    return FacultyRepository(mapper=faculty_mapper())


@once
def semester_repository() -> SemesterRepository:
    return SemesterRepository(mapper=semester_mapper())


@once
def speciality_repository() -> SpecialityRepository:
    return SpecialityRepository(mapper=speciality_mapper())


@once
def instructor_repository() -> InstructorRepository:
    return InstructorRepository(mapper=instructor_mapper())


@once
def student_repository() -> StudentRepository:
    return StudentRepository(mapper=student_mapper())


@once
def course_offering_repository() -> CourseOfferingRepository:
    return CourseOfferingRepository(mapper=course_offering_mapper())


@once
def course_instructor_repository() -> CourseInstructorRepository:
    return CourseInstructorRepository(mapper=course_instructor_mapper())


@once
def enrollment_repository() -> EnrollmentRepository:
    return EnrollmentRepository(mapper=enrollment_mapper())


@once
def rating_repository() -> RatingRepository:
    return RatingRepository(
        mapper=rating_mapper(),
        feed_mapper=feed_review_mapper(),
        paginator=GenericQuerysetPaginator(),
        popularity_annotator=WilsonPopularityAnnotator(),
    )


@once
def comment_repository() -> CommentRepository:
    return CommentRepository(
        paginator=GenericQuerysetPaginator(),
        mapper=CommentMapper(),
        feed_mapper=feed_comment_mapper(),
    )


@once
def feed_comment_mapper() -> FeedCommentMapper:
    return FeedCommentMapper()


@once
def student_stats_repository() -> StudentStatisticsRepository:
    return StudentStatisticsRepository(mapper=student_mapper())


@once
def user_repository() -> UserRepository:
    return UserRepository()


@once
def vote_repository() -> RatingVoteRepository:
    return RatingVoteRepository(
        vote_mapper=rating_vote_mapper(),
        model_mapper=rating_vote_model_mapper(),
    )


@once
def notification_group_mapper() -> NotificationGroupMapper:
    return NotificationGroupMapper()


@once
def notification_repository() -> NotificationRepository:
    return NotificationRepository(mapper=notification_group_mapper())


@once
def product_event_repository() -> ProductEventRepository:
    return ProductEventRepository()


@once
def notification_cursor_repository() -> NotificationCursorRepository:
    return NotificationCursorRepository()


@once
def plan_offering_mapper() -> PlanOfferingMapper:
    return PlanOfferingMapper()


@once
def personal_plan_repository() -> PersonalPlanRepository:
    return PersonalPlanRepository(
        course_mapper=PlanCourseSourceMapper(offering_mapper=plan_offering_mapper()),
        offering_mapper=plan_offering_mapper(),
    )
