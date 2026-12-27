import pytest

from rating_app.application_schemas.ukma_data_api import OfferingTerm


# The catalog sync reads these credits as decimals and has no check of its own.
@pytest.mark.parametrize("credits", ["NaN", "Infinity", "-Infinity", float("nan"), float("inf")])
def test_offering_term_refuses_credits_that_are_not_finite(credits):
    row = {
        "termId": "term",
        "semesters": [1],
        "credits": credits,
        "hoursPerWeek": None,
        "lectureHours": None,
        "seminarHours": None,
        "practiceHours": None,
        "control": None,
    }

    with pytest.raises(ValueError, match="UKMA Data numbers must be finite"):
        OfferingTerm.model_validate(row)
