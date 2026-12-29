from datetime import timedelta
from uuid import uuid4

from django.urls import reverse
from django.utils import timezone

import pytest

from rating_app.models import Comment


@pytest.mark.django_db
@pytest.mark.integration
def test_comments_list_returns_top_level_comments_only(
    token_client,
    rating_factory,
    comment_factory,
):
    rating = rating_factory()
    top_level = comment_factory.create_batch(3, rating=rating)
    comment_factory(rating=rating, parent_comment=top_level[0])

    response = token_client.get(reverse("comment-get", kwargs={"rating_id": rating.id}))
    data = response.json()

    assert response.status_code == 200
    assert data["total"] == 3
    assert len(data["items"]) == 3
    assert {item["id"] for item in data["items"]} == {str(comment.id) for comment in top_level}
    assert all(item["parent_id"] is None for item in data["items"])


@pytest.mark.django_db
@pytest.mark.integration
def test_comments_list_response_is_cached_between_calls(
    token_client,
    rating_factory,
    comment_factory,
):
    rating = rating_factory()
    comment = comment_factory(rating=rating)

    response = token_client.get(reverse("comment-get", kwargs={"rating_id": rating.id}))
    assert response.status_code == 200
    assert response.json()["items"][0]["id"] == str(comment.id)

    Comment.objects.filter(id=comment.id).delete()

    response = token_client.get(reverse("comment-get", kwargs={"rating_id": rating.id}))
    assert response.status_code == 200
    assert response.json()["items"][0]["id"] == str(comment.id)


@pytest.mark.django_db
@pytest.mark.integration
def test_nested_reply_create_invalidates_parent_replies_cache(
    token_client,
    rating_factory,
    comment_factory,
):
    rating = rating_factory()
    parent = comment_factory(rating=rating)
    reply = comment_factory(rating=rating, parent_comment=parent)

    response = token_client.get(reverse("comment-replies", kwargs={"comment_id": parent.id}))
    assert response.status_code == 200
    assert response.json()["items"][0]["replies_count"] == 0

    response = token_client.get(reverse("comment-replies", kwargs={"comment_id": reply.id}))
    assert response.status_code == 200
    assert response.json()["total"] == 0

    payload = {
        "content": "Fresh nested reply",
        "parent_comment": str(reply.id),
        "is_anonymous": False,
    }
    response = token_client.post(
        reverse("comment-get", kwargs={"rating_id": rating.id}), payload, format="json"
    )
    assert response.status_code == 201

    response = token_client.get(reverse("comment-replies", kwargs={"comment_id": parent.id}))
    assert response.status_code == 200
    assert response.json()["items"][0]["replies_count"] == 1

    response = token_client.get(reverse("comment-replies", kwargs={"comment_id": reply.id}))
    data = response.json()
    assert response.status_code == 200
    assert data["total"] == 1
    assert data["items"][0]["content"] == "Fresh nested reply"


@pytest.mark.django_db
@pytest.mark.integration
def test_comment_reply_parent_must_belong_to_rating(
    token_client,
    rating_factory,
    comment_factory,
):
    target_rating = rating_factory()
    other_rating = rating_factory()
    other_rating_parent = comment_factory(rating=other_rating)

    payload = {
        "content": "Cross-rating reply",
        "parent_comment": str(other_rating_parent.id),
        "is_anonymous": False,
    }
    response = token_client.post(
        reverse("comment-get", kwargs={"rating_id": target_rating.id}),
        payload,
        format="json",
    )

    assert response.status_code == 400
    assert not Comment.objects.filter(
        rating=target_rating,
        parent_comment=other_rating_parent,
    ).exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_comments_list_cache_invalidated_after_comment_update(
    token_client,
    rating_factory,
    comment_factory,
):
    rating = rating_factory()
    comment = comment_factory(rating=rating, user=token_client.user, content="Old content")

    response = token_client.get(reverse("comment-get", kwargs={"rating_id": rating.id}))
    assert response.status_code == 200
    assert response.json()["items"][0]["content"] == "Old content"

    response = token_client.patch(
        reverse("comment-detail", kwargs={"comment_id": comment.id}),
        {"content": "Updated content"},
        format="json",
    )
    assert response.status_code == 200

    response = token_client.get(reverse("comment-get", kwargs={"rating_id": rating.id}))
    assert response.status_code == 200
    assert response.json()["items"][0]["content"] == "Updated content"


@pytest.mark.django_db
@pytest.mark.integration
def test_comment_reply_caches_invalidated_after_reply_delete(
    token_client,
    rating_factory,
    comment_factory,
):
    rating = rating_factory()
    parent = comment_factory(rating=rating)
    reply = comment_factory(rating=rating, parent_comment=parent, user=token_client.user)

    response = token_client.get(reverse("comment-get", kwargs={"rating_id": rating.id}))
    assert response.status_code == 200
    assert response.json()["items"][0]["replies_count"] == 1

    response = token_client.get(reverse("comment-replies", kwargs={"comment_id": parent.id}))
    assert response.status_code == 200
    assert response.json()["total"] == 1

    response = token_client.delete(reverse("comment-detail", kwargs={"comment_id": reply.id}))
    assert response.status_code == 204

    response = token_client.get(reverse("comment-get", kwargs={"rating_id": rating.id}))
    assert response.status_code == 200
    assert response.json()["items"][0]["replies_count"] == 0

    response = token_client.get(reverse("comment-replies", kwargs={"comment_id": parent.id}))
    assert response.status_code == 200
    assert response.json()["total"] == 0


