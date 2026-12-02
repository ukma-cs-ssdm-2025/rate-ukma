from typing import Any, cast

from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from drf_spectacular.utils import extend_schema

from rating_app.serializers.product_event import ProductEventSerializer
from rating_app.services.product_event_service import ProductEventService
from rating_app.views.responses import R_PRODUCT_EVENT_CREATE


@extend_schema(tags=["events"])
class ProductEventViewSet(viewsets.ViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductEventSerializer

    product_event_service: ProductEventService | None = None

    @extend_schema(
        summary="Record a product event for the authenticated user",
        request=ProductEventSerializer,
        responses=R_PRODUCT_EVENT_CREATE,
    )
    def create(self, request) -> Response:
        assert self.product_event_service is not None

        serializer = ProductEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated_data = cast(dict[str, Any], serializer.validated_data)
        course = validated_data.get("course")

        self.product_event_service.record(
            user_id=request.user.id,
            name=validated_data["name"],
            page=validated_data["page"],
            course_id=course.id if course else None,
            source=validated_data.get("source"),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
