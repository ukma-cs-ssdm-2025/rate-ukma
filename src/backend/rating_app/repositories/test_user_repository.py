import pytest

from rating_app.repositories.user_repository import UserRepository


@pytest.fixture
def repo():
    return UserRepository()


@pytest.mark.django_db
@pytest.mark.integration
def test_get_by_email_finds_a_user_in_another_letter_case(repo, user_factory):
    user = user_factory(email="Test.Student@example.test")

    assert repo.get_by_email("test.student@example.test") == user


@pytest.mark.django_db
@pytest.mark.integration
def test_get_by_email_prefers_the_exact_address_over_case_duplicates(repo, user_factory):
    exact = user_factory(email="admin@example.test")
    user_factory(email="Admin@example.test")

    assert repo.get_by_email("admin@example.test") == exact


@pytest.mark.django_db
@pytest.mark.integration
def test_get_by_email_returns_none_for_case_duplicates_without_an_exact_match(repo, user_factory):
    user_factory(email="Admin@example.test")
    user_factory(email="ADMIN@example.test")

    assert repo.get_by_email("admin@example.test") is None


@pytest.mark.django_db
@pytest.mark.integration
def test_get_by_email_returns_none_when_no_user_has_the_address(repo):
    assert repo.get_by_email("nobody@example.test") is None
