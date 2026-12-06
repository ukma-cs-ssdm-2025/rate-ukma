import pytest

FLAGS_URL = "/api/v1/flags/"


@pytest.mark.django_db
@pytest.mark.integration
def test_flags_accessible_anonymously(api_client, settings):
    settings.PUBLIC_FEATURE_FLAGS = ["fe_example"]

    response = api_client.get(FLAGS_URL)

    assert response.status_code == 200
    assert "fe_example" in response.json()["flags"]
