import json
import logging

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, Response

from app.api import cards, media, reviews, settings, stats, today, words
from app.core.auth import current_user
from app.core.config import ROOT
from app.core.config import settings as env

# 라이브러리 기록은 경고부터, 앱의 기록(Gemini 토큰 사용량)은 정보부터 남긴다.
logging.basicConfig()
logging.getLogger("app").setLevel(logging.INFO)

DIST = ROOT / "frontend" / "dist"

# 화면이 로그인할 때 쓰는 공개 값. Vercel은 이미지를 빌드할 때 환경 변수를 넘겨주지 않아서,
# 화면을 내보낼 때 넣는다.
PUBLIC = json.dumps({"url": env.supabase_url, "key": env.vite_supabase_publishable_key})

app = FastAPI(title="myff")
app.add_middleware(GZipMiddleware)

# 모든 API에 로그인을 요구한다. 새 API를 추가해도 빠뜨리지 않도록 한곳에서 건다.
api = APIRouter(prefix="/api", dependencies=[Depends(current_user)])
for module in (today, reviews, cards, words, media, settings, stats):
    api.include_router(module.router)
app.include_router(api)


@app.get("/{path:path}", include_in_schema=False)
def frontend(path: str) -> Response:
    """빌드된 화면. 파일이 없는 주소는 화면이 처리하도록 index.html을 준다."""
    file = (DIST / path).resolve()
    if not (file.is_relative_to(DIST) and file.is_file()):
        file = DIST / "index.html"
        if path.startswith(("api/", "assets/")) or not file.is_file():
            raise HTTPException(404)
    # assets는 내용이 바뀌면 이름도 바뀐다. 나머지는 배포 직후 옛 화면이 뜨지 않게 매번 확인한다.
    cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
    headers = {"Cache-Control": cache}
    if file == DIST / "index.html":
        script = f"<script>window.SUPABASE={PUBLIC}</script></head>"
        html = file.read_text(encoding="utf-8").replace("</head>", script, 1)
        return HTMLResponse(html, headers=headers)
    return FileResponse(file, headers=headers)
