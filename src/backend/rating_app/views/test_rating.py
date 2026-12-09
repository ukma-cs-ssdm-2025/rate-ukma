from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.urls import reverse
from django.utils import timezone

import pytest
from freezegun import freeze_time

from rating_app.models import Comment, Rating
from rating_app.models.choices import RatingVoteType
from rating_app.tests.semester_dates import (
    DEFAULT_AFTER_MIDTERM_DATE,
    DEFAULT_BEFORE_MIDTERM_DATE,
    DEFAULT_TERM,
    DEFAULT_YEAR,
)


@pytest.mark.django_db
@pytest.mark.integration
def test_ratings_list_counts_comments_and_votes_without_join_multiplication(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    comment_factory,
    rating_vote_factory,
    student_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    rating = rating_factory(course_offering=offering)

    comment = comment_factory(rating=rating)
    comment_factory(rating=rating, parent_comment=comment)
    rating_vote_factory(rating=rating, student=student_factory(), type=RatingVoteType.UPVOTE)
    rating_vote_factory(rating=rating, student=student_factory(), type=RatingVoteType.DOWNVOTE)

    response = token_client.get(reverse("course-ratings", kwargs={"course_id": course.id}))

    assert response.status_code == 200

    data = response.json()
    [rating_data] = data["items"]["ratings"]

    assert rating_data["comments_count"] == 2
    assert rating_data["upvotes"] == 1
    assert rating_data["downvotes"] == 1


@pytest.mark.django_db
@pytest.mark.integration
def test_ratings_list_includes_last_three_comment_author_avatars(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    comment_factory,
    user_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    rating = rating_factory(course_offering=offering)
    users = [
        user_factory(
            first_name=f"User{i}",
            last_name="Commenter",
            email=f"commenter{i}@ukma.edu.ua",
        )
        for i in range(6)
    ]

    created_at = timezone.now()
    for index, user in enumerate(users):
        comment = comment_factory(rating=rating, user=user)
        Comment.objects.filter(pk=comment.pk).update(
            created_at=created_at + timedelta(seconds=index)
        )

    response = token_client.get(reverse("course-ratings", kwargs={"course_id": course.id}))

    assert response.status_code == 200

    data = response.json()
    [rating_data] = data["items"]["ratings"]
    comment_authors = rating_data["comment_authors"]

    assert len(comment_authors) == 3
    assert [author["user_id"] for author in comment_authors] == [user.id for user in users[5:2:-1]]
    assert comment_authors[0] == {
        "user_id": users[5].id,
        "user_name": "Commenter User5",
        "user_avatar_url": None,
        "is_anonymous": False,
    }


@pytest.mark.django_db
@pytest.mark.integration
def test_ratings_list_pagination(
    token_client,
    course_factory,
    rating_factory,
    course_offering_factory,
):
    # Arrange
    course = course_factory()
    offering = course_offering_factory(course=course)

    total_ratings = 15
    rating_factory.create_batch(total_ratings, course_offering=offering)
    url = reverse("course-ratings", kwargs={"course_id": course.id}) + "?page=2&page_size=5"

    # Act
    response = token_client.get(url)

    # Assert
    data = response.json()
    assert response.status_code == 200
    assert data["total"] == total_ratings
    assert data["page"] == 2
    assert data["page_size"] == 5
    assert len(data["items"]["ratings"]) == 5


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)  # October = FALL semester
def test_create_rating(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    semester_factory,
):
    semester = semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)

    course = course_factory()
    offering = course_offering_factory(course=course, semester=semester)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)  # must be enrolled

    url = reverse("course-ratings", kwargs={"course_id": course.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "comment": "Great course!",
        "is_anonymous": False,
    }

    response = token_client.post(url, data=payload, format="json")

    assert response.status_code == 201, response.data

    course.refresh_from_db()
    assert course.avg_difficulty == Decimal("4.00")
    assert course.avg_usefulness == Decimal("5.00")
    assert course.ratings_count == 1


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_BEFORE_MIDTERM_DATE)  # before midpoint, rating should be blocked
def test_create_rating_before_midterm_forbidden(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    semester_factory,
):
    semester = semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)
    course = course_factory()
    offering = course_offering_factory(course=course, semester=semester)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)

    url = reverse("course-ratings", kwargs={"course_id": course.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "comment": "Too early to rate",
        "is_anonymous": False,
    }

    response = token_client.post(url, data=payload, format="json")

    assert response.status_code == 403
    assert "You cannot rate this course yet" in response.data["detail"]


@pytest.mark.django_db
@pytest.mark.integration
def test_delete_rating(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)
    rating = rating_factory(course_offering=offering, student=student, difficulty=3, usefulness=4)

    url = reverse("course-rating-detail", kwargs={"course_id": course.id, "rating_id": rating.id})
    response = token_client.delete(url)
    assert response.status_code == 204

    course.refresh_from_db()
    assert course.avg_difficulty == Decimal("0.00")
    assert course.avg_usefulness == Decimal("0.00")
    assert course.ratings_count == 0


@pytest.mark.django_db
@pytest.mark.integration
def test_create_rating_not_enrolled(
    token_client, course_factory, course_offering_factory, student_factory, semester_factory
):
    course = course_factory()
    semester = semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)
    offering = course_offering_factory(course=course, semester=semester)
    student_factory(user=token_client.user)  # not-enrolled student

    url = reverse("course-ratings", kwargs={"course_id": course.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "comment": "Great course!",
        "is_anonymous": False,
    }

    response = token_client.post(url, data=payload, format="json")
    assert response.status_code == 403


@pytest.mark.django_db
@pytest.mark.integration
def test_update_rating_not_enrolled(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)

    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)

    foreign_rating = rating_factory(course_offering=offering, difficulty=3, usefulness=4)

    url = reverse(
        "course-rating-detail", kwargs={"course_id": course.id, "rating_id": foreign_rating.id}
    )
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "comment": "Different comm!",
        "is_anonymous": False,
    }

    response = token_client.put(url, data=payload, format="json")
    assert response.status_code == 403, response.data


