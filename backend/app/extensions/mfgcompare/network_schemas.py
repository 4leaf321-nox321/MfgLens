"""법인 지도의 응답 모양 — 이름 앞의 `Mfg` 는 `schemas.py` 와 같은 까닭으로 떼지 않는다.

금액은 모두 **억원**이다. 회사마다 보고 통화가 달라(원 · 위안 · 대만달러 · 루피 …) 서버가 한
통화로 맞춘다 — 매출 · 순이익은 그 해 평균 환율, 자산은 그 해 말 환율.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class MfgNetworkPlaceOut(BaseModel):
    code: str
    count: int


class MfgNetworkCompanyOut(BaseModel):
    """법인이 등록된 기업 하나 — 개요 표의 한 줄."""

    id: str
    key: str
    label: str
    short: str
    home: str | None
    """본사 소재국."""
    scope: str | None
    """법인을 어디까지 실었나 — 전체 목록 · 주요 자회사만 · 일부만."""
    scope_note: str | None
    listed: int | None
    """회사가 공시한 종속기업 수."""
    entities: int
    """법인 · 사업장의 수 — 관계 · 공동기업은 세지 않는다. 아래의 수도 모두 그렇다."""
    sites: int
    """그중 법인이 아닌 사업장."""
    partners: int
    """관계 · 공동기업의 수."""
    producing: int
    countries: int
    """법인 · 사업장을 둔 나라의 수 — 본사 소재국도 센다."""
    top: list[MfgNetworkPlaceOut]
    """생산 법인 · 사업장이 많은 나라부터 셋."""
    with_revenue: int
    with_assets: int


class MfgNetworkCountryOut(BaseModel):
    code: str
    label: str
    region: str


class MfgNetworkProductOut(BaseModel):
    id: str
    key: str
    label: str
    parent: str | None


class MfgShadeValueOut(BaseModel):
    value: float
    year: int | None = None


class MfgShadeOut(BaseModel):
    """지도의 배경 하나 — 나라마다 값 하나."""

    key: str
    label: str
    unit: str
    digits: int
    cuts: list[float]
    """단계를 가르는 값 — 다섯 단계면 넷."""
    note: str
    values: dict[str, MfgShadeValueOut]


class MfgNetworkOut(BaseModel):
    ready: bool
    missing_types: list[str]
    notices: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
    companies: list[MfgNetworkCompanyOut] = Field(default_factory=list)
    countries: list[MfgNetworkCountryOut] = Field(default_factory=list)
    products: list[MfgNetworkProductOut] = Field(default_factory=list)
    shades: list[MfgShadeOut] = Field(default_factory=list)


class MfgMadeOut(BaseModel):
    """그 공장 하나의 수량 — 천 대."""

    kind: Literal["output", "capacity"]
    product: str | None
    item: str | None = None
    """문서가 적은 품목 이름 — 제품군과 범위가 다를 때만."""
    year: int
    value: float
    note: str | None = None


class MfgEntityOut(BaseModel):
    id: str
    company: str
    label: str
    name: str | None = None
    """원어 명칭 — 이름과 같으면 비운다."""
    unit: str | None = None
    """법인 · 사업장."""
    tie: str | None = None
    """지배회사 · 종속기업 · 관계기업 · 공동기업."""
    country: str | None = None
    city: str | None = None
    basis: str | None = None
    """위치의 근거 — 주소 · 생산지 · 이름 · 가까운 도시."""
    roles: list[str]
    products: list[str]
    since: int | None = None
    """설립 연도."""
    year: int | None = None
    """아래 금액의 회계연도."""
    revenue: float | None = None
    before: float | None = None
    """전년 매출."""
    assets: float | None = None
    net: float | None = None
    made: list[MfgMadeOut] = Field(default_factory=list)
    paper: str | None = None
    """근거 문서 — `papers` 의 열쇠."""
    page: str | None = None


class MfgCityOut(BaseModel):
    label: str
    country: str | None
    lat: float
    lon: float


class MfgPaperOut(BaseModel):
    label: str
    url: str | None


class MfgEntityChangeOut(BaseModel):
    company: str
    year: int
    direction: str
    """편입 · 제외."""
    kind: str | None
    name: str
    entity: str | None = None
    region: str | None = None
    paper: str | None = None
    page: str | None = None


class MfgEntitiesOut(BaseModel):
    entities: list[MfgEntityOut]
    cities: dict[str, MfgCityOut]
    changes: list[MfgEntityChangeOut]
    papers: dict[str, MfgPaperOut]
    hidden: list[Literal["revenue", "assets", "net"]]
    """열람 제한으로 가려진 금액 — 「미공시」 와 다른 말로 적으라고 따로 준다."""
