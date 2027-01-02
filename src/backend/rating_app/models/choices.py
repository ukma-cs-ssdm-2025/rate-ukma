from django.db import models


class EducationLevel(models.TextChoices):
    BACHELOR = "BACHELOR", "Bachelor"
    MASTER = "MASTER", "Master"


class CourseStatus(models.TextChoices):
    PLANNED = "PLANNED", "Planned"
    ACTIVE = "ACTIVE", "Active"
    FINISHED = "FINISHED", "Finished"


class CourseTypeKind(models.TextChoices):
    COMPULSORY = "COMPULSORY", "Compulsory"
    ELECTIVE = "ELECTIVE", "Elective"
    PROF_ORIENTED = "PROF_ORIENTED", "ProfOriented"


class SemesterTerm(models.TextChoices):
    FALL = "FALL", "Fall"
    SPRING = "SPRING", "Spring"
    SUMMER = "SUMMER", "Summer"


class ExamType(models.TextChoices):
    EXAM = "EXAM", "Exam"
    CREDIT = "CREDIT", "Credit"


class PracticeType(models.TextChoices):
    PRACTICE = "PRACTICE", "Practice"
    SEMINAR = "SEMINAR", "Seminar"


class EnrollmentStatus(models.TextChoices):
    ENROLLED = "ENROLLED", "Enrolled"
    DROPPED = "DROPPED", "Dropped"
    FORCED = "FORCED", "Forced"


class InstructorRole(models.TextChoices):
    LECTURE_INSTRUCTOR = "LECTURE_INSTRUCTOR", "LectureInstructor"
    PRACTICUM_INSTRUCTOR = "PRACTICUM_INSTRUCTOR", "PracticumInstructor"


class RatingVoteType(models.IntegerChoices):
    DOWNVOTE = -1, "Downvote"
    UPVOTE = 1, "Upvote"


class RatingVoteStrType(models.TextChoices):
    DOWNVOTE = "DOWNVOTE", "Downvote"
    UPVOTE = "UPVOTE", "Upvote"


class FeedPostAccent(models.TextChoices):
    BRAND = "BRAND", "Brand"
    INFO = "INFO", "Info"
    WARNING = "WARNING", "Warning"


class FeedEventType(models.TextChoices):
    REVIEW_PUBLISHED = "REVIEW_PUBLISHED", "Review Published"
    POST_PUBLISHED = "POST_PUBLISHED", "Post Published"
    COMMENT_PUBLISHED = "COMMENT_PUBLISHED", "Comment Published"


class NotificationEventType(models.TextChoices):
    RATING_UPVOTED = "RATING_UPVOTED", "Rating Upvoted"
    RATING_DOWNVOTED = "RATING_DOWNVOTED", "Rating Downvoted"
    RATING_COMMENT_CREATED = "RATING_COMMENT_CREATED", "Rating Comment Created"


class PlanSlot(models.TextChoices):
    MAIN = "MAIN", "Main"
    BACKUP = "BACKUP", "Backup"


class PlanYearStatus(models.TextChoices):
    DONE = "done", "Done"
    CURRENT = "current", "Current"
    PLANNED = "planned", "Planned"


class ProductEventName(models.TextChoices):
    PAGE_VIEW = "page_view", "Page View"
    RATING_FORM_OPENED = "rating_form_opened", "Rating Form Opened"
    RATING_EDIT_OPENED = "rating_edit_opened", "Rating Edit Opened"
    PRODUCT_MENU_OPENED = "product_menu_opened", "Product Menu Opened"
    SCHEDULE_OPENED = "schedule_opened", "Schedule Opened"


class RatingFormSource(models.TextChoices):
    COURSE_PAGE = "course_page", "Course Page"
    MY_RATINGS = "my_ratings", "My Ratings"
    AFTER_REVIEW = "after_review", "After Review"
    RATE_NEXT = "rate_next", "Rate Next"
