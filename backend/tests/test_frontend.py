import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture
def web(tmp_path, monkeypatch):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("화면")
    (dist / "assets" / "app-1.js").write_text("코드")
    (tmp_path / "secret.txt").write_text("비밀")
    monkeypatch.setattr(main, "DIST", dist)
    return TestClient(main.app)


def test_pages_open_without_being_cached(web):
    for path in ("/", "/words", "/cards/new"):
        r = web.get(path)
        assert (r.text, r.headers["cache-control"]) == ("화면", "no-cache")


def test_assets_are_cached_and_missing_ones_are_404(web):
    assert "immutable" in web.get("/assets/app-1.js").headers["cache-control"]
    assert web.get("/assets/app-0.js").status_code == 404
    assert web.get("/api/none").status_code == 404


def test_files_outside_the_build_are_not_served(web):
    assert web.get("/..%2Fsecret.txt").text == "화면"


def test_page_gets_only_the_public_supabase_values(web):
    (main.DIST / "index.html").write_text("<head></head>")
    values = '{"url": "http://supabase.test", "key": "public-key"}'
    for path in ("/", "/words", "/index.html"):
        assert web.get(path).text == f"<head><script>window.SUPABASE={values}</script></head>"
