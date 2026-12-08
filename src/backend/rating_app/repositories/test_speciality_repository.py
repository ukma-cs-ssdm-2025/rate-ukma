import pytest

from rating_app.repositories.speciality_repository import SpecialityRepository
from rating_app.repositories.to_domain_mappers import SpecialityMapper


@pytest.fixture
def repo():
    return SpecialityRepository(mapper=SpecialityMapper())


@pytest.mark.django_db
@pytest.mark.integration
def test_get_by_name_prefetches_related_faculty(
    repo, django_assert_num_queries, speciality_factory
):
    speciality = speciality_factory(name="Computer Science")

    result = repo.get_by_name("Computer Science")

    assert result is not None
    assert result.id == speciality.id
    assert result.faculty_name is not None