@pytest.mark.django_db
@pytest.mark.integration
def test_patch_rating_not_enrolled(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    enrollment_factory(offering=offering)

    # student for the authenticated user, but rating belongs to someone else
    student_factory(user=token_client.user)

    rating = rating_factory(course_offering=offering, difficulty=3, usefulness=4)

    url = reverse("course-rating-detail", kwargs={"course_id": course.id, "rating_id": rating.id})
    payload = {"comment": "Different comm!"}

    response = token_client.patch(url, data=payload, format="json")
    assert response.status_code == 403, response.data


@pytest.mark.django_db
@pytest.mark.integration
def test_delete_rating_not_enrolled(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)

    # student for the authenticated user, but rating belongs to someone else
    student_factory(user=token_client.user)

    rating = rating_factory(course_offering=offering, difficulty=3, usefulness=4)

    url = reverse("course-rating-detail", kwargs={"course_id": course.id, "rating_id": rating.id})
    response = token_client.delete(url)

    assert response.status_code == 403


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("method", "route", "body"),
    [
        ("get", "list", None),
        ("post", "list", {"difficulty": 4, "usefulness": 5, "comment": "Great course!"}),
        ("get", "detail", None),
        ("put", "detail", {"difficulty": 4, "usefulness": 5, "comment": "Different comm!"}),
        ("patch", "detail", {"comment": "Different comm!"}),
        ("delete", "detail", None),
    ],
)
def test_rating_forbidden_when_unauthenticated(
    api_client, course_factory, course_offering_factory, rating_factory, method, route, body
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    rating = rating_factory(course_offering=offering)
    urls = {
        "list": reverse("course-ratings", kwargs={"course_id": str(course.id)}),
        "detail": reverse(
            "course-rating-detail",
            kwargs={"course_id": str(course.id), "rating_id": str(rating.id)},
        ),
    }
    payload = body if body is None else {**body, "course_offering": str(offering.id)}
    kwargs = {} if payload is None else {"data": payload, "format": "json"}

    response = getattr(api_client, method)(urls[route], **kwargs)

    assert response.status_code == 403


@pytest.mark.django_db
@pytest.mark.integration
def test_update_rating_forbidden_when_enrolled_non_owner(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    caller = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=caller)
    foreign_rating = rating_factory(
        course_offering=offering, difficulty=3, usefulness=4, comment="Original comment"
    )

    url = reverse(
        "course-rating-detail",
        kwargs={"course_id": str(course.id), "rating_id": str(foreign_rating.id)},
    )
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 5,
        "usefulness": 1,
        "comment": "Hijacked comment!",
        "is_anonymous": False,
    }

    response = token_client.put(url, data=payload, format="json")

    assert response.status_code == 403
    assert response.data["detail"] == "You do not have permission to modify this rating."

    foreign_rating.refresh_from_db()
    assert foreign_rating.difficulty == 3
    assert foreign_rating.usefulness == 4
    assert foreign_rating.comment == "Original comment"


