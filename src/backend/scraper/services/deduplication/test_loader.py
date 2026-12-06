import pytest

from scraper.models import ParsedCourseDetails
from scraper.services.deduplication.base import DataValidationError
from scraper.services.deduplication.loader import CourseLoader


def test_course_loader_validation_error_missing_id(course_loader, temp_missing_id_file):
    # Act & Assert
    with pytest.raises(DataValidationError):
        course_loader.process(temp_missing_id_file)

    # Cleanup
    temp_missing_id_file.unlink()


def test_course_loader_skips_invalid_courses_when_enabled(
    temp_input_file,
    temp_missing_title_file,
    tmp_path,
):
    combined_file = tmp_path / "combined.jsonl"
    valid_content = temp_input_file.read_text(encoding="utf-8")
    invalid_content = temp_missing_title_file.read_text(encoding="utf-8")
    if not valid_content.endswith("\n"):
        valid_content += "\n"
    combined_file.write_text(valid_content + invalid_content, encoding="utf-8")
    tolerant_loader = CourseLoader(skip_invalid_courses=True)

    result = tolerant_loader.process(combined_file)

    assert len(result) == 2
    assert all(isinstance(course, ParsedCourseDetails) for course in result)
