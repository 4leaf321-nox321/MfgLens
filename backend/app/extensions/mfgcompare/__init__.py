"""확장 `mfgcompare` — 제조 경쟁력 비교.

비교 과제 하나를 열면 양편(기업 · 사업부문)을 세 층(결과 · 효율 · 가격)과 공장 원가 구성으로
나란히 보인다. 법인 지도는 회사마다 법인을 어느 나라에 어떤 역할로 두었는지 보인다. 이
플랫폼(MfgLens)의 온톨로지에 기대는 화면이라 코어가 아니라 확장이다 — 이 확장을 안 켠 설치에는
메뉴도 경로도 없다(켜짐은 관리 › 서버 › 「확장 모듈」).

**코어는 이 확장을 모른다.** 여기서 코어를 부르되 그 반대는 없다 — 구조 시험이 지킨다.
"""

from __future__ import annotations

from fastapi import APIRouter

from app.extensions.mfgcompare import routes, services
from app.shared import extensions as extension_points

#: 이 확장이 하는 일 한 줄 — 플랫폼 자기소개(MCP 안내문)와 서버 화면이 이름 곁에 싣는다.
DESCRIPTION = (
    "제조 경쟁력 비교 — 비교 과제의 양편을 결과 · 효율 · 가격과 공장 원가 구성으로 나란히, "
    "회사별 법인을 지도와 표로"
)


def register(api: APIRouter) -> None:
    """코어가 부르는 유일한 자리 — 라우터 · 확장 지점을 여기서 연다. 읽기뿐이라 PAT 범위는
    따로 열지 않는다(`read` 로 된다)."""
    api.include_router(routes.router)
    # 타입의 slug 와 키가 코드에 박혀 있다 — 이름을 바꾸면 화면이 빈 칸을 읽는다.
    extension_points.register_type_guard(services.held_types)
