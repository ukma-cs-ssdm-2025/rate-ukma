import pytest

from rating_app.models.choices import SemesterTerm
from rating_app.repositories.student_stats_repository import StudentStatisticsRepository
from rating_app.repositories.to_domain_mappers import StudentMapper


@pytest.fixture
def rated_with_two_instructors(
    course_factory,
    semester_factory,
    course_offering_factory,
    enrollment_factory,
    rating_factory,
    instructor_factory,
):
    def _rated(student):
        course = course_factory()
        semester = semester_factory(term=SemesterTerm.SPRING, year=2025)
        offering = course_offering_factory(course=course, semester=semester)
        enrollment_factory(student=student, offering=offering)
        rating = rating_factory(student=student, course_offering=offering)
        first = instructor_factory(first_name="Олена", patronymic="Ігорівна", last_name="Коваленко")
        second = instructor_factory(first_name="Іван", patronymic="Петрович", last_name="Петренко")
        rating.instructors.set([first, second])
        return rating, first, second

    return _rated


@pytest.fixture
def repo():
    return StudentStatisticsRepository(mapper=StudentMapper())


# Tests for get_by_student method


@pytest.mark.django_db
@pytest.mark.integration
def test_get_by_student_returns_enrolled_courses(
    repo,
    student_factory,
    course_factory,
    semester_factory,
    course_offering_factory,
    enrollment_factory,
):
    # Arrange
    student = student_factory()
    course = course_factory(title="Enrolled Course")
    semester = semester_factory(term=SemesterTerm.FALL, year=2024)
    offering = course_offering_factory(course=course, semester=semester)
    enrollment_factory(student=student, offering=offering)

    # Act
    result = repo.get_rating_stats(student_id=str(student.id))

    # Assert
    assert isinstance(result, list)
    assert len(result) == 1
    assert result[0]["id"] == str(course.id)
    assert len(result[0]["offerings"]) == 1
    assert result[0]["offerings"][0]["id"] == str(offering.id)
    assert result[0]["offerings"][0]["year"] == 2024
    assert result[0]["offerings"][0]["season"] == SemesterTerm.FALL
    assert result[0]["offerings"][0]["rated"] is None


# Enrollment-status tests for get_by_student (mirror detailed tests)


# Tests for get_detailed_by_student method


@pytest.mark.django_db
@pytest.mark.integration
def test_get_detailed_by_student_includes_rating_with_created_at(
    repo,
    student_factory,
    course_factory,
    semester_factory,
    course_offering_factory,
    enrollment_factory,
    rating_factory,
):
    # Arrange
    student = student_factory()
    course = course_factory(title="Rated Course")
    semester = semester_factory(term=SemesterTerm.SPRING, year=2025)
    offering = course_offering_factory(course=course, semester=semester)
    enrollment_factory(student=student, offering=offering)
    rating = rating_factory(
        student=student, course_offering=offering, difficulty=4, usefulness=5, comment="Excellent!"
    )

    # Act
    result = repo.get_detailed_rating_stats(student_id=str(student.id))

    # Assert
    assert len(result) == 1
    assert result[0]["rated"]["difficulty"] == 4
    assert result[0]["rated"]["usefulness"] == 5
    assert result[0]["rated"]["comment"] == "Excellent!"
    assert result[0]["rated"]["created_at"] == rating.created_at


@pytest.mark.django_db
@pytest.mark.integration
def test_get_detailed_by_student_excludes_other_students(
    repo, student_factory, course_factory, course_offering_factory, enrollment_factory
):
    # Arrange
    student1 = student_factory()
    student2 = student_factory()

    course1 = course_factory(title="Student 1 Course")
    offering1 = course_offering_factory(course=course1)
    enrollment_factory(student=student1, offering=offering1)

    course2 = course_factory(title="Student 2 Course")
    offering2 = course_offering_factory(course=course2)
    enrollment_factory(student=student2, offering=offering2)

    # Act
    result = repo.get_detailed_rating_stats(student_id=str(student1.id))

    # Assert
    assert len(result) == 1
    assert result[0]["course_id"] == str(course1.id)


@pytest.mark.django_db
@pytest.mark.integration
def test_get_rating_stats_includes_m2m_instructors(
    repo, student_factory, rated_with_two_instructors
):
    student = student_factory()
    rating, first, second = rated_with_two_instructors(student)

    result = repo.get_rating_stats(student_id=str(student.id))

    rated = result[0]["offerings"][0]["rated"]
    assert rated["id"] == str(rating.id)
    instructors_by_id = {i["id"]: i for i in rated["instructors"]}
    assert set(instructors_by_id) == {str(first.id), str(second.id)}
    assert instructors_by_id[str(first.id)]["last_name"] == "Коваленко"
    assert instructors_by_id[str(first.id)]["patronymic"] == "Ігорівна"


@pytest.mark.django_db
@pytest.mark.integration
def test_get_detailed_by_student_includes_faculty_name(
    repo,
    student_factory,
    course_factory,
    semester_factory,
    course_offering_factory,
    enrollment_factory,
):
    student = student_factory()
    course = course_factory(title="Faculty Course")
    semester = semester_factory(term=SemesterTerm.FALL, year=2024)
    offering = course_offering_factory(course=course, semester=semester)
    enrollment_factory(student=student, offering=offering)

    # Act
    result = repo.get_detailed_rating_stats(student_id=str(student.id))

    # Assert
    assert len(result) == 1
    assert result[0]["faculty_name"] == course.department.faculty.name
