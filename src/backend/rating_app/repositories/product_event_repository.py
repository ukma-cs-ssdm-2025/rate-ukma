from uuid import UUID

from rating_app.models import ProductEvent


class ProductEventRepository:
    def create(
        self,
        user_id: int,
        name: str,
        page: str,
        course_id: UUID | None,
        source: str | None,
    ) -> None:
        ProductEvent.objects.create(
            user_id=user_id,
            name=name,
            page=page,
            course_id=course_id,
            source=source,
        )
