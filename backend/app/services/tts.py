from sqlalchemy.orm import Session

from app.models import Card


def attach_audio(db: Session, card: Card) -> None:
    """비어 있는 음성만 채우고 저장한다. 실패해도 예외를 내지 않고 비워 둔다."""
