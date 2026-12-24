from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse

from app.api import cards, media, reviews, settings, today, words
from app.core.auth import current_user
from app.core.config import ROOT

DIST = ROOT / "frontend" / "dist"

app = FastAPI(title="myff")

# 모든 API에 로그인을 요구한다. 새 API를 추가해도 빠뜨리지 않도록 한곳에서 건다.
api = APIRouter(prefix="/api", dependencies=[Depends(current_user)])
for module in (today, reviews, cards, words, media, settings):
    api.include_router(module.router)
app.include_router(api)


@app.get("/{path:path}", include_in_schema=False)
def frontend(path: str) -> FileResponse:
    """빌드된 화면. 파일이 없는 주소는 화면이 처리하도록 index.html을 준다."""
    if path.startswith("api/"):
        raise HTTPException(404)
    file = (DIST / path).resolve()
    if not (file.is_relative_to(DIST) and file.is_file()):
        file = DIST / "index.html"
    if not Path(file).is_file():
        raise HTTPException(404, "화면이 아직 빌드되지 않았습니다.")
    return FileResponse(file)
