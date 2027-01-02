from unittest.mock import MagicMock

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

import pytest
from freezegun import freeze_time

from rateukma.caching.patterns import course_ratings_namespace
from rating_app.ioc_container.services import rating_vote_cache_invalidator
from rating_app.models import Notification
from rating_app.models.choices import RatingVoteStrType
from rating_app.tests.semester_dates import (
    DEFAULT_AFTER_MIDTERM_DATE,
    DEFAULT_TERM,
    DEFAULT_YEAR,
)

NOTIFICATIONS_URL = reverse("notification-list")
UNREAD_COUNT_URL = reverse("notification-unread-count")
MARK_READ_URL = reverse("notification-mark-read")


@pytest.fixture
def default_semester(semester_factory):
    return semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)


@pytest.fixture
def enrolled_voter_setup(
    token_client,
    rating_factory,
    student_factory,
    enrollment_factory,
    user_factory,
    default_semester,
):
    author_user = user_factory()
    author_student = student_factory(user=author_user)
    rating = rating_factory(
        student=author_student,
        course_offering__semester=default_semester,
    )
    offering = rating.course_offering
    voter = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=voter)
    return {"rating": rating, "voter": voter, "offering": offering}


def _cast_vote(client, rating_id, vote_type=RatingVoteStrType.UPVOTE):
    url = reverse("course-rating-votes", kwargs={"rating_id": rating_id})
    return client.put(url, data={"vote_type": vote_type}, format="json")


def _remove_vote(client, rating_id):
    return client.delete(f"/api/v1/ratings/{rating_id}/votes/")


def _create_comment(client, rating_id, *, is_anonymous=False, content="Comment"):
    url = reverse("comment-get", kwargs={"rating_id": rating_id})
    return client.post(
        url,
        data={
            "content": content,
            "is_anonymous": is_anonymous,
            "created_at": timezone.now().isoformat(),
        },
        format="json",
    )


def _make_author_client(rating_author):
    client = APIClient()
    client.force_authenticate(user=rating_author.user)
    return client


def _make_client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def test_notifications_unauthenticated(api_client):
    response = api_client.get(NOTIFICATIONS_URL)

    assert response.status_code == 403


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_mark_read_clears_unread_count(
    token_client,
    enrolled_voter_setup,
):
    rating = enrolled_voter_setup["rating"]

    _cast_vote(token_client, rating.id)

    author_client = _make_author_client(rating.student)
    author_client.post(MARK_READ_URL)

    response = author_client.get(UNREAD_COUNT_URL)
    assert response.status_code == 200
    assert response.json()["count"] == 0


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_multiple_votes_on_same_rating_group_together(
    token_client,
    enrolled_voter_setup,
    user_factory,
    student_factory,
    enrollment_factory,
):
    rating = enrolled_voter_setup["rating"]
    offering = enrolled_voter_setup["offering"]

    _cast_vote(token_client, rating.id)

    second_user = user_factory()
    second_student = student_factory(user=second_user)
    enrollment_factory(offering=offering, student=second_student)

    second_client = APIClient()
    second_client.force_authenticate(user=second_user)
    _cast_vote(second_client, rating.id)

    author_client = _make_author_client(rating.student)

    response = author_client.get(NOTIFICATIONS_URL)
    assert response.status_code == 200
    notifications = response.json()

    assert len(notifications) == 1
    assert notifications[0]["count"] == 2
    assert "message" in notifications[0]


@pytest.mark.django_db
@pytest.mark.integration
def test_comment_creates_named_notification_for_rating_author(
    user_factory,
    student_factory,
    rating_factory,
):
    author_user = user_factory()
    author_student = student_factory(user=author_user)
    rating = rating_factory(student=author_student)
    commenter_user = user_factory(first_name="Commenter", last_name="Person")
    commenter_client = _make_client(commenter_user)

    create_response = _create_comment(commenter_client, rating.id)
    assert create_response.status_code == 201
    comment_id = create_response.json()["id"]

    author_client = _make_author_client(author_student)
    response = author_client.get(NOTIFICATIONS_URL)
    assert response.status_code == 200

    notification = response.json()[0]
    assert notification["event_type"] == "RATING_COMMENT_CREATED"
    assert notification["group_key"] == f"RATING_COMMENT_CREATED:{rating.id}:{comment_id}"
    assert notification["count"] == 1
    assert notification["is_unread"] is True
    assert notification["message"] == "Person Commenter прокоментував(-ла) ваш відгук"
    assert notification["rating_id"] == str(rating.id)
    assert notification["course_id"] == str(rating.course_offering.course_id)


