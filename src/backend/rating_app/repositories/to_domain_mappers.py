from datetime import datetime

import structlog

from rateukma.protocols import IProcessor, implements
from rating_app.application_schemas.comment import CommentAuthor, CommentDTO
from rating_app.application_schemas.course import Course as CourseDTO
from rating_app.application_schemas.course import CourseOfferingSpeciality
from rating_app.application_schemas.course_instructor import CourseInstructor as CourseInstructorDTO
from rating_app.application_schemas.course_offering import CourseOffering as CourseOfferingDTO
from rating_app.application_schemas.course_offering import (
    CourseOfferingSpeciality as CourseOfferingSpecialityDTO,
)
from rating_app.application_schemas.course_offering import (
    CourseOfferingTerm as CourseOfferingTermDTO,
)
from rating_app.application_schemas.department import Department as DepartmentDTO
from rating_app.application_schemas.enrollment import Enrollment as EnrollmentDTO
from rating_app.application_schemas.faculty import Faculty as FacultyDTO
from rating_app.application_schemas.feed import FeedCommentItem as FeedCommentItemDTO
from rating_app.application_schemas.feed import FeedEventRow
from rating_app.application_schemas.feed import FeedPromoItem as FeedPromoItemDTO
from rating_app.application_schemas.feed import FeedReviewItem as FeedReviewItemDTO
from rating_app.application_schemas.instructor import Instructor as InstructorDTO
from rating_app.application_schemas.notification import NotificationGroup
from rating_app.application_schemas.personal_plan import (
    OfferingTermLoad,
    PlanCourseSource,
    PlanOffering,
)
from rating_app.application_schemas.promo_banner import PromoBanner as PromoBannerDTO
from rating_app.application_schemas.rating import Rating as RatingDTO
from rating_app.application_schemas.rating_vote import RatingVote as RatingVoteDTO
from rating_app.application_schemas.semester import Semester as SemesterDTO
from rating_app.application_schemas.speciality import Speciality as SpecialityDTO
from rating_app.application_schemas.student import Student as StudentDTO
from rating_app.constants import COMMENT_AUTHOR_PREVIEW_LIMIT
from rating_app.exception.course_exceptions import CourseMissingDepartmentOrFacultyError
from rating_app.models import Course
from rating_app.models.choices import (
    CourseStatus,
    CourseTypeKind,
    EducationLevel,
    EnrollmentStatus,
    ExamType,
    FeedEventType,
    FeedPostAccent,
    InstructorRole,
    PracticeType,
    RatingVoteStrType,
    RatingVoteType,
    SemesterTerm,
)
from rating_app.models.comment import Comment as CommentModel
from rating_app.models.course_instructor import CourseInstructor as CourseInstructorModel
from rating_app.models.course_offering import CourseOffering as CourseOfferingModel
from rating_app.models.course_offering_term import CourseOfferingTerm as CourseOfferingTermModel
from rating_app.models.department import Department as DepartmentModel
from rating_app.models.enrollment import Enrollment as EnrollmentModel
from rating_app.models.faculty import Faculty as FacultyModel
from rating_app.models.feed_event import FeedEvent as FeedEventModel
from rating_app.models.feed_post import FeedPost as FeedPostModel
from rating_app.models.instructor import Instructor as InstructorModel
from rating_app.models.notification import Notification as NotificationModel
from rating_app.models.promo_banner import PromoBanner as PromoBannerModel
from rating_app.models.rating import Rating as RatingModel
from rating_app.models.rating_vote import RatingVote as RatingVoteModel
from rating_app.models.semester import Semester as SemesterModel
from rating_app.models.speciality import Speciality as SpecialityModel
from rating_app.models.student import Student as StudentModel

logger = structlog.get_logger(__name__)


