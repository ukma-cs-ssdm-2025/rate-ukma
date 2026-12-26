import pytest

from scraper.models import ParsedCourseDetails
from scraper.models.deduplicated import (
    CourseTypeKind,
    EducationLevel,
    EnrollmentStatus,
    PracticeType,
)
from scraper.services.deduplication.base import DataValidationError
from scraper.services.deduplication.extractors import (
    CourseLimitsExtractor,
    DescriptionExtractor,
    EducationLevelExtractor,
    PracticeTypeExtractor,
    SemesterExtractor,
    SpecialtyExtractor,
    StudentExtractor,
)

BASE_TEST_COURSE = {
    "url": "https://my.ukma.edu.ua/course/550001",
    "title": "Test Course",
    "id": "550001",
    "academic_year": "2025–2026",
    "semesters": ["Семестр 1"],
    "credits": None,
    "hours": None,
    "year": None,
    "specialties": [],
    "students": [],
}


def test_semester_extractor_missing_academic_year():
    # Arrange
    extractor = SemesterExtractor()
    course_data = BASE_TEST_COURSE.copy()
    course_data["academic_year"] = ""
    course_data["semesters"] = ["Семестр 5"]

    course = ParsedCourseDetails(**course_data)

    # Act & Assert
    with pytest.raises(DataValidationError, match="Course 550001 missing required academic_year"):
        extractor.extract(course)


def test_semester_extractor_missing_semesters():
    # Arrange
    extractor = SemesterExtractor()
    course_data = BASE_TEST_COURSE.copy()
    course_data["semesters"] = []

    course = ParsedCourseDetails(**course_data)

    # Act
    result = extractor.extract(course)

    # Assert
    assert result == []


def test_semester_extractor_invalid_year():
    # Arrange
    extractor = SemesterExtractor()
    course_data = BASE_TEST_COURSE.copy()
    course_data["academic_year"] = "invalid-year"
    course_data["semesters"] = ["Семестр 3"]

    course = ParsedCourseDetails(**course_data)

    # Act & Assert
    with pytest.raises(DataValidationError, match="Academic year must contain exactly 2 years"):
        extractor.extract(course)


def test_student_extractor_success(sample_course):
    # Arrange
    extractor = StudentExtractor()

    # Act
    result = extractor.extract(sample_course)

    # Assert
    assert result is not None
    assert len(result) == 2

    student1 = result[0].student
    assert student1.last_name == "Петренко"
    assert student1.first_name == "Олександр"
    assert student1.patronymic == "Петрович"
    assert student1.index == "1"
    assert result[0].status == EnrollmentStatus.ENROLLED

    student2 = result[1].student
    assert student2.last_name == "Коваленко"
    assert student2.first_name == "Марія"
    assert student2.patronymic == "Сергіївна"
    assert student2.index == "2"
    assert result[1].status == EnrollmentStatus.DROPPED


@pytest.mark.parametrize(
    ("raw_status", "expected"),
    [
        ("записано", EnrollmentStatus.ENROLLED),
        ("не навчається", EnrollmentStatus.ENROLLED),
        ("виписано", EnrollmentStatus.DROPPED),
        ("примусово", EnrollmentStatus.FORCED),
        ("невідомо", EnrollmentStatus.ENROLLED),
        ("", EnrollmentStatus.ENROLLED),
    ],
)
def test_student_extractor_status_mapping(raw_status, expected):
    extractor = StudentExtractor()
    course = ParsedCourseDetails(
        url="https://my.ukma.edu.ua/course/1",
        title="Test",
        id="1",
        academic_year="2025–2026",
        semesters=["Семестр 1"],
        students=[{"index": "1", "name": "Тест Тест Тест", "status": raw_status}],
    )
    result = extractor.extract(course)
    assert len(result) == 1
    assert result[0].status == expected


