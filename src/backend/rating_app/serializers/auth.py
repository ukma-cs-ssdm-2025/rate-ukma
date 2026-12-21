from typing import TypedDict

from rest_framework import serializers


class LoginDto(TypedDict):
    username: str
    password: str


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=128, write_only=True)


class SessionUserSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    email = serializers.EmailField(allow_blank=True, required=False)
    first_name = serializers.CharField(allow_blank=True, required=False)
    last_name = serializers.CharField(allow_blank=True, required=False)
    patronymic = serializers.CharField(allow_blank=True, required=False)
    avatar_url = serializers.CharField(allow_null=True, required=False)


class SessionSpecialitySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class SessionSerializer(serializers.Serializer):
    is_authenticated = serializers.BooleanField()
    user = SessionUserSerializer(allow_null=True)
    expires_at = serializers.DateTimeField(allow_null=True, required=False)
    is_student = serializers.BooleanField()
    # Opens staff-only UI; every staff endpoint must still check it on the server.
    is_superuser = serializers.BooleanField()
    # False for a student whose programme the personal plan does not support (master's),
    # so the webapp hides it. The plan API refuses them too.
    personal_plan_available = serializers.BooleanField()
    # The student's own speciality, so course filters can offer it in one click.
    speciality = SessionSpecialitySerializer(allow_null=True)


class CSRFTokenSerializer(serializers.Serializer):
    csrf_token = serializers.CharField(max_length=64)