class CourseMapper(IProcessor[[Course], CourseDTO]):
    @implements
    def process(self, model: Course) -> CourseDTO:
        department = model.department
        faculty = department.faculty if department else None

        if not department or not faculty:
            logger.warning(
                "course_missing_department_or_faculty",
                course_id=str(model.id),
            )
            raise CourseMissingDepartmentOrFacultyError(str(model.id))

        department_id = str(department.id)
        department_name = department.name
        faculty_id = str(faculty.id)
        faculty_name = faculty.name
        faculty_custom_abbreviation = faculty.custom_abbreviation

        status = model.status
        status = CourseStatus(status) if status in CourseStatus.values else CourseStatus.PLANNED
        education_level = model.education_level
        education_level = (
            EducationLevel(education_level)
            if education_level and education_level in EducationLevel.values
            else None
        )

        specialities = self._map_specialities(model)

        return CourseDTO(
            id=str(model.id),
            title=model.title,
            description=model.description,
            status=status,
            education_level=education_level,
            department=department_id,
            department_name=department_name,
            faculty=faculty_id,
            faculty_name=faculty_name,
            faculty_custom_abbreviation=faculty_custom_abbreviation,
            specialities=specialities,
            avg_difficulty=model.avg_difficulty,
            avg_usefulness=model.avg_usefulness,
            ratings_count=model.ratings_count,
        )

    def _map_specialities(self, model: Course) -> list[CourseOfferingSpeciality]:
        specialities: list[CourseOfferingSpeciality] = []
        seen_combinations: set[tuple[str, str | None]] = set()
        if "offerings" not in getattr(model, "_prefetched_objects_cache", {}):
            return specialities

        for offering in model.offerings.all():
            for course_offering_speciality in offering.course_offering_specialities.all():
                self._try_add_speciality(
                    course_offering_speciality,
                    specialities,
                    seen_combinations,
                )

        return specialities

    def _try_add_speciality(
        self,
        course_offering_speciality,
        specialities: list[CourseOfferingSpeciality],
        seen_combinations: set[tuple[str, str | None]],
    ) -> None:
        speciality = self._validate_speciality(course_offering_speciality)
        if speciality is None:
            return

        type_kind = self._parse_type_kind(course_offering_speciality, speciality)
        faculty_obj = self._validate_faculty(course_offering_speciality, speciality)
        if faculty_obj is None:
            return

        key = (str(speciality.id), type_kind.value if type_kind else None)
        if key in seen_combinations:
            return
        seen_combinations.add(key)

        specialities.append(
            CourseOfferingSpeciality(
                speciality_id=str(speciality.id),
                speciality_title=speciality.name,
                faculty_id=str(faculty_obj.id),
                faculty_name=faculty_obj.name,
                speciality_alias=speciality.alias or None,
                type_kind=type_kind,
            )
        )

    def _validate_speciality(self, course_offering_speciality):
        speciality = getattr(course_offering_speciality, "speciality", None)
        if speciality is None:
            logger.warning(
                "course_offering_speciality_missing_speciality",
                course_offering_speciality_id=str(course_offering_speciality.id),
            )
        return speciality

    def _parse_type_kind(self, course_offering_speciality, speciality) -> CourseTypeKind | None:
        type_kind_raw = course_offering_speciality.type_kind
        type_kind: CourseTypeKind | None = None
        if type_kind_raw:
            try:
                type_kind = CourseTypeKind(type_kind_raw)
            except ValueError:
                logger.warning(
                    "course_offering_speciality_invalid_type_kind",
                    course_offering_speciality_id=str(course_offering_speciality.id),
                    speciality_id=str(speciality.id),
                    type_kind=str(type_kind_raw),
                )
        return type_kind

    def _validate_faculty(self, course_offering_speciality, speciality):
        faculty_obj = speciality.faculty
        if faculty_obj is None:
            logger.warning(
                "course_offering_speciality_missing_faculty",
                course_offering_speciality_id=str(course_offering_speciality.id),
                speciality_id=str(speciality.id),
            )
        return faculty_obj


