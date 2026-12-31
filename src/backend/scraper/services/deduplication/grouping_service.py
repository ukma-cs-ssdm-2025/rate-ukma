from pathlib import Path

import structlog

from scraper.models.deduplicated import DeduplicatedCourse

from ...browser import JSONLWriter
from .grouper import CourseGrouper
from .loader import CourseLoader

logger = structlog.get_logger(__name__)


class CourseGroupingService:
    def group_courses(self, input_path: Path, output_path: Path) -> None:
        logger.info("grouping_started", input_path=str(input_path))

        try:
            courses = CourseLoader(skip_invalid_courses=True).process(input_path)
            grouped_courses = CourseGrouper().group_course_offerings(courses)
            logger.info(
                "grouping_completed_successfully",
                output_count=len(grouped_courses),
            )
            self._save_grouped(grouped_courses, output_path)

        except Exception as e:
            logger.error("grouping_process_failed", error=str(e))
            raise

    def _save_grouped(self, courses: list[DeduplicatedCourse], output_path: Path) -> None:
        writer = JSONLWriter(output_path)
        for course in courses:
            writer.write(course.model_dump_json_compat())
