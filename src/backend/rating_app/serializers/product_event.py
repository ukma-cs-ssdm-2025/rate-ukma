from rest_framework import serializers

from rating_app.models import ProductEvent
from rating_app.models.choices import ProductEventName


class ProductEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductEvent
        fields = ["name", "page", "course", "source"]

    def validate(self, attrs: dict[str, object]) -> dict[str, object]:
        if attrs["name"] == ProductEventName.RATING_FORM_OPENED and attrs.get("source") is None:
            raise serializers.ValidationError({"source": "Required when a rating form is opened"})
        return attrs