@pytest.mark.django_db
@pytest.mark.integration
def test_two_comments_create_separate_notifications(
    user_factory,
    student_factory,
    rating_factory,
):
    author_user = user_factory()
    author_student = student_factory(user=author_user)
    rating = rating_factory(student=author_student)

    first_commenter_client = _make_client(user_factory(first_name="First", last_name="Commenter"))
    second_commenter_client = _make_client(user_factory(first_name="Second", last_name="Commenter"))

    first_response = _create_comment(first_commenter_client, rating.id)
    assert first_response.status_code == 201

    second_response = _create_comment(second_commenter_client, rating.id)
    assert second_response.status_code == 201

    author_client = _make_author_client(author_student)
    response = author_client.get(NOTIFICATIONS_URL)
    assert response.status_code == 200

    notifications = response.json()
    assert len(notifications) == 2
    assert {notification["count"] for notification in notifications} == {1}
    assert {notification["source_object_id"] for notification in notifications} == {
        first_response.json()["id"],
        second_response.json()["id"],
    }

    # messages should be singular (one notification per comment)
    messages = {n["message"] for n in notifications}
    assert messages == {
        "Commenter First прокоментував(-ла) ваш відгук",
        "Commenter Second прокоментував(-ла) ваш відгук",
    }


@pytest.mark.django_db
@pytest.mark.integration
def test_anonymous_comment_notification_hides_commenter_name(
    user_factory,
    student_factory,
    rating_factory,
):
    author_user = user_factory()
    author_student = student_factory(user=author_user)
    rating = rating_factory(student=author_student)
    commenter_user = user_factory(first_name="Hidden", last_name="Person")
    commenter_client = _make_client(commenter_user)

    response = _create_comment(commenter_client, rating.id, is_anonymous=True)
    assert response.status_code == 201

    author_client = _make_author_client(author_student)
    response = author_client.get(NOTIFICATIONS_URL)
    assert response.status_code == 200

    notification = response.json()[0]

    stored_notification = Notification.objects.get()
    assert stored_notification.actor_id == commenter_user.id
    assert "latest_actor_id" not in notification
    assert notification["message"] == "Хтось прокоментував(-ла) ваш відгук"
    assert "Hidden" not in notification["message"]
    assert "Person" not in notification["message"]


@pytest.mark.django_db
@pytest.mark.integration
def test_rating_author_does_not_receive_notification_for_own_comment(
    user_factory,
    student_factory,
    rating_factory,
):
    author_student = student_factory(user=user_factory())
    rating = rating_factory(student=author_student)
    author_client = _make_author_client(author_student)

    response = _create_comment(author_client, rating.id)
    assert response.status_code == 201

    response = author_client.get(NOTIFICATIONS_URL)
    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.django_db
@pytest.mark.integration
def test_comment_delete_removes_comment_notification(
    user_factory,
    student_factory,
    rating_factory,
):
    author_student = student_factory(user=user_factory())
    rating = rating_factory(student=author_student)
    commenter_client = _make_client(user_factory(first_name="Commenter", last_name="Person"))
    create_response = _create_comment(commenter_client, rating.id, is_anonymous=True)
    assert create_response.status_code == 201

    comment_id = create_response.json()["id"]

    author_client = _make_author_client(author_student)
    response = author_client.get(NOTIFICATIONS_URL)
    assert response.status_code == 200
    assert len(response.json()) == 1

    delete_response = commenter_client.delete(
        reverse("comment-detail", kwargs={"comment_id": comment_id})
    )
    assert delete_response.status_code == 204

    response = author_client.get(NOTIFICATIONS_URL)
    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_toggling_vote_does_not_increment_count(
    token_client,
    enrolled_voter_setup,
):
    rating = enrolled_voter_setup["rating"]

    _cast_vote(token_client, rating.id, RatingVoteStrType.UPVOTE)
    _cast_vote(token_client, rating.id, RatingVoteStrType.DOWNVOTE)
    _cast_vote(token_client, rating.id, RatingVoteStrType.UPVOTE)

    author_client = _make_author_client(rating.student)
    response = author_client.get(NOTIFICATIONS_URL)
    assert response.status_code == 200

    notifications = response.json()

    assert len(notifications) == 1
    assert notifications[0]["count"] == 1


