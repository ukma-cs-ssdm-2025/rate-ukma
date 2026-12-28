import pytest

from rating_app.application_schemas.personal_plan import CourseAttendance
from rating_app.models.choices import EducationLevel, EnrollmentStatus, SemesterTerm
from rating_app.repositories import PersonalPlanRepository
from rating_app.repositories.to_domain_mappers import PlanCourseSourceMapper, PlanOfferingMapper


@pytest.fixture
def repo():
    offering_mapper = PlanOfferingMapper()
    return PersonalPlanRepository(
        course_mapper=PlanCourseSourceMapper(offering_mapper), offering_mapper=offering_mapper
    )


@pytest.mark.django_db
@pytest.mark.integration
def test_get_speciality_attendance_counts_spring_in_the_academic_year_it_ends(
    repo, student_factory, course_offering_factory, semester_factory, enrollment_factory
):
    student = student_factory()
    offering = course_offering_factory(
        semester=semester_factory(year=2025, term=SemesterTerm.SPRING)
    )
    enrollment_factory(student=student, offering=offering, status=EnrollmentStatus.ENROLLED)

    attendance = repo.get_speciality_attendance(student.speciality_id, EducationLevel.BACHELOR)

    assert attendance == [
        CourseAttendance(
            student_id=student.id, course_id=offering.course_id, academic_year_start=2024
        )
    ]


@pytest.mark.django_db
@pytest.mark.integration
def test_get_speciality_attendance_skips_dropped_courses_and_other_levels(
    repo, student_factory, course_offering_factory, enrollment_factory
):
    bachelor = student_factory()
    master = student_factory(speciality=bachelor.speciality, education_level=EducationLevel.MASTER)
    enrollment_factory(student=bachelor, status=EnrollmentStatus.DROPPED)
    enrollment_factory(student=master, status=EnrollmentStatus.ENROLLED)

    assert repo.get_speciality_attendance(bachelor.speciality_id, EducationLevel.BACHELOR) == []


@pytest.mark.django_db
@pytest.mark.integration
def test_get_speciality_attendance_leaves_out_bachelor_courses_of_master_students(
    repo, student_factory, course_factory, course_offering_factory, enrollment_factory
):
    master = student_factory(education_level=EducationLevel.MASTER)
    for level in (EducationLevel.BACHELOR, EducationLevel.MASTER):
        offering = course_offering_factory(course=course_factory(education_level=level))
        enrollment_factory(student=master, offering=offering, status=EnrollmentStatus.ENROLLED)

    attendance = repo.get_speciality_attendance(master.speciality_id, EducationLevel.MASTER)

    assert [row.course_id for row in attendance] == [offering.course_id]


@pytest.mark.django_db
@pytest.mark.integration
def test_get_offerings_with_enrollments_leaves_out_offerings_nobody_attended(
    repo, course_offering_factory, enrollment_factory
):
    attended = enrollment_factory(status=EnrollmentStatus.ENROLLED).offering
    dropped = enrollment_factory(status=EnrollmentStatus.DROPPED).offering
    empty = course_offering_factory()

    assert repo.get_offerings_with_enrollments([attended.id, dropped.id, empty.id]) == {attended.id}
