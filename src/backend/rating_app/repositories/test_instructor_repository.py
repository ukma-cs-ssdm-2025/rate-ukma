from uuid import uuid4

import pytest

from rating_app.application_schemas.instructor import Instructor as InstructorDTO
from rating_app.ioc_container.repositories import instructor_mapper
from rating_app.models.choices import EducationLevel
from rating_app.repositories.instructor_repository import (
    InstructorRepository,
    current_academic_year_start,
)


@pytest.fixture
def repo():
    return InstructorRepository(instructor_mapper())


@pytest.mark.django_db
@pytest.mark.integration
def test_get_or_create_handles_empty_patronymic(repo):
    data = InstructorDTO(
        id=uuid4(),
        first_name="Jane",
        last_name="Smith",
        patronymic="",
        email="jane.smith@ukma.edu.ua",
    )

    instructor, created = repo.get_or_create(data)

    assert created is True
    assert instructor.patronymic == ""
    assert instructor.email == "jane.smith@ukma.edu.ua"


@pytest.mark.django_db
@pytest.mark.integration
def test_get_or_create_with_return_model_returns_orm_model(repo):
    data = InstructorDTO(
        id=uuid4(),
        first_name="John",
        last_name="Doe",
        patronymic="Michael",
        email="john.doe@ukma.edu.ua",
    )

    instructor, created = repo.get_or_create(data, return_model=True)

    assert created is True
    # Verify it's an ORM model (has save method)
    assert hasattr(instructor, "save")


@pytest.mark.django_db
@pytest.mark.integration
def test_get_or_create_is_idempotent_on_email(repo):
    data = InstructorDTO(
        id=uuid4(),
        first_name="Alex",
        last_name="Kovalenko",
        patronymic="",
        email="a.kovalenko@ukma.edu.ua",
    )

    first, created_first = repo.get_or_create(data)
    second, created_second = repo.get_or_create(data)

    assert created_first is True
    assert created_second is False
    assert first.id == second.id


def test_get_many_by_ids_with_empty_list_returns_empty(repo):
    assert repo.get_many_by_ids([]) == []


@pytest.mark.django_db
@pytest.mark.integration
def test_list_ranked_orders_cyrillic_before_latin_at_equal_mentions(repo, instructor_factory):
    # No ratings => equal (zero) mentions, so script ordering decides:
    # Cyrillic names come before Latin ones, each group alphabetical.
    latin_a = instructor_factory(first_name="Anna", last_name="Adams")
    cyrillic_ya = instructor_factory(first_name="Юрій", last_name="Яременко")
    cyrillic_a = instructor_factory(first_name="Андрій", last_name="Андрієнко")
    latin_z = instructor_factory(first_name="Zach", last_name="Zorin")

    ranked = list(repo.list_ranked())

    assert [i.id for i in ranked] == [
        cyrillic_a.id,
        cyrillic_ya.id,
        latin_a.id,
        latin_z.id,
    ]


@pytest.mark.django_db
@pytest.mark.integration
def test_list_ranked_mentioned_only_drops_never_rated(repo, instructor_factory, rating_factory):
    rated = instructor_factory(last_name="Rated")
    never_rated = instructor_factory(last_name="NeverRated")
    rating_factory().instructors.add(rated)

    ranked_ids = {i.id for i in repo.list_ranked(mentioned_only=True)}

    assert rated.id in ranked_ids
    assert never_rated.id not in ranked_ids


@pytest.mark.django_db
@pytest.mark.integration
def test_list_ranked_without_mentioned_only_keeps_never_rated(
    repo, instructor_factory, rating_factory
):
    rated = instructor_factory(last_name="Rated")
    never_rated = instructor_factory(last_name="NeverRated")
    rating_factory().instructors.add(rated)

    ranked_ids = {i.id for i in repo.list_ranked()}

    assert rated.id in ranked_ids
    assert never_rated.id in ranked_ids


@pytest.mark.django_db
@pytest.mark.integration
def test_list_ranked_search_reveals_unrated_current_bachelor_student(
    repo, instructor_factory, student_factory
):
    # Searching must find them, or they could never be picked and so could never
    # earn the rating that would reveal them.
    email = "searchable.bachelor@ukma.edu.ua"
    instructor = instructor_factory(email=email, last_name="Небачений")
    student_factory(
        email=email,
        education_level=EducationLevel.BACHELOR,
        program_start_academic_year_start=current_academic_year_start() - 1,
    )

    assert instructor.id not in {i.id for i in repo.list_ranked()}
    assert instructor.id in {i.id for i in repo.list_ranked(search="Небачений")}


@pytest.mark.django_db
@pytest.mark.integration
def test_list_ranked_keeps_current_bachelor_student_when_rated(
    repo, instructor_factory, student_factory, rating_factory
):
    # A rated instructor is never hidden, even if they match a current student.
    email = "rated.bachelor@ukma.edu.ua"
    instructor = instructor_factory(email=email)
    student_factory(
        email=email,
        education_level=EducationLevel.BACHELOR,
        program_start_academic_year_start=current_academic_year_start(),
    )
    rating_factory().instructors.add(instructor)

    assert instructor.id in {i.id for i in repo.list_ranked()}


@pytest.mark.django_db
@pytest.mark.integration
def test_list_ranked_keeps_master_current_student(repo, instructor_factory, student_factory):
    # Masters routinely teach practicums, so current master students stay.
    email = "current.master@ukma.edu.ua"
    instructor = instructor_factory(email=email)
    student_factory(
        email=email,
        education_level=EducationLevel.MASTER,
        program_start_academic_year_start=current_academic_year_start(),
    )

    assert instructor.id in {i.id for i in repo.list_ranked()}


@pytest.mark.django_db
@pytest.mark.integration
def test_list_ranked_keeps_graduated_bachelor(repo, instructor_factory, student_factory):
    # Started long enough ago to have graduated a 4-year bachelor: kept.
    email = "alumnus@ukma.edu.ua"
    instructor = instructor_factory(email=email)
    student_factory(
        email=email,
        education_level=EducationLevel.BACHELOR,
        program_start_academic_year_start=current_academic_year_start() - 6,
    )

    assert instructor.id in {i.id for i in repo.list_ranked()}