@pytest.mark.django_db
@pytest.mark.integration
def test_patch_rating_forbidden_when_enrolled_non_owner(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    caller = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=caller)
    foreign_rating = rating_factory(
        course_offering=offering, difficulty=3, usefulness=4, comment="Original comment"
    )

    url = reverse(
        "course-rating-detail",
        kwargs={"course_id": str(course.id), "rating_id": str(foreign_rating.id)},
    )

    response = token_client.patch(url, data={"comment": "Hijacked comment!"}, format="json")

    assert response.status_code == 403
    assert response.data["detail"] == "You do not have permission to modify this rating."

    foreign_rating.refresh_from_db()
    assert foreign_rating.comment == "Original comment"
    assert foreign_rating.difficulty == 3


@pytest.mark.django_db
@pytest.mark.integration
def test_delete_rating_forbidden_when_enrolled_non_owner(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    caller = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=caller)
    foreign_rating = rating_factory(course_offering=offering)

    url = reverse(
        "course-rating-detail",
        kwargs={"course_id": str(course.id), "rating_id": str(foreign_rating.id)},
    )

    response = token_client.delete(url)

    assert response.status_code == 403
    assert response.data["detail"] == "You do not have permission to modify this rating."
    assert Rating.objects.filter(id=foreign_rating.id).exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_retrieve_nonexistent_rating(
    token_client,
    course_factory,
):
    course = course_factory()
    fake_rating_id = uuid4()

    url = reverse(
        "course-rating-detail", kwargs={"course_id": course.id, "rating_id": fake_rating_id}
    )
    response = token_client.get(url)

    assert response.status_code == 404