def test_student_extractor_preserves_speciality_email_and_program_start_year():
    extractor = StudentExtractor()
    course = ParsedCourseDetails(
        url="https://my.ukma.edu.ua/course/1",
        title="Test",
        id="1",
        education_level="Бакалавр",
        academic_year="2025–2026",
        semesters=["Семестр 5"],
        students=[
            {
                "index": "1",
                "name": "Приклад Олекса Тестович",
                "course": "3",
                "specialty": "Комп`ютерні науки",
                "email": "o.pryklad@example.com",
                "status": "записано",
            }
        ],
    )

    result = extractor.extract(course)

    assert len(result) == 1
    student = result[0].student
    assert student.speciality == "Комп`ютерні науки"
    assert student.email == "o.pryklad@example.com"
    assert student.education_level == EducationLevel.BACHELOR
    assert student.program_start_academic_year_start == 2025


def test_specialty_extractor_multiple_specialties(sample_course_data_dict):
    extractor = SpecialtyExtractor()
    course = ParsedCourseDetails(**sample_course_data_dict)
    result = extractor.extract(course)

    assert len(result) == 2


def test_specialty_extractor_unknown_type_returns_none_type_kind():
    extractor = SpecialtyExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "education_level": "Бакалавр",
        "academic_year": "2025–2026",
        "semesters": ["Семестр 1"],
        "specialties": [{"specialty": "Програмна інженерія", "type": "Невідомий рівень"}],
    }
    course = ParsedCourseDetails(**course_data)
    result = extractor.extract(course)

    assert len(result) == 1
    assert result[0].type == EducationLevel.BACHELOR
    assert result[0].type_kind is None


@pytest.mark.parametrize(
    ("spec_type", "expected_type_kind"),
    [
        ("Обов'язкова", CourseTypeKind.COMPULSORY),
        ("Обов`язкова", CourseTypeKind.COMPULSORY),
        ("Вільного вибору", CourseTypeKind.ELECTIVE),
        ("Професійно-орієнтована", CourseTypeKind.PROF_ORIENTED),
        ("Бакалавр", None),
        ("Магістр", None),
        ("", None),
    ],
)
def test_specialty_extractor_type_kind_mapping(spec_type, expected_type_kind):
    extractor = SpecialtyExtractor()
    course = ParsedCourseDetails(
        url="https://my.ukma.edu.ua/course/1",
        title="Test",
        id="1",
        education_level="Бакалавр",
        academic_year="2025–2026",
        semesters=["Семестр 1"],
        specialties=[{"specialty": "Програмна інженерія", "type": spec_type}],
    )
    result = extractor.extract(course)
    assert len(result) == 1
    assert result[0].type_kind == expected_type_kind


def test_specialty_extractor_education_level_from_course():
    extractor = SpecialtyExtractor()
    course = ParsedCourseDetails(
        url="https://my.ukma.edu.ua/course/1",
        title="Test",
        id="1",
        education_level="Магістр",
        academic_year="2025–2026",
        semesters=["Семестр 1"],
        specialties=[{"specialty": "Інформатика", "type": "Обов'язкова"}],
    )
    result = extractor.extract(course)
    assert len(result) == 1
    assert result[0].type == EducationLevel.MASTER
    assert result[0].type_kind == CourseTypeKind.COMPULSORY


def test_description_extractor_missing_annotation():
    # Arrange
    extractor = DescriptionExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "academic_year": "2025–2026",
        "semesters": ["Семестр 1"],
        "annotation": None,
        "credits": None,
        "hours": None,
        "year": None,
        "specialties": [],
        "students": [],
    }
    course = ParsedCourseDetails(**course_data)

    # Act
    result = extractor.extract(course)

    # Assert
    assert result == ""


def test_education_level_extractor_missing_level():
    # Arrange
    extractor = EducationLevelExtractor()
    course_data = BASE_TEST_COURSE.copy()
    course_data["education_level"] = None
    course = ParsedCourseDetails(**course_data)

    # Act & Assert
    with pytest.raises(DataValidationError, match="Course 550001 missing required education level"):
        extractor.extract(course)


def test_education_level_extractor_unrecognized_level():
    # Arrange
    extractor = EducationLevelExtractor()
    course_data = BASE_TEST_COURSE.copy()
    course_data["education_level"] = "Невідомий рівень"
    course = ParsedCourseDetails(**course_data)

    # Act & Assert
    with pytest.raises(
        DataValidationError,
        match="Course 550001 has unrecognized education level: Невідомий рівень",
    ):
        extractor.extract(course)