@pytest.mark.django_db
@pytest.mark.integration
def test_mark_group_read_marks_named_group_only_when_two_groups_exist(
    api_client, user_factory, student_factory, rating_factory
):
    author_student = student_factory(user=user_factory())
    rating = rating_factory(student=author_student)
    api_client.force_authenticate(user=user_factory())
    first_response = api_client.post(
        reverse("comment-get", kwargs={"rating_id": rating.id}),
        data={
            "content": "First comment",
            "is_anonymous": False,
            "created_at": timezone.now().isoformat(),
        },
        format="json",
    )
    assert first_response.status_code == 201
    second_response = api_client.post(
        reverse("comment-get", kwargs={"rating_id": rating.id}),
        data={
            "content": "Second comment",
            "is_anonymous": False,
            "created_at": timezone.now().isoformat(),
        },
        format="json",
    )
    assert second_response.status_code == 201
    first_key = f"RATING_COMMENT_CREATED:{rating.id}:{first_response.json()['id']}"
    second_key = f"RATING_COMMENT_CREATED:{rating.id}:{second_response.json()['id']}"
    api_client.force_authenticate(user=author_student.user)
    assert api_client.get(reverse("notification-unread-count")).json()["count"] == 2

    response = api_client.post(
        reverse("notification-mark-group-read"),
        data={"group_key": first_key},
        format="json",
    )

    assert response.status_code == 204
    assert api_client.get(reverse("notification-unread-count")).json()["count"] == 1
    groups = {g["group_key"]: g for g in api_client.get(reverse("notification-list")).json()}
    assert groups[first_key]["is_unread"] is False
    assert groups[second_key]["is_unread"] is True


def test_mark_group_read_rejects_unauthenticated_when_no_credentials(api_client):
    url = reverse("notification-mark-group-read")

    response = api_client.post(url, data={"group_key": "RATING_UPVOTED:missing"}, format="json")

    assert response.status_code == 403


@pytest.mark.django_db
@pytest.mark.integration
def test_mark_group_read_rejects_missing_group_key_when_body_empty(token_client):
    url = reverse("notification-mark-group-read")

    response = token_client.post(url, data={}, format="json")

    assert response.status_code == 400
    assert "group_key" in response.json()["fields"]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize("vote_type", [RatingVoteStrType.UPVOTE, RatingVoteStrType.DOWNVOTE])
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_removing_vote_removes_its_notification(token_client, enrolled_voter_setup, vote_type):
    rating = enrolled_voter_setup["rating"]
    author_client = _make_author_client(rating.student)
    _cast_vote(token_client, rating.id, vote_type)
    assert len(author_client.get(NOTIFICATIONS_URL).json()) == 1

    response = _remove_vote(token_client, rating.id)

    assert response.status_code == 204
    assert author_client.get(NOTIFICATIONS_URL).json() == []
    assert author_client.get(UNREAD_COUNT_URL).json()["count"] == 0


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_removing_vote_keeps_other_notifications_about_the_rating(
    token_client,
    enrolled_voter_setup,
    user_factory,
    student_factory,
    enrollment_factory,
):
    rating = enrolled_voter_setup["rating"]
    other_voter = student_factory(user=user_factory())
    enrollment_factory(offering=enrolled_voter_setup["offering"], student=other_voter)
    _cast_vote(_make_client(other_voter.user), rating.id)
    _cast_vote(token_client, rating.id)
    assert _create_comment(token_client, rating.id).status_code == 201

    _remove_vote(token_client, rating.id)

    groups = _make_author_client(rating.student).get(NOTIFICATIONS_URL).json()
    assert {group["event_type"]: group["count"] for group in groups} == {
        "RATING_UPVOTED": 1,
        "RATING_COMMENT_CREATED": 1,
    }
    remaining_vote = Notification.objects.get(event_type="RATING_UPVOTED")
    assert remaining_vote.actor_id == other_voter.user_id


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_removing_vote_refreshes_cached_course_ratings(
    token_client, enrolled_voter_setup, monkeypatch
):
    rating = enrolled_voter_setup["rating"]
    _cast_vote(token_client, rating.id)
    cache_manager = MagicMock()
    monkeypatch.setattr(rating_vote_cache_invalidator(), "cache_manager", cache_manager)

    _remove_vote(token_client, rating.id)

    cache_manager.bump_version.assert_called_once_with(
        course_ratings_namespace(str(rating.course_offering.course_id))
    )
