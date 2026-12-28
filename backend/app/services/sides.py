"""카드 앞면과 뒷면에 놓는 조각의 규칙. DB나 외부 서비스에 의존하지 않는 순수 함수만 둔다."""

from collections.abc import Collection

BLANK = "____"
SENTENCE_PARTS = {"cloze", "cloze_other", "gap", "sentence"}


def problem(
    front: Collection[str],
    back: Collection[str],
    *,
    cloze_front: str,
    cloze_other: str,
    sentence: str,
    **others: object,
) -> str | None:
    """저장할 수 없으면 그 까닭을 돌려준다. others는 image·definition·meaning·note의 값이다."""
    used = {*front, *back}
    if len(used) < len(front) + len(back):
        return "같은 조각을 두 번 놓을 수 없습니다."
    if used & SENTENCE_PARTS and not sentence:
        return "예문을 써 주세요."
    if (used & {"cloze", "gap"} and BLANK not in cloze_front) or (
        "cloze_other" in used and BLANK not in cloze_other
    ):
        return f"빈칸 문장에 빈칸({BLANK})을 넣어 주세요."
    if {"cloze", "cloze_other"} <= used and cloze_front == cloze_other:
        return "앞면과 뒷면의 빈칸은 서로 달라야 합니다."
    # 음성은 저장한 뒤에 만들므로 있는 것으로 본다.
    filled = {"word", "audio"} | SENTENCE_PARTS | {part for part, value in others.items() if value}
    if not filled & {*front}:
        return "앞면에 보여 줄 내용이 없습니다."
    if not filled & {*back}:
        return "뒷면에 보여 줄 내용이 없습니다."
    return None
