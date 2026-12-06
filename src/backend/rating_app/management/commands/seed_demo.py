"""Fill a local database for a demo or a grader: catalog, ratings and two accounts.

Runs `generate_mock_data` when the catalog is empty, then adds a student who
signs in with a password and has courses both rated and still to rate, a
superuser, and turns on the public feature flags. Safe to run again.
"""

from __future__ import annotations

import random
from datetime import date

from django.conf import settings
from django.contrib.auth.models import User
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from decouple import config
from waffle.models import Flag

from rating_app.models import (
    Course,
    CourseOffering,
    Enrollment,
    Rating,
    Semester,
    Speciality,
    Student,
)
from rating_app.models.choices import EducationLevel, EnrollmentStatus, SemesterTerm
from rating_app.sync.handlers.mapping import recompute_aggregates

STUDENT_USERNAME = "student"
STUDENT_PASSWORD = "student"
ADMIN_USERNAME = "admin"
ADMIN_PASSWORD = "admin"
MOCK_SEED = 991
DEMO_FLAGS = ("fe_feed", "fe_rate_flow", "fe_course_instructors", "fe_personal_plan")

# Informatics courses the demo student took; the last ones are left to rate.
TAKEN = (
    ("Бази даних та системи управління", 5, 4, "Багато практики з SQL, дуже корисно."),
    ("Функціональне програмування", 4, 5, "Складно, але відкриває голову. Haskell топ."),
    ("Теорія ймовірностей та математична статистика", 4, 3, ""),
    ("Машинне навчання", 3, 5, "Найкорисніший курс за весь бакалаврат."),
    ("Логічне програмування", None, None, None),
    ("Основи штучного інтелекту", None, None, None),
    ("Системний аналіз", None, None, None),
)


class Command(BaseCommand):
    help = "Seed a local demo: mock catalog, a student and an admin who sign in with a password."

    def handle(self, *args, **options) -> None:
        environment = getattr(settings, "ENVIRONMENT", None) or config("ENVIRONMENT", default="")
        if not settings.DEBUG or environment in ("staging", "live"):
            raise CommandError("seed_demo is for local databases only.")

        if not Course.objects.exists():
            # A fixed seed: the video and a live demo show the same numbers every run.
            call_command("generate_mock_data", seed=MOCK_SEED)

        past = CourseOffering.objects.exclude(semester__year__gte=2027)
        missing = [t for t, *_ in TAKEN if not past.filter(course__title=t).exists()]
        if missing or not Speciality.objects.exists():
            raise CommandError(
                "seed_demo needs the mock catalogue; run it on an empty database. "
                f"Missing: {', '.join(missing) or 'specialities'}"
            )

        with transaction.atomic():
            for name in DEMO_FLAGS:
                Flag.objects.update_or_create(name=name, defaults={"everyone": True})
            self._current_semester()
            self._admin()
            student = self._student()
            self._enrol(student)
            # Mock ratings skip RatingService, so the course averages are still zero.
            for course_id in Course.objects.values_list("id", flat=True):
                recompute_aggregates(course_id)

        self.stdout.write(
            self.style.SUCCESS(
                "\nДемо готове.\n"
                f"  Студент: {STUDENT_USERNAME} / {STUDENT_PASSWORD}\n"
                f"  Адмін:   {ADMIN_USERNAME} / {ADMIN_PASSWORD}\n"
            )
        )

    def _current_semester(self) -> None:
        # Mock data stops at 2026; without today's semester «Мої оцінки» fails.
        today = date.today()
        if today.month >= 9:
            term = SemesterTerm.FALL
        elif today.month < 5:
            term = SemesterTerm.SPRING
        else:
            term = SemesterTerm.SUMMER
        Semester.objects.get_or_create(year=today.year, term=term)

    def _admin(self) -> None:
        user, _ = User.objects.get_or_create(
            username=ADMIN_USERNAME,
            defaults={"email": "demo.admin@ukma.edu.ua"},
        )
        user.is_staff = True
        user.is_superuser = True
        user.set_password(ADMIN_PASSWORD)
        user.save()

    def _student(self) -> Student:
        user, _ = User.objects.get_or_create(
            username=STUDENT_USERNAME,
            defaults={
                "email": "o.kovalenko@ukma.edu.ua",
                "first_name": "Олена",
                "last_name": "Коваленко",
            },
        )
        user.set_password(STUDENT_PASSWORD)
        user.save()
        student, _ = Student.objects.update_or_create(
            user=user,
            defaults={
                "first_name": "Олена",
                "last_name": "Коваленко",
                "patronymic": "Ігорівна",
                "email": user.email,
                "education_level": EducationLevel.BACHELOR,
                "speciality": Speciality.objects.filter(name="Комп'ютерні науки").first()
                or Speciality.objects.first(),
                "program_start_academic_year_start": 2023,
            },
        )
        return student

    def _enrol(self, student: Student) -> None:
        rng = random.Random(7)
        for title, difficulty, usefulness, comment in TAKEN:
            offering = (
                CourseOffering.objects.filter(course__title=title)
                .exclude(semester__year__gte=2027)
                .order_by("-semester__year", "-semester__term", "code")
                .first()
            )
            if offering is None:
                raise CommandError(
                    f"No offering of «{title}»: seed_demo needs the mock catalogue, "
                    "run it on an empty database."
                )
            Enrollment.objects.get_or_create(
                student=student,
                offering=offering,
                defaults={"status": EnrollmentStatus.ENROLLED},
            )
            rated = Rating.objects.filter(student=student, course_offering=offering).exists()
            if difficulty is None or rated:
                continue
            Rating.objects.create(
                student=student,
                course_offering=offering,
                difficulty=difficulty,
                usefulness=usefulness,
                comment=comment or "",
                is_anonymous=rng.random() < 0.5,
            )
        call_command("rebuild_feed_index")
