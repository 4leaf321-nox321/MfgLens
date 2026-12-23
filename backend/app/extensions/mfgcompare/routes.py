"""제조 경쟁력 비교 — 확장 라우터. **읽기뿐이다** — 값을 바꾸는 자리는 온톨로지 객체다."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.extensions.mfgcompare import network, services
from app.extensions.mfgcompare.network_schemas import MfgEntitiesOut, MfgNetworkOut
from app.extensions.mfgcompare.schemas import MfgCasesOut, MfgCompareOut
from app.modules.accounts.models import User
from app.shared.auth import current_user

router = APIRouter(prefix="/ext/mfgcompare", tags=["ext:mfgcompare"])


@router.get("/benchmarks", response_model=MfgCasesOut)
def benchmarks(
    user: User = Depends(current_user), db: Session = Depends(get_db)
) -> MfgCasesOut:
    """비교 과제의 목록 — 질문 · 제품군 · 양편의 비교 대상."""
    return services.cases(db, user)


@router.get("/benchmarks/{benchmark_id}", response_model=MfgCompareOut)
def benchmark(
    benchmark_id: uuid.UUID,
    year: int | None = Query(default=None, ge=1990, le=2100, description="기준 연도"),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> MfgCompareOut:
    """비교 과제 하나의 양편 — 1층 결과 · 2층 효율 · 3층 가격 · 공장 원가 구성.

    기준 연도를 비우면 실적이 있는 가장 최근 회계연도다. 값마다 근거(`evidence`)의 열쇠가
    붙고, 그 기록은 `records` 에 있다. 빈 값에는 까닭(`missing`)이 붙는다.
    """
    return services.compare(db, user, str(benchmark_id), year)


@router.get("/network", response_model=MfgNetworkOut)
def network_overview(
    user: User = Depends(current_user), db: Session = Depends(get_db)
) -> MfgNetworkOut:
    """법인 지도의 바탕 — 회사마다의 법인 수 · 수록 범위와, 나라별 임금 · 전기요금 · 관세."""
    return network.overview(network.reader_for(db, user))


@router.get("/network/entities", response_model=MfgEntitiesOut)
def network_entities(
    company: list[uuid.UUID] = Query(min_length=1, max_length=30, description="기업의 id"),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> MfgEntitiesOut:
    """고른 기업의 법인 · 사업장 — 위치 · 역할 · 제품 · 금액(억원) · 수량과 연결 범위의 변동.

    볼 수 없는 기업은 빠진다. 하나도 볼 수 없으면 없다고 답한다.
    """
    return network.entities(network.reader_for(db, user), [str(one) for one in company])