class RatingMapper(IProcessor[[RatingModel], RatingDTO]):
    _MAX_COMMENT_AUTHORS = COMMENT_AUTHOR_PREVIEW_LIMIT

    @implements
    def process(self, model: RatingModel) -> RatingDTO:
        student_id = model.student.id
        student_name = f"{model.student.last_name} {model.student.first_name}"
        student_avatar_url = model.student.avatar.url if model.student.avatar else None

        # annotated fields from ORM queryset
        upvotes = getattr(model, "upvotes_count", 0)
        downvotes = getattr(model, "downvotes_count", 0)
        comments_count = getattr(model, "comments_count", 0)
        term = SemesterTerm(model.course_offering.semester.term)

        return RatingDTO(
            id=model.id,
            student_id=student_id,
            student_name=student_name,
            student_avatar_url=student_avatar_url,
            course_offering=model.course_offering.id,
            course_offering_term=term,
            course_offering_year=model.course_offering.semester.year,
            course=model.course_offering.course.id,
            difficulty=model.difficulty,
            usefulness=model.usefulness,
            comment=model.comment if model.comment else None,
            instructor=model.instructor if model.instructor else None,
            instructors=self._map_rating_instructors(model),
            is_anonymous=model.is_anonymous,
            created_at=model.created_at,
            upvotes=upvotes,
            downvotes=downvotes,
            viewer_vote=None,  # set by service layer based on viewer context
            comments_count=comments_count,
            comment_authors=self._map_comment_authors(model),
        )

    def _map_rating_instructors(self, model: RatingModel):
        from rating_app.application_schemas.rating import RatingInstructor

        # `.all()` transparently uses the prefetch cache when callers prefetch
        # "instructors" (every read path goes through _build_lightweight_queryset).
        return [RatingInstructor.model_validate(instr) for instr in model.instructors.all()]

    def _map_comment_authors(self, model: RatingModel) -> list[CommentAuthor]:
        comments = getattr(model, "comment_preview_comments", [])
        comment_authors: list[CommentAuthor] = []
        seen_users: set[int | str] = set()

        for comment in comments:
            seen_key = comment.user_id if not comment.is_anonymous else str(comment.id)
            if seen_key in seen_users:
                continue
            seen_users.add(seen_key)

            comment_authors.append(self._map_comment_author(comment))
            if len(comment_authors) >= self._MAX_COMMENT_AUTHORS:
                break

        return comment_authors

    def _map_comment_author(self, comment: CommentModel) -> CommentAuthor:
        if comment.is_anonymous:
            return CommentAuthor(
                user_id=None,
                user_name=None,
                user_avatar_url=None,
                is_anonymous=True,
            )

        student_profile = getattr(comment.user, "student_profile", None)
        user_avatar_url = (
            student_profile.avatar.url
            if student_profile is not None and student_profile.avatar
            else None
        )
        return CommentAuthor(
            user_id=comment.user.id,
            user_name=f"{comment.user.last_name} {comment.user.first_name}",
            user_avatar_url=user_avatar_url,
            is_anonymous=False,
        )


class CommentMapper(IProcessor[[CommentModel], CommentDTO]):
    @implements
    def process(self, model: CommentModel) -> CommentDTO:
        user_name = f"{model.user.last_name} {model.user.first_name}"
        student_profile = getattr(model.user, "student_profile", None)
        replies_count = getattr(model, "replies_count", 0)
        user_avatar_url = (
            student_profile.avatar.url
            if student_profile is not None and student_profile.avatar
            else None
        )
        return CommentDTO(
            id=model.id,
            user_id=model.user.id,
            user_name=user_name,
            user_avatar_url=user_avatar_url,
            rating_id=model.rating.id,
            parent_id=model.parent_comment.id if model.parent_comment is not None else None,
            course_id=model.rating.course_offering.course_id,
            content=model.content,
            is_anonymous=model.is_anonymous,
            created_at=model.created_at,
            replies_count=replies_count,
        )


class RatingVoteMapper:
    _db_to_domain: dict[int, RatingVoteStrType] = {
        RatingVoteType.UPVOTE: RatingVoteStrType.UPVOTE,
        RatingVoteType.DOWNVOTE: RatingVoteStrType.DOWNVOTE,
    }

    _domain_to_db: dict[str, RatingVoteType] = {
        RatingVoteStrType.UPVOTE: RatingVoteType.UPVOTE,
        RatingVoteStrType.DOWNVOTE: RatingVoteType.DOWNVOTE,
    }

    # exposing static methods for serializer
    @classmethod
    def to_domain(cls, db_value: RatingVoteType | int | None) -> RatingVoteStrType | None:
        if db_value is None:
            return None
        value = db_value.value if isinstance(db_value, RatingVoteType) else db_value
        return cls._db_to_domain.get(value)

    @classmethod
    def to_db(cls, domain_value: RatingVoteStrType | str | None) -> RatingVoteType | None:
        if domain_value is None:
            return None
        value = domain_value.value if isinstance(domain_value, RatingVoteStrType) else domain_value
        return cls._domain_to_db.get(value)


