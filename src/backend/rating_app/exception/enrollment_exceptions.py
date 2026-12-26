from rest_framework.exceptions import NotFound


class EnrollmentNotFoundError(NotFound):
    default_detail = "Enrollment not found"
    default_code = "enrollment_not_found"