@pytest.mark.django_db
@pytest.mark.integration
def test_comment_update_by_owner(token_client, rating_factory, comment_factory):
    rating = rating_factory()
    comment = comment_factory(rating=rating, user=token_client.user, content="Old content")
    payload = {
        "content": "Updated content",
        "is_anonymous": True,
    }

    response = token_client.put(
        reverse("comment-detail", kwargs={"comment_id": comment.id}), payload, format="json"
    )
    data = response.json()

    assert response.status_code == 200
    assert data["content"] == "Updated content"
    assert data["is_anonymous"] is True
    assert data["user_id"] is None

    comment.refresh_from_db()
    assert comment.content == "Updated content"
    assert comment.is_anonymous is True


@pytest.mark.django_db
@pytest.mark.integration
def test_comment_update_forbidden_for_non_owner(token_client, rating_factory, comment_factory):
    comment = comment_factory(rating=rating_factory(), content="Owned by another user")

    response = token_client.patch(
        reverse("comment-detail", kwargs={"comment_id": comment.id}),
        {"content": "Should not update"},
        format="json",
    )

    assert response.status_code == 403
    comment.refresh_from_db()
    assert comment.content == "Owned by another user"


@pytest.mark.django_db
@pytest.mark.integration
def test_comment_delete_forbidden_for_non_owner(token_client, rating_factory, comment_factory):
    comment = comment_factory(rating=rating_factory())

    response = token_client.delete(reverse("comment-detail", kwargs={"comment_id": comment.id}))

    assert response.status_code == 403
    assert Comment.objects.filter(id=comment.id).exists()


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("method", "route", "body"),
    [
        ("get", "list", None),
        ("post", "list", {"content": "Unauthenticated comment", "is_anonymous": False}),
        ("get", "replies", None),
        ("put", "detail", {"content": "Unauthenticated update", "is_anonymous": False}),
        ("patch", "detail", {"content": "Unauthenticated patch"}),
        ("delete", "detail", None),
    ],
)
def test_comment_forbidden_when_unauthenticated(
    api_client, rating_factory, comment_factory, method, route, body
):
    rating = rating_factory()
    comment = comment_factory(rating=rating)
    urls = {
        "list": reverse("comment-get", kwargs={"rating_id": str(rating.id)}),
        "replies": reverse("comment-replies", kwargs={"comment_id": str(comment.id)}),
        "detail": reverse("comment-detail", kwargs={"comment_id": str(comment.id)}),
    }
    kwargs = {} if body is None else {"data": body, "format": "json"}

    response = getattr(api_client, method)(urls[route], **kwargs)

    assert response.status_code == 403
    assert response.json()["detail"] == "Authentication credentials were not provided."


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("method", "body"),
    [
        ("put", {"content": "Missing comment", "is_anonymous": False}),
        ("patch", {"content": "Missing comment"}),
        ("delete", None),
    ],
)
def test_comment_detail_not_found_when_unknown_id(token_client, method, body):
    url = reverse("comment-detail", kwargs={"comment_id": str(uuid4())})
    kwargs = {} if body is None else {"data": body, "format": "json"}

    response = getattr(token_client, method)(url, **kwargs)

    assert response.status_code == 404
    assert response.json()["detail"] == "Comment not found"


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("method", "body"),
    [
        ("put", {"content": "Malformed id", "is_anonymous": False}),
        ("patch", {"content": "Malformed id"}),
        ("delete", None),
    ],
)
def test_comment_detail_bad_request_when_malformed_id(token_client, method, body):
    url = reverse("comment-detail", kwargs={"comment_id": "not-a-uuid"})
    kwargs = {} if body is None else {"data": body, "format": "json"}

    response = getattr(token_client, method)(url, **kwargs)

    assert response.status_code == 400
    assert response.json()["fields"]["comment_id"] == "Invalid comment identifier"


@pytest.mark.django_db
@pytest.mark.integration
def test_comments_list_paginates_when_second_page_requested(
    token_client, rating_factory, comment_factory
):
    rating = rating_factory()
    base = timezone.now()
    created = [comment_factory(rating=rating) for _ in range(12)]
    for index, comment in enumerate(created):
        Comment.objects.filter(pk=comment.pk).update(
            created_at=base + timedelta(seconds=len(created) - index)
        )
    ordered = list(reversed(created))
    for comment in ordered:
        comment.refresh_from_db()

    url = reverse("comment-get", kwargs={"rating_id": str(rating.id)})
    page1 = token_client.get(url, {"page": 1, "page_size": 5})
    page2 = token_client.get(url, {"page": 2, "page_size": 5})

    assert page1.status_code == 200
    assert page2.status_code == 200
    assert page1.json()["total"] == 12
    assert page2.json()["page"] == 2

    page1_ids = [item["id"] for item in page1.json()["items"]]
    page2_ids = [item["id"] for item in page2.json()["items"]]
    expected_page1 = [str(comment.id) for comment in ordered[:5]]
    expected_page2 = [str(comment.id) for comment in ordered[5:10]]

    assert page1_ids == expected_page1
    assert page2_ids == expected_page2
    assert set(page1_ids).isdisjoint(page2_ids)