class InstructorMapper(IProcessor[[InstructorModel], InstructorDTO]):
    @implements
    def process(self, model: InstructorModel) -> InstructorDTO:
        return InstructorDTO(
            id=model.id,
            first_name=model.first_name,
            patronymic=model.patronymic,
            last_name=model.last_name,
            email=model.email,
        )


class CourseOfferingMapper(IProcessor[[CourseOfferingModel], CourseOfferingDTO]):
    def __init__(self, instructor_mapper: InstructorMapper | None = None):
        self._instructor_mapper = instructor_mapper or InstructorMapper()

    @implements
    def process(self, model: CourseOfferingModel) -> CourseOfferingDTO:
        instructors = self._map_instructors(model)
        specialities = self._map_offering_specialities(model)
        terms = self._map_terms(model)

        course = getattr(model, "course", None)
        semester = getattr(model, "semester", None)

        exam_type = (
            ExamType(model.exam_type)
            if model.exam_type and model.exam_type in ExamType.values
            else ExamType.EXAM
        )

        return CourseOfferingDTO(
            id=model.id,
            code=model.code,
            course_id=model.course_id,
            semester_id=model.semester_id,  # pyright: ignore[reportAttributeAccessIssue]  # FK id attribute is not in the stubs
            exam_type=exam_type,
            study_year=model.study_year,
            max_students=model.max_students,
            max_groups=model.max_groups,
            group_size_min=model.group_size_min,
            group_size_max=model.group_size_max,
            instructors=instructors,
            specialities=specialities,
            terms=terms,
            course_title=course.title if course else None,
            semester_year=semester.year if semester else None,
            semester_term=semester.label if semester else None,
        )

    def _map_instructors(self, model: CourseOfferingModel) -> list[InstructorDTO]:
        prefetched_instructors = getattr(model, "_prefetched_objects_cache", {}).get("instructors")

        if prefetched_instructors is None:
            return []

        return [
            self._instructor_mapper.process(instructor) for instructor in prefetched_instructors
        ]

    def _map_offering_specialities(
        self, model: CourseOfferingModel
    ) -> list[CourseOfferingSpecialityDTO]:
        prefetched = getattr(model, "_prefetched_objects_cache", {}).get(
            "course_offering_specialities"
        )
        if prefetched is None:
            return []

        result: list[CourseOfferingSpecialityDTO] = []
        for cos in prefetched:
            speciality = getattr(cos, "speciality", None)
            if speciality is None:
                continue
            faculty_obj = getattr(speciality, "faculty", None)
            if faculty_obj is None:
                continue
            type_kind_raw = cos.type_kind
            type_kind: CourseTypeKind | None = None
            if type_kind_raw:
                try:
                    type_kind = CourseTypeKind(type_kind_raw)
                except ValueError:
                    pass
            result.append(
                CourseOfferingSpecialityDTO(
                    speciality_id=speciality.id,
                    speciality_title=speciality.name,
                    faculty_id=faculty_obj.id,
                    faculty_name=faculty_obj.name,
                    speciality_alias=speciality.alias or None,
                    type_kind=type_kind,
                )
            )
        return result

    def _map_terms(self, model: CourseOfferingModel) -> list[CourseOfferingTermDTO]:
        prefetched_terms = getattr(model, "_prefetched_objects_cache", {}).get("terms")
        if prefetched_terms is None:
            return []

        result: list[CourseOfferingTermDTO] = []
        for term in prefetched_terms:
            result.append(self._map_term(term))
        return result

    def _map_term(self, model: CourseOfferingTermModel) -> CourseOfferingTermDTO:
        semester = getattr(model, "semester", None)
        exam_type = (
            ExamType(model.exam_type)
            if model.exam_type and model.exam_type in ExamType.values
            else ExamType.EXAM
        )
        practice_type = (
            PracticeType(model.practice_type)
            if model.practice_type and model.practice_type in PracticeType.values
            else None
        )
        total_hours = int(model.credits * 30) if model.credits is not None else None

        return CourseOfferingTermDTO(
            id=model.id,
            offering_id=model.offering_id,
            semester_id=model.semester_id,
            credits=model.credits,
            weekly_hours=model.weekly_hours,
            exam_type=exam_type,
            total_hours=total_hours,
            lecture_count=model.lecture_count,
            practice_count=model.practice_count,
            practice_type=practice_type,
            semester_year=semester.year if semester else None,
            semester_term=semester.label if semester else None,
        )


