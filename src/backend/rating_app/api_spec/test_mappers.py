from enum import StrEnum

from pydantic import BaseModel

from rating_app.api_spec import PydanticToOpenApiRequestMapper


class Colour(StrEnum):
    RED = "red"
    BLUE = "blue"


class ColourQuery(BaseModel):
    required: Colour
    optional: Colour | None = None
    several: list[Colour] | None = None


def test_enum_references_become_string_parameters_with_their_values():
    params = PydanticToOpenApiRequestMapper().map((ColourQuery, "query"))

    assert [(p.name, p.type.name, p.enum, p.required, p.many) for p in params] == [
        ("required", "STR", ["red", "blue"], True, False),
        ("optional", "STR", ["red", "blue"], False, False),
        ("several", "STR", ["red", "blue"], False, True),
    ]