def test_practice_type_extractor_seminar_english():
    # Arrange
    extractor = PracticeTypeExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "academic_year": "2025–2026",
        "semesters": ["Семестр 1"],
        "season_details": {
            "Весна": {
                "credits": 4.0,
                "hours_per_week": 3,
                "lecture_hours": 22,
                "practice_type": "SEMINAR",
                "practice_hours": 20,
                "exam_type": "залік",
            }
        },
    }
    course = ParsedCourseDetails(**course_data)

    # Act
    result = extractor.extract(course)

    # Assert
    assert result is not None
    assert result.value == "SEMINAR"


def test_practice_type_extractor_unknown_type_defaults_to_practice():
    # Arrange
    extractor = PracticeTypeExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "academic_year": "2025–2026",
        "semesters": ["Семестр 1"],
        "season_details": {
            "Весна": {
                "credits": 4.0,
                "hours_per_week": 3,
                "lecture_hours": 22,
                "practice_type": "UNKNOWN_TYPE",
                "practice_hours": 20,
                "exam_type": "залік",
            }
        },
    }
    course = ParsedCourseDetails(**course_data)

    # Act
    result = extractor.extract(course)

    # Assert
    assert result is not None
    assert result.value == "PRACTICE"


def test_practice_type_extractor_no_practice_type_in_season_details():
    # Arrange
    extractor = PracticeTypeExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "academic_year": "2025–2026",
        "semesters": ["Семестр 1"],
        "season_details": {
            "Весна": {
                "credits": 4.0,
                "hours_per_week": 3,
                "lecture_hours": 22,
                "practice_hours": 20,
                "exam_type": "залік",
                # practice_type is missing
            }
        },
    }
    course = ParsedCourseDetails(**course_data)

    # Act
    result = extractor.extract(course)

    # Assert
    assert result is not None
    assert result == PracticeType.PRACTICE


def test_course_limits_extractor_missing_limits():
    # Arrange
    extractor = CourseLimitsExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "academic_year": "2025–2026",
        "semesters": ["Семестр 1"],
        "limits": None,
    }
    course = ParsedCourseDetails(**course_data)

    # Act & Assert
    with pytest.raises(DataValidationError, match="Course 550001 missing required limits data"):
        extractor.extract(course)


def test_semester_extractor_new_format_higher_numbers():
    # Arrange
    extractor = SemesterExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "academic_year": "2025–2026",
        "semesters": ["Семестр 3", "Семестр 4", "Семестр 4д"],
    }
    course = ParsedCourseDetails(**course_data)

    # Act
    result = extractor.extract(course)

    # Assert
    assert len(result) == 3
    terms = [semester.term.value for semester in result]

    assert "FALL" in terms
    assert "SPRING" in terms
    assert "SUMMER" in terms

    for semester in result:
        if semester.term.value == "FALL":
            assert semester.year == 2025
        else:
            assert semester.year == 2026


def test_semester_extractor_invalid_semester_label():
    # Arrange
    extractor = SemesterExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "academic_year": "2025–2026",
        "semesters": ["недійсний Семестр"],
    }
    course = ParsedCourseDetails(**course_data)

    # Act
    result = extractor.extract(course)

    # Assert
    assert result == []


def test_semester_extractor_mixed_valid_invalid():
    # Arrange
    extractor = SemesterExtractor()
    course_data = {
        "url": "https://my.ukma.edu.ua/course/550001",
        "title": "Test Course",
        "id": "550001",
        "academic_year": "2025–2026",
        "semesters": ["Семестр 1", "недійсний", "Семестр 2д"],
    }
    course = ParsedCourseDetails(**course_data)

    # Act
    result = extractor.extract(course)

    # Assert
    assert len(result) == 2
    terms = [semester.term.value for semester in result]
    assert "FALL" in terms
    assert "SUMMER" in terms