class StudentMapper(IProcessor[[StudentModel], StudentDTO]):
    @implements
    def process(self, model: StudentModel) -> StudentDTO:
        speciality = getattr(model, "speciality", None)
        speciality_name = speciality.name if speciality else None

        education_level = model.education_level
        education_level = (
            EducationLevel(education_level)
            if education_level and education_level in EducationLevel.values
            else None
        )

        return StudentDTO(
            id=model.id,
            first_name=model.first_name,
            last_name=model.last_name,
            patronymic=model.patronymic or None,
            education_level=education_level,
            speciality_id=model.speciality_id,
            email=model.email or None,
            user_id=model.user_id,
            speciality_name=speciality_name,
            program_start_academic_year_start=model.program_start_academic_year_start,
        )


class DepartmentMapper(IProcessor[[DepartmentModel], DepartmentDTO]):
    @implements
    def process(self, model: DepartmentModel) -> DepartmentDTO:
        faculty = getattr(model, "faculty", None)
        faculty_name = faculty.name if faculty else None

        return DepartmentDTO(
            id=model.id,
            name=model.name,
            faculty_id=model.faculty_id,
            faculty_name=faculty_name,
        )


class SemesterMapper(IProcessor[[SemesterModel], SemesterDTO]):
    @implements
    def process(self, model: SemesterModel) -> SemesterDTO:
        term = model.term
        if term and term in SemesterTerm.values:
            term = SemesterTerm(term)

        return SemesterDTO(
            id=model.id,
            year=model.year,
            term=term,
            label=model.label,
        )


class SpecialityMapper(IProcessor[[SpecialityModel], SpecialityDTO]):
    @implements
    def process(self, model: SpecialityModel) -> SpecialityDTO:
        faculty = getattr(model, "faculty", None)
        faculty_name = faculty.name if faculty else None

        return SpecialityDTO(
            id=model.id,
            name=model.name,
            faculty_id=model.faculty_id,
            alias=model.alias or None,
            faculty_name=faculty_name,
        )


class FacultyMapper(IProcessor[[FacultyModel], FacultyDTO]):
    @implements
    def process(self, model: FacultyModel) -> FacultyDTO:
        return FacultyDTO(
            id=model.id,
            name=model.name,
            custom_abbreviation=model.custom_abbreviation,
        )


class PromoBannerMapper(IProcessor[[PromoBannerModel], PromoBannerDTO]):
    @implements
    def process(self, model: PromoBannerModel) -> PromoBannerDTO:
        return PromoBannerDTO(
            id=model.id,
            title=model.title,
            description=model.description,
            href=model.href,
            cta_label=model.cta_label,
            logo_url=model.logo.url if model.logo else None,
            logo_alt=model.logo_alt or model.title,
        )


class FeedCommentMapper(IProcessor[[CommentModel], FeedCommentItemDTO]):
    @implements
    def process(self, model: CommentModel) -> FeedCommentItemDTO:
        course = model.rating.course_offering.course
        return FeedCommentItemDTO(
            id=model.id,
            occurred_at=model.created_at,
            rating_id=model.rating_id,
            course_id=course.id,
            course_title=course.title,
            content=model.content,
        )


class FeedEventRowMapper(IProcessor[[FeedEventModel], FeedEventRow]):
    @implements
    def process(self, model: FeedEventModel) -> FeedEventRow:
        return FeedEventRow(
            id=model.id,
            event_type=FeedEventType(model.event_type),
            occurred_at=model.occurred_at,
            object_id=model.object_id,
        )


class FeedPostMapper(IProcessor[[FeedPostModel], FeedPromoItemDTO]):
    @implements
    def process(self, model: FeedPostModel) -> FeedPromoItemDTO:
        return FeedPromoItemDTO(
            id=model.id,
            occurred_at=model.published_at,
            title=model.title,
            body=model.body,
            accent=FeedPostAccent(model.accent),
            pinned=model.pinned,
            label=model.label,
            cta_label=model.cta_label,
            cta_href=model.cta_href,
            image_url=model.image.url if model.image else None,
        )


