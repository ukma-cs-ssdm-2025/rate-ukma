from rest_framework import serializers

from rating_app.models import ProductEvent
from rating_app.models.choices import ProductEventName

FORM_EVENTS = (ProductEventName.RATING_FORM_OPENED, ProductEventName.RATING_EDIT_OPENED)


class ProductEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductEvent
        fields = ["name", "page", "course", "source"]

    def validate(self, attrs: dict[str, object]) -> dict[str, object]:
        if attrs["name"] in FORM_EVENTS and attrs.get("source") is None:
            raise serializers.ValidationError({"source": "Required when a rating form is opened"})
        return attrs
