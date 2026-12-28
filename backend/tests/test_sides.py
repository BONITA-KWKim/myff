import pytest

from app.services import sides

TEXTS = {"cloze_front": "El ____ ladra.", "cloze_other": "El perro ____.", "sentence": "El perro."}


@pytest.mark.parametrize(
    ("front", "back", "values", "reason"),
    [
        (["word", "word"], ["audio"], {}, "두 번"),
        (["word"], ["word"], {}, "두 번"),
        (["cloze"], ["word"], {"sentence": ""}, "예문"),
        (["cloze"], ["word"], {"cloze_front": "El perro."}, "빈칸(____)"),
        (["gap"], ["word"], {"cloze_front": ""}, "빈칸(____)"),
        (["word"], ["cloze_other"], {"cloze_other": ""}, "빈칸(____)"),
        (["cloze"], ["cloze_other"], {"cloze_other": TEXTS["cloze_front"]}, "서로 달라야"),
        (["image", "definition"], ["word"], {}, "앞면에"),
        (["word"], ["meaning", "note"], {}, "뒷면에"),
    ],
)
def test_problem(front, back, values, reason):
    assert reason in sides.problem(front, back, **TEXTS | values)


@pytest.mark.parametrize(
    ("front", "back", "values"),
    [
        (["word"], ["definition", "meaning"], {"definition": "animal", "meaning": "개"}),
        (["image"], ["word"], {"image": "id"}),
        (["image", "cloze"], ["cloze_other"], {}),
        (["gap", "word"], ["sentence"], {}),
        (["audio"], ["word"], {"sentence": "", "cloze_front": "", "cloze_other": ""}),
    ],
)
def test_no_problem(front, back, values):
    assert sides.problem(front, back, **TEXTS | values) is None