@pytest.mark.django_db
@pytest.mark.integration
def test_retrieve_rating_invalid_uuid(
    token_client,
    course_factory,
):
    course = course_factory()

    url = reverse(
        "course-rating-detail", kwargs={"course_id": course.id, "rating_id": "invalid-uuid"}
    )
    response = token_client.get(url)

    assert response.status_code == 400


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)  # October = FALL semester
def test_create_duplicate_rating_same_offering(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
    semester_factory,
):
    semester = semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)

    course = course_factory()
    offering = course_offering_factory(course=course, semester=semester)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)

    # Create initial rating
    rating_factory(course_offering=offering, student=student, difficulty=3, usefulness=4)

    # Attempt to create duplicate
    url = reverse("course-ratings", kwargs={"course_id": course.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 5,
        "usefulness": 5,
        "comment": "Duplicate attempt",
    }

    response = token_client.post(url, data=payload, format="json")
    assert response.status_code == 409


@pytest.mark.django_db
@pytest.mark.integration
def test_ratings_list_separate_current_user_true_flag(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)

    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)
    user_rating = rating_factory(
        course_offering=offering, student=student, difficulty=3, usefulness=4
    )

    rating_factory.create_batch(3, course_offering=offering)

    url_with_separate = (
        reverse("course-ratings", kwargs={"course_id": course.id}) + "?separate_current_user=true"
    )
    response = token_client.get(url_with_separate)
    data = response.json()
    assert response.status_code == 200
    assert data["total"] == 4
    assert len(data["items"]["ratings"]) == 3
    assert len(data["items"]["user_ratings"]) == 1
    assert data["items"]["user_ratings"][0]["id"] == str(user_rating.id)


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("time_order", "expected"),
    [
        pytest.param("desc", (2, 1, 0), id="newest_first"),
        pytest.param("asc", (0, 1, 2), id="oldest_first"),
    ],
)
def test_ratings_sort_by_time_order(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    time_order,
    expected,
):
    course = course_factory()
    offering = course_offering_factory(course=course)

    with freeze_time("2023-10-01 10:00:00"):
        rating_1 = rating_factory(course_offering=offering, difficulty=1)
    with freeze_time("2023-10-02 10:00:00"):
        rating_2 = rating_factory(course_offering=offering, difficulty=2)
    with freeze_time("2023-10-03 10:00:00"):
        rating_3 = rating_factory(course_offering=offering, difficulty=3)

    ratings = (rating_1, rating_2, rating_3)

    url = reverse("course-ratings", kwargs={"course_id": course.id}) + f"?time_order={time_order}"
    response = token_client.get(url)
    data = response.json()

    assert response.status_code == 200
    assert len(data["items"]["ratings"]) == 3
    assert [item["id"] for item in data["items"]["ratings"]] == [
        str(ratings[index].id) for index in expected
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    "query",
    [
        pytest.param({"popularity_order": "true"}, id="most_popular"),
        pytest.param({"time_order": "desc"}, id="newest_first"),
        pytest.param({"time_order": "asc"}, id="oldest_first"),
    ],
)
def test_ratings_sort_puts_text_first_when_primary_value_ties(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    query,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    with freeze_time("2023-10-01 10:00:00"):
        without_text = rating_factory.create_batch(2, course_offering=offering, comment="")
        with_text = rating_factory.create_batch(2, course_offering=offering)

    url = reverse("course-ratings", kwargs={"course_id": str(course.id)})
    response = token_client.get(url, query)

    assert response.status_code == 200
    ids = [item["id"] for item in response.json()["items"]["ratings"]]
    assert set(ids[:2]) == {str(rating.id) for rating in with_text}
    assert set(ids[2:]) == {str(rating.id) for rating in without_text}


@pytest.mark.django_db
@pytest.mark.integration
def test_ratings_sort_with_mixed_votes(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    rating_vote_factory,
    student_factory,
):
    """Test that ratings with mixed upvotes and downvotes are sorted correctly using Wilson score.
    Wilson score considers both proportion and total votes.
    """
    course = course_factory()
    offering = course_offering_factory(course=course)

    rating_1 = rating_factory(course_offering=offering)  # 3 up, 1 down = 75% positive, 4 total
    rating_2 = rating_factory(course_offering=offering)  # 5 up, 2 down = ~71% positive, 7 total

    for _ in range(3):
        voter = student_factory()
        rating_vote_factory(rating=rating_1, student=voter, type=RatingVoteType.UPVOTE)
    voter = student_factory()
    rating_vote_factory(rating=rating_1, student=voter, type=RatingVoteType.DOWNVOTE)

    for _ in range(5):
        voter = student_factory()
        rating_vote_factory(rating=rating_2, student=voter, type=RatingVoteType.UPVOTE)
    for _ in range(2):
        voter = student_factory()
        rating_vote_factory(rating=rating_2, student=voter, type=RatingVoteType.DOWNVOTE)

    url = reverse("course-ratings", kwargs={"course_id": course.id}) + "?popularity_order=true"
    response = token_client.get(url)
    data = response.json()

    assert response.status_code == 200
    assert len(data["items"]["ratings"]) == 2
    # With Wilson score, rating_2 (7 votes, ~71%) may rank higher than rating_1 (4 votes, 75%)
    # due to higher confidence from more votes
    assert data["items"]["ratings"][0]["id"] == str(rating_2.id)
    assert data["items"]["ratings"][1]["id"] == str(rating_1.id)


@pytest.mark.django_db
@pytest.mark.integration
def test_ratings_default_sort_order(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    rating_vote_factory,
    student_factory,
):
    """Test that without explicit sorting, ratings default to most popular (Wilson score)."""
    course = course_factory()
    offering = course_offering_factory(course=course)

    # Create ratings at different times with different popularity
    with freeze_time("2023-10-01 10:00:00"):
        rating_1 = rating_factory(course_offering=offering)  # Oldest, 1 upvote
    with freeze_time("2023-10-02 10:00:00"):
        rating_2 = rating_factory(course_offering=offering)  # Middle, 3 upvotes - most popular
    with freeze_time("2023-10-03 10:00:00"):
        rating_3 = rating_factory(course_offering=offering)  # Newest, no votes

    # Add votes
    voter = student_factory()
    rating_vote_factory(rating=rating_1, student=voter, type=RatingVoteType.UPVOTE)

    for _ in range(3):
        voter = student_factory()
        rating_vote_factory(rating=rating_2, student=voter, type=RatingVoteType.UPVOTE)

    # rating_3 has no votes

    url = reverse("course-ratings", kwargs={"course_id": course.id})
    response = token_client.get(url)
    data = response.json()

    assert response.status_code == 200
    # Default should be most popular first (by Wilson score)
    assert data["items"]["ratings"][0]["id"] == str(rating_2.id)  # 3 upvotes
    assert data["items"]["ratings"][1]["id"] == str(rating_1.id)  # 1 upvote
    assert data["items"]["ratings"][2]["id"] == str(rating_3.id)  # 0 votes


@pytest.mark.django_db
@pytest.mark.integration
def test_ratings_sort_same_popularity_by_comments_count(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    comment_factory,
):
    """Ratings with equal popularity score and written feedback are ordered by comment count."""
    course = course_factory()
    offering = course_offering_factory(course=course)

    with freeze_time("2023-10-01 10:00:00"):
        rating_with_two_comments = rating_factory(course_offering=offering)
    with freeze_time("2023-10-02 10:00:00"):
        rating_with_one_comment = rating_factory(course_offering=offering)
    with freeze_time("2023-10-03 10:00:00"):
        rating_without_comments = rating_factory(course_offering=offering)

    comment_factory.create_batch(2, rating=rating_with_two_comments)
    comment_factory(rating=rating_with_one_comment)

    url = reverse("course-ratings", kwargs={"course_id": course.id}) + "?popularity_order=true"
    response = token_client.get(url)
    data = response.json()

    assert response.status_code == 200
    assert [item["id"] for item in data["items"]["ratings"]] == [
        str(rating_with_two_comments.id),
        str(rating_with_one_comment.id),
        str(rating_without_comments.id),
    ]
    assert [item["comments_count"] for item in data["items"]["ratings"]] == [2, 1, 0]


@pytest.mark.django_db
@pytest.mark.integration
def test_ratings_sort_zero_votes_above_negative_score(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    rating_vote_factory,
    student_factory,
):
    """Ratings with zero votes should rank above ratings with only downvotes."""
    course = course_factory()
    offering = course_offering_factory(course=course)

    # Create zero-vote rating earlier and negative rating later.
    # If popularity ties, fallback created_at desc would incorrectly put negative first.
    with freeze_time("2023-10-01 10:00:00"):
        rating_zero_votes = rating_factory(course_offering=offering)
    with freeze_time("2023-10-02 10:00:00"):
        rating_negative = rating_factory(course_offering=offering)

    voter1 = student_factory()
    rating_vote_factory(rating=rating_negative, student=voter1, type=RatingVoteType.DOWNVOTE)

    url = reverse("course-ratings", kwargs={"course_id": course.id}) + "?popularity_order=true"
    response = token_client.get(url)
    data = response.json()

    assert response.status_code == 200
    assert len(data["items"]["ratings"]) == 2
    assert data["items"]["ratings"][0]["id"] == str(rating_zero_votes.id)
    assert data["items"]["ratings"][1]["id"] == str(rating_negative.id)


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("votes", "expected"),
    [
        pytest.param(((2, 0), (5, 0)), (1, 0), id="only_upvotes"),
        pytest.param(((0, 3), (0, 1)), (1, 0), id="only_downvotes"),
        pytest.param(((3, 0), (0, 2), (1, 1)), (0, 2, 1), id="mixed"),
        pytest.param(((0, 10), (1, 10), (0, 0)), (1, 2, 0), id="boundary_0_10_1_10_0_0"),
        pytest.param(((0, 2), (1, 100), (0, 0)), (1, 2, 0), id="boundary_0_2_1_100_0_0"),
        pytest.param(((0, 1), (1, 5), (0, 0)), (1, 2, 0), id="boundary_0_1_1_5_0_0"),
    ],
)
def test_ratings_sort_popularity_wilson_orders_by_votes(
    token_client,
    course_factory,
    course_offering_factory,
    rating_factory,
    rating_vote_factory,
    student_factory,
    votes,
    expected,
):
    course = course_factory()
    offering = course_offering_factory(course=course)

    ratings = [rating_factory(course_offering=offering) for _ in votes]
    for rating, (upvotes, downvotes) in zip(ratings, votes, strict=False):
        for _ in range(upvotes):
            voter = student_factory()
            rating_vote_factory(rating=rating, student=voter, type=RatingVoteType.UPVOTE)
        for _ in range(downvotes):
            voter = student_factory()
            rating_vote_factory(rating=rating, student=voter, type=RatingVoteType.DOWNVOTE)

    url = reverse("course-ratings", kwargs={"course_id": course.id}) + "?popularity_order=true"
    response = token_client.get(url)
    data = response.json()

    assert response.status_code == 200
    assert [item["id"] for item in data["items"]["ratings"]] == [
        str(ratings[index].id) for index in expected
    ]


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_create_rating_with_instructor(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    semester_factory,
):
    semester = semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)
    course = course_factory()
    offering = course_offering_factory(course=course, semester=semester)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)

    url = reverse("course-ratings", kwargs={"course_id": course.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "comment": "Great course!",
        "instructor": "Іваненко І.І.",
        "is_anonymous": False,
    }

    response = token_client.post(url, data=payload, format="json")
    assert response.status_code == 201, response.data
    assert response.json()["instructor"] == "Іваненко І.І."


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_create_rating_with_instructor_ids(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    semester_factory,
    instructor_factory,
):
    semester = semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)
    course = course_factory()
    offering = course_offering_factory(course=course, semester=semester)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)
    instr_a = instructor_factory(first_name="Anna", last_name="Petrenko")
    instr_b = instructor_factory(first_name="Bohdan", last_name="Kovalenko")

    url = reverse("course-ratings", kwargs={"course_id": course.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "instructor_ids": [str(instr_a.id), str(instr_b.id)],
        "is_anonymous": False,
    }

    response = token_client.post(url, data=payload, format="json")
    assert response.status_code == 201, response.data
    body = response.json()
    returned_ids = {item["id"] for item in body["instructors"]}
    assert returned_ids == {str(instr_a.id), str(instr_b.id)}
    # email must never leak through the rating's instructor payload
    assert all("email" not in item for item in body["instructors"])


@pytest.mark.django_db
@pytest.mark.integration
def test_patch_rating_instructor_ids_replaces_set(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
    instructor_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)
    rating = rating_factory(course_offering=offering, student=student, difficulty=3, usefulness=4)
    initial = instructor_factory()
    replacement = instructor_factory()
    rating.instructors.add(initial)

    url = reverse("course-rating-detail", kwargs={"course_id": course.id, "rating_id": rating.id})
    payload = {"instructor_ids": [str(replacement.id)]}

    response = token_client.patch(url, data=payload, format="json")
    assert response.status_code == 200, response.data

    rating.refresh_from_db()
    assert list(rating.instructors.values_list("id", flat=True)) == [replacement.id]


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_create_rating_with_unknown_instructor_id_returns_400(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    semester_factory,
):
    semester = semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)
    course = course_factory()
    offering = course_offering_factory(course=course, semester=semester)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)

    url = reverse("course-ratings", kwargs={"course_id": course.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "instructor_ids": [str(uuid4())],
        "is_anonymous": False,
    }

    response = token_client.post(url, data=payload, format="json")
    assert response.status_code == 400, response.data
    assert not Rating.objects.filter(course_offering=offering, student=student).exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_patch_rating_with_unknown_instructor_id_returns_400(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)
    rating = rating_factory(course_offering=offering, student=student, difficulty=3, usefulness=4)

    url = reverse("course-rating-detail", kwargs={"course_id": course.id, "rating_id": rating.id})
    payload = {"instructor_ids": [str(uuid4())]}

    response = token_client.patch(url, data=payload, format="json")
    assert response.status_code == 400, response.data


@pytest.mark.django_db
@pytest.mark.integration
def test_put_rating_instructor_ids_empty_clears_set(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    rating_factory,
    instructor_factory,
):
    course = course_factory()
    offering = course_offering_factory(course=course)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)
    rating = rating_factory(course_offering=offering, student=student, difficulty=3, usefulness=4)
    rating.instructors.add(instructor_factory())

    url = reverse("course-rating-detail", kwargs={"course_id": course.id, "rating_id": rating.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "comment": "Updated",
        "instructor_ids": [],
        "is_anonymous": False,
    }

    response = token_client.put(url, data=payload, format="json")
    assert response.status_code == 200, response.data

    rating.refresh_from_db()
    assert rating.instructors.count() == 0


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(DEFAULT_AFTER_MIDTERM_DATE)
def test_create_rating_instructor_too_long(
    token_client,
    course_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    semester_factory,
):
    semester = semester_factory(year=DEFAULT_YEAR, term=DEFAULT_TERM)
    course = course_factory()
    offering = course_offering_factory(course=course, semester=semester)
    student = student_factory(user=token_client.user)
    enrollment_factory(offering=offering, student=student)

    url = reverse("course-ratings", kwargs={"course_id": course.id})
    payload = {
        "course_offering": str(offering.id),
        "difficulty": 4,
        "usefulness": 5,
        "instructor": "A" * 257,
        "is_anonymous": False,
    }

    response = token_client.post(url, data=payload, format="json")
    assert response.status_code == 400
