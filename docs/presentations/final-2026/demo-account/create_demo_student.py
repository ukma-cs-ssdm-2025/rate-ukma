# Creates or refreshes the demo student for the final defense, on staging or live.
# Run inside the backend container with `manage.py shell` (README.md next to this file has the commands).
#
# Environment:
#   DEMO_STUDENT_PASSWORD  required; never printed
#   DEMO_STUDENT_STAFF     "1" on staging only: staging admits staff, superusers and listed emails
#                          (ADMINS_ONLY_ACCESS); a staff user without permissions sees nothing in /admin
#   DEMO_STUDENT_LOOKALIKE_EMAIL  optional: the email of the teammate who runs the demo, with her
#                          consent. The demo account takes her first and last name and a copy of her
#                          avatar, so the screen looks like her own account. Never written to the repo.
#
# The account is not hers: username demo-student, email on example.invalid, so Microsoft sign-in can
# never match it, and it signs in only with the password (Ctrl+Shift+D on /login).
# It is a second-year «Комп`ютерні науки» bachelor (programme started 2025). Its courses are the ones
# most of the real 2025 cohort is enrolled in (counted, nobody's enrolments copied): first year to
# rate, this fall as current. No ratings, no plan. fe_personal_plan is on for this user only.
# Safe to run again: it clears the demo student's plan, and stops if the account already rated.
import os
import uuid

from django.core.files.base import ContentFile

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Count
from waffle.models import Flag

from rating_app.models import CourseOffering, Enrollment, PlannedCourse, Speciality, Student
from rating_app.models.choices import EducationLevel, EnrollmentStatus

USERNAME = "demo-student"
EMAIL = "demo-student@example.invalid"
SPECIALITY = "Комп`ютерні науки"
START_YEAR = 2025
# (semester year, term): first year 2025–2026 to rate, then this fall, 2026–2027.
SEMESTERS = (
    (2025, "FALL"),
    (2026, "SPRING"),
    (2026, "FALL"),
)
MIN_SHARE = 0.5  # a course at least half of the cohort takes: compulsory in practice
MAX_PER_SEMESTER = 6

password = os.environ["DEMO_STUDENT_PASSWORD"]
staff = os.environ.get("DEMO_STUDENT_STAFF") == "1"
lookalike_email = os.environ.get("DEMO_STUDENT_LOOKALIKE_EMAIL", "").strip()
first_name, last_name, avatar_bytes, avatar_ext = "Демо", "Студент", None, ""
if lookalike_email:
    lookalike = Student.objects.filter(email__iexact=lookalike_email).exclude(user__username=USERNAME)
    if lookalike.count() != 1:
        raise SystemExit(f"expected one student with the lookalike email, found {lookalike.count()}")
    lookalike = lookalike.get()
    first_name, last_name = lookalike.first_name, lookalike.last_name
    if lookalike.avatar:
        # A copy, never her file: her next Microsoft sign-in deletes her old avatar file.
        with lookalike.avatar.open("rb") as source:
            avatar_bytes = source.read()
        avatar_ext = os.path.splitext(lookalike.avatar.name)[1] or ".jpg"
speciality = Speciality.objects.get(name=SPECIALITY)
cohort = Student.objects.filter(
    speciality=speciality,
    program_start_academic_year_start=START_YEAR,
    education_level=EducationLevel.BACHELOR,
).exclude(user__username=USERNAME)
cohort_size = cohort.count()
if cohort_size < 10:
    raise SystemExit(f"cohort too small ({cohort_size}), check SPECIALITY and START_YEAR")
# everyone=False switches the flag off for all, whatever its user list says (docs/feature-flags.md).
# Stop before any write: the account would sign in without the plan. Never switch it on for all here.
flag = Flag.objects.get(name="fe_personal_plan")
if flag.everyone is False:
    raise SystemExit(
        "fe_personal_plan is off for everyone (everyone=False), so a per-user grant does nothing. "
        "Set it back to per-user mode first (in /admin, Waffle > Flags > fe_personal_plan, "
        "Everyone = Unknown; the waffle_flag command cannot clear it), then run this again."
    )

new_avatar = None
try:
    with transaction.atomic():
        user, created = User.objects.get_or_create(
            username=USERNAME,
            defaults={"email": EMAIL},
        )
        if user.email != EMAIL:
            raise SystemExit(f"{USERNAME} exists with another email, not touching it")
        user.is_staff = staff
        user.is_superuser = False
        user.is_active = True
        user.first_name, user.last_name = first_name, last_name
        user.set_password(password)
        user.save()

        student, _ = Student.objects.update_or_create(
            user=user,
            defaults={
                "first_name": first_name,
                "last_name": last_name,
                "patronymic": "",
                "email": EMAIL,
                "education_level": EducationLevel.BACHELOR,
                "speciality": speciality,
                "program_start_academic_year_start": START_YEAR,
            },
        )
        if student.ratings.exists():
            raise SystemExit("the demo student already has ratings: delete them in /admin first")
        PlannedCourse.objects.filter(student=student).delete()
        old_avatar = student.avatar.name if student.avatar else None
        if avatar_bytes is not None:
            student.avatar.save(f"demo-student-{uuid.uuid4().hex[:8]}{avatar_ext}", ContentFile(avatar_bytes))
            new_avatar = student.avatar.name
        else:
            student.avatar = None
            student.save(update_fields=["avatar"])
        if old_avatar and old_avatar != student.avatar.name:
            # Files live outside the transaction: drop the old one only once the new row is committed.
            transaction.on_commit(lambda: student.avatar.storage.delete(old_avatar))

        picked = []
        for year, term in SEMESTERS:
            rows = (
                Enrollment.objects.filter(
                    student__in=cohort,
                    offering__semester__year=year,
                    offering__semester__term=term,
                    status__in=(EnrollmentStatus.ENROLLED, EnrollmentStatus.FORCED),
                )
                .values("offering")
                .annotate(n=Count("student", distinct=True))
                .filter(n__gte=cohort_size * MIN_SHARE)
                .order_by("-n", "offering__code")[:MAX_PER_SEMESTER]
            )
            picked += [r["offering"] for r in rows]

        Enrollment.objects.filter(student=student).exclude(offering_id__in=picked).delete()
        for offering_id in picked:
            Enrollment.objects.get_or_create(
                student=student,
                offering_id=offering_id,
                defaults={"status": EnrollmentStatus.ENROLLED},
            )

        flag.users.add(user)
except BaseException:
    # Rolled back: the row keeps the old avatar, so the new file would be an orphan.
    if new_avatar:
        student.avatar.storage.delete(new_avatar)
    raise

print(
    f"{'created' if created else 'refreshed'} {USERNAME}: staff={staff}, cohort {cohort_size}, "
    f"lookalike={'yes' if lookalike_email else 'no'}, avatar={student.avatar.name or 'none'}"
)
for o in CourseOffering.objects.filter(id__in=picked).select_related("course", "semester").order_by(
    "semester__year", "semester__term", "code"
):
    print(f"  {o.semester.year} {o.semester.term:6} {o.code}  {o.course.title}")
