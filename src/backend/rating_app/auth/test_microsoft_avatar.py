from unittest.mock import patch

import pytest
import requests

from rating_app.auth.microsoft_avatar import fetch_microsoft_avatar


def _photo_response(status_code: int) -> requests.Response:
    response = requests.Response()
    response.status_code = status_code
    response.headers["content-type"] = "image/jpeg"
    response._content = b"photo"
    return response


@pytest.mark.parametrize(
    "outcome",
    [_photo_response(404), _photo_response(500), requests.ConnectionError()],
    ids=["no-photo", "server-error", "no-connection"],
)
def test_fetch_microsoft_avatar_returns_none_when_the_download_fails(outcome):
    with patch("requests.Session.request", side_effect=[outcome]):
        assert fetch_microsoft_avatar("token") is None
