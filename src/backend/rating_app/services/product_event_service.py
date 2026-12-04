from uuid import UUID

from rating_app.repositories.product_event_repository import ProductEventRepository


class ProductEventService:
    def __init__(self, product_event_repository: ProductEventRepository) -> None:
        self.product_event_repository = product_event_repository

    def record(
        self,
        user_id: int,
        name: str,
        page: str,
        course_id: UUID | None,
        source: str | None,
    ) -> None:
        self.product_event_repository.create(
            user_id=user_id,
            name=name,
            page=page,
            course_id=course_id,
            source=source,
        )
