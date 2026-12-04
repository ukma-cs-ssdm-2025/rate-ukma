from django.conf import settings
from django.db import models

from .choices import ProductEventName, RatingFormSource


class ProductEvent(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="product_events",
    )
    name = models.CharField(max_length=50, choices=ProductEventName.choices)
    page = models.CharField(max_length=255)
    # A deleted course keeps its events, so past sessions still count
    course = models.ForeignKey(
        "Course",
        null=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    source = models.CharField(max_length=50, null=True, choices=RatingFormSource.choices)
    created_at = models.DateTimeField(auto_now_add=True)