class FeedReviewMapper(IProcessor[[RatingModel], FeedReviewItemDTO]):
    @implements
    def process(self, model: RatingModel) -> FeedReviewItemDTO:
        course = model.course_offering.course
        semester = model.course_offering.semester

        return FeedReviewItemDTO(
            id=model.id,
            occurred_at=model.created_at,
            course_id=course.id,
            course_title=course.title,
            difficulty=model.difficulty,
            usefulness=model.usefulness,
            comment=model.comment,
            semester_year=semester.year,
            semester_term=SemesterTerm(semester.term),
            course_avg_difficulty=course.avg_difficulty,
            course_avg_usefulness=course.avg_usefulness,
        )


class RatingVoteModelMapper(IProcessor[[RatingVoteModel], RatingVoteDTO]):
    @implements
    def process(self, model: RatingVoteModel) -> RatingVoteDTO:
        return RatingVoteDTO(
            id=model.id,
            student_id=model.student_id,
            rating_id=model.rating_id,
            vote_type=model.type,
        )


class CourseInstructorMapper(IProcessor[[CourseInstructorModel], CourseInstructorDTO]):
    @implements
    def process(self, model: CourseInstructorModel) -> CourseInstructorDTO:
        role = model.role
        if role and role in InstructorRole.values:
            role = InstructorRole(role)

        return CourseInstructorDTO(
            id=model.id,
            instructor_id=model.instructor_id,
            course_offering_id=model.course_offering_id,
            role=role,
        )


class EnrollmentMapper(IProcessor[[EnrollmentModel], EnrollmentDTO]):
    @implements
    def process(self, model: EnrollmentModel) -> EnrollmentDTO:
        status = model.status
        if status and status in EnrollmentStatus.values:
            status = EnrollmentStatus(status)

        return EnrollmentDTO(
            id=model.id,
            student_id=model.student_id,
            offering_id=model.offering_id,
            status=status,
            enrolled_at=model.enrolled_at,
        )


class NotificationGroupMapper(IProcessor[[NotificationModel], NotificationGroup]):
    def process(
        self,
        model: NotificationModel,
        *,
        count: int = 1,
        latest_created_at: datetime | None = None,
        is_unread: bool = True,
    ) -> NotificationGroup:
        actor = model.actor
        is_anonymous_comment = self._is_anonymous_comment(model)
        actor_name = (
            f"{actor.last_name} {actor.first_name}"
            if actor and hasattr(actor, "last_name") and not is_anonymous_comment
            else None
        )

        return NotificationGroup(
            group_key=model.group_key,
            event_type=model.event_type,
            latest_notification_id=model.id,
            latest_actor_id=model.actor_id,
            latest_actor_name=actor_name,
            source_object_id=model.object_id,
            count=count,
            latest_created_at=latest_created_at or model.created_at,
            is_unread=is_unread,
        )

    def _is_anonymous_comment(self, model: NotificationModel) -> bool:
        source = model.source
        return isinstance(source, CommentModel) and source.is_anonymous


class PlanOfferingMapper(IProcessor[[CourseOfferingModel], PlanOffering]):
    @implements
    def process(self, model: CourseOfferingModel) -> PlanOffering:
        loads = tuple(
            OfferingTermLoad(
                year=term.semester.year,
                term=SemesterTerm(term.semester.term),
                credits=term.credits,
                weekly_hours=term.weekly_hours,
            )
            for term in model.terms.all()
        )
        if not loads:
            logger.error("course_offering_missing_terms", offering_id=str(model.id))
            raise ValueError(f"Course offering {model.id} has no terms")

        return PlanOffering(
            id=model.id,
            year=model.semester.year,
            term=SemesterTerm(model.semester.term),
            loads=loads,
            kinds={
                link.speciality_id: CourseTypeKind(link.type_kind)
                for link in model.course_offering_specialities.all()
            },
        )


class PlanCourseSourceMapper:
    """Expects `department__faculty` loaded."""

    def __init__(self, offering_mapper: PlanOfferingMapper) -> None:
        self._offering_mapper = offering_mapper

    def process(self, model: Course, offerings: list[CourseOfferingModel]) -> PlanCourseSource:
        return PlanCourseSource(
            course_id=model.id,
            title=model.title,
            faculty_name=model.department.faculty.name,
            offerings=tuple(self._offering_mapper.process(offering) for offering in offerings),
            education_level=(
                EducationLevel(model.education_level) if model.education_level else None
            ),
        )
