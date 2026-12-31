"""Gemini를 부르는 코드는 이 파일에만 둔다."""

import logging
import time

from google import genai
from google.genai import types
from pydantic import ValidationError

from app.core.config import settings
from app.schemas import CardDraft

TIMEOUT_MS = 30_000
BUSY_WAIT_SECONDS = 1
PROMPT = """You write flashcard drafts for a learner of the language "{language}".
Word: {word}

Give at most 3 senses of the word, most common first. For each sense:
- part_of_speech: the part of speech
- definition_target: a simple explanation in {language}, without using the word itself
- meaning_ko: the short Korean dictionary translation of this sense,
  in correct Hangul words (한국어)
- sentence: an everyday example sentence in {language} using the word
- cloze_front: the same sentence with the word replaced by ____
- cloze_other: the same sentence with one other important word, not the word itself,
  replaced by ____ and the word left visible
- image_query: a concrete image search query in {language}
"""
# 읽던 글에서 만난 단어는 가장 흔한 뜻이 아니라 그 글의 뜻부터 받는다.
CONTEXT = """
The learner met the word in this sentence: {sentence}
Put the sense it has there first, and for that sense use exactly this sentence as sentence,
cloze_front and cloze_other. If the word is inflected there, blank out the inflected form.
"""

log = logging.getLogger(__name__)


class AiError(Exception):
    pass


def draft_senses(word: str, language_code: str, sentence: str = "") -> CardDraft:
    prompt = PROMPT.format(word=word, language=language_code)
    if sentence:
        prompt += CONTEXT.format(sentence=sentence)
    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_json_schema=CardDraft.model_json_schema(),
    )
    with genai.Client(
        api_key=settings.gemini_api_key, http_options=types.HttpOptions(timeout=TIMEOUT_MS)
    ) as client:
        # 형식이 틀리거나 Gemini가 붐비면(503) 한 번만 다시 요청한다.
        # SDK의 재시도 기능은 시간 초과까지 다시 시도해 1분을 기다리게 하므로 쓰지 않는다.
        for last in (False, True):
            try:
                response = client.models.generate_content(
                    model=settings.gemini_model,
                    contents=prompt,
                    config=config,
                )
            # SDK가 httpx2·httpx 예외를 감싸지 않고 그대로 던져서 넓게 잡는다.
            except Exception as e:
                log.warning("Gemini 호출 실패: %r", e)
                if not last and getattr(e, "code", None) == 503:
                    time.sleep(BUSY_WAIT_SECONDS)
                    continue
                raise AiError("Gemini 호출에 실패했습니다.") from e
            usage = response.usage_metadata
            if usage:
                # 생각 토큰도 출력 요금이라 함께 남긴다.
                log.info(
                    "Gemini 토큰: 입력 %s, 출력 %s, 생각 %s, 합계 %s",
                    usage.prompt_token_count,
                    usage.candidates_token_count,
                    usage.thoughts_token_count,
                    usage.total_token_count,
                )
            try:
                return CardDraft.model_validate_json(response.text or "")
            except ValidationError as e:
                log.warning("Gemini 응답 형식 오류: %s", e)
    raise AiError("Gemini 응답 형식이 올바르지 않습니다.")
