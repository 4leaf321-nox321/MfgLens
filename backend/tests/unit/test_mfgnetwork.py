"""법인 지도의 셈 — DB 없이 객체를 손으로 세워 본다.

지키는 것은 **법인을 더한 값이 자료보다 많이 말하지 않는다**는 것이다: 통화를 맞춘다 ·
관계기업을 그룹의 법인으로 세지 않는다 · 없는 값을 0 으로 주지 않는다 · 값에는 그 해가 붙는다.
"""

from __future__ import annotations

from typing import Any

import pytest

from app.extensions.mfgcompare import definitions as D
from app.extensions.mfgcompare import network
from app.extensions.mfgcompare.network_schemas import MfgEntityOut
from app.extensions.mfgcompare.reading import Row
from app.shared.errors import NotFound
from tests.unit.test_mfgcompare import Shelf

MAKES, SELLS = [D.MAKING], ["판매"]


class Map(Shelf):
    """한국 회사 하나와 그 법인들. 도시는 하노이 하나."""

    def __init__(self) -> None:
        super().__init__()
        self.korea = self.put(D.COUNTRY, "KR", "대한민국", region="한국")
        self.vietnam = self.put(D.COUNTRY, "VN", "베트남", region="동남아")
        self.hanoi = self.put(
            D.CITY, "hanoi", "하노이", country=self.vietnam.id, latitude=21.0, longitude=105.8
        )
        self.phone = self.put(D.PRODUCT, "smartphone", "스마트폰")
        for year, won, dong in ((2024, 1000.0, 25_000.0), (2025, 1400.0, 26_000.0)):
            self.put(
                D.FX,
                f"krw{year}",
                currency="KRW",
                rate_year=year,
                avg_per_usd=won,
                end_per_usd=won + 40,
            )
            self.put(
                D.FX,
                f"vnd{year}",
                currency="VND",
                rate_year=year,
                avg_per_usd=dong,
                end_per_usd=dong + 400,
            )
        self.local = self.put(
            D.COMPANY,
            "local",
            "국내전자 (KOREA)",
            hq_country=self.korea.id,
            entity_scope=D.WHOLE_LIST,
            entity_total=3,
        )

    def missing(self) -> list[str]:
        return []

    def notices(self) -> list[str]:
        return []

    def entity(self, key: str, where: Row, roles: list[str], **values: Any) -> Row:
        told = {"group_company": self.local.id, "country": where.id, **values}
        return self.put(D.ENTITY, key, entity_role=roles, **told)

    def money(self, entity: Row, year: int, currency: str = "KRW", **values: Any) -> Row:
        values = {"period_kind": D.ANNUAL, **values}
        return self.put(
            D.ENTITY_FACTS,
            f"{entity.key}-{year}",
            entity=entity.id,
            fiscal_year=year,
            currency=currency,
            **values,
        )

    def shown(self, entity: Row) -> MfgEntityOut:
        found = network.entities(self, [self.local.id]).entities
        return next(one for one in found if one.id == entity.id)


# --- 금액 ----------------------------------------------------------------------


def test_금액은_억원으로_맞춘다_손익은_평균_자산은_말일_환율() -> None:
    world = Map()
    plant = world.entity("plant", world.vietnam, MAKES)
    world.money(
        plant, 2025, "VND", revenue=26_000_000.0, total_assets=26_400_000.0, net_income=2_600.0
    )
    one = world.shown(plant)
    # 26조 동 = 10억 달러 = 1조 4,000억원. 자산은 말일 환율로 10억 달러 = 1조 4,400억원.
    assert (one.revenue, one.assets, one.net) == (14_000.0, 14_400.0, 1.4)


def test_원화와_달러는_환율표의_그_통화를_찾지_않는다() -> None:
    world = Map()
    home = world.entity("home", world.korea, MAKES)
    world.money(home, 2025, revenue=500.0)
    away = world.entity("away", world.vietnam, MAKES)
    world.money(away, 2025, "USD", revenue=100.0)
    assert (world.shown(home).revenue, world.shown(away).revenue) == (5.0, 1400.0)


def test_환율이_없는_해의_금액은_비운다() -> None:
    """어림한 환율로 채우면 그 값이 공시로 읽힌다."""
    world = Map()
    plant = world.entity("plant", world.vietnam, MAKES)
    world.money(plant, 2021, "VND", revenue=100.0)
    one = world.shown(plant)
    assert (one.year, one.revenue) == (2021, None)


def test_가장_최근_해의_값과_바로_앞_해의_매출() -> None:
    world = Map()
    plant = world.entity("plant", world.korea, MAKES)
    world.money(plant, 2025, revenue=1200.0, net_income=-30.0)
    world.money(plant, 2024, revenue=1000.0, total_assets=700.0)
    one = world.shown(plant)
    assert (one.year, one.revenue, one.before, one.net) == (2025, 12.0, 10.0, -0.3)
    # 자산은 앞 해에만 있다 — 앞 해의 것을 올해 값처럼 주지 않는다.
    assert one.assets is None


def test_반기의_매출을_한_해의_것으로_주지_않는다() -> None:
    world = Map()
    plant = world.entity("plant", world.korea, MAKES)
    world.money(plant, 2025, revenue=1200.0)
    world.money(plant, 2026, revenue=500.0, period_kind="반기")
    assert (world.shown(plant).year, world.shown(plant).revenue) == (2025, 12.0)


def test_한_해를_건너뛴_매출은_전년이_아니다() -> None:
    world = Map()
    plant = world.entity("plant", world.korea, MAKES)
    world.money(plant, 2025, revenue=1200.0)
    world.money(plant, 2023, revenue=1000.0)
    assert world.shown(plant).before is None


# --- 개요 ----------------------------------------------------------------------


def test_관계기업은_그룹의_법인으로_세지_않는다() -> None:
    world = Map()
    world.entity("plant", world.vietnam, MAKES, consolidation="종속기업")
    world.entity("site", world.korea, MAKES, consolidation="지배회사", unit_kind="사업장")
    shop = world.entity("shop", world.vietnam, SELLS, consolidation="종속기업")
    friend = world.entity("friend", world.korea, MAKES, consolidation="관계기업")
    for one in (shop, friend):
        world.money(one, 2025, revenue=100.0)
    (seen,) = network.overview(world).companies
    assert (seen.entities, seen.sites, seen.partners, seen.producing) == (3, 1, 1, 2)
    assert (seen.countries, seen.with_revenue, seen.with_assets) == (2, 1, 0)
    assert (seen.short, seen.home, seen.scope, seen.listed) == (
        "국내전자",
        "KR",
        D.WHOLE_LIST,
        3,
    )
    assert [(at.code, at.count) for at in seen.top] == [("KR", 1), ("VN", 1)]


def test_전체_목록을_실은_회사가_먼저_온다() -> None:
    """법인 수가 많아도 일부만 실은 회사는 아래다 — 수를 나란히 견줄 수 없다."""
    world = Map()
    world.entity("plant", world.vietnam, MAKES)
    other = world.put(D.COMPANY, "other", "다른가전", entity_scope="주요 자회사만")
    for key in ("a", "b", "c"):
        world.entity(key, world.vietnam, MAKES, group_company=other.id)
    world.put(D.COMPANY, "empty", "법인 없는 회사")
    assert [one.short for one in network.overview(world).companies] == ["국내전자", "다른가전"]


def test_배경은_대표_계열의_가장_최근_해_달러_값이다() -> None:
    world = Map()

    def wage(key: str, year: int, usd: float | None, kind: str = D.HEADLINE) -> None:
        world.put(
            D.FACTOR,
            key,
            indicator=D.WAGE,
            country=world.vietnam.id,
            stat_year=year,
            series_kind=kind,
            value_usd_fx=usd,
        )

    wage("a", 2023, 300.0)
    wage("b", 2024, 320.0)
    wage("c", 2025, None)
    wage("d", 2025, 999.0, kind="참고")
    (shade,) = network.overview(world).shades
    assert (shade.key, shade.values["VN"].value, shade.values["VN"].year) == (
        "wage",
        320.0,
        2024,
    )


# --- 법인 ----------------------------------------------------------------------


def test_위치는_좌표가_있는_도시일_때만_준다() -> None:
    world = Map()
    nowhere = world.put(D.CITY, "nowhere", "어딘가", country=world.vietnam.id)
    plant = world.entity(
        "plant", world.vietnam, MAKES, place=world.hanoi.id, place_basis="주소"
    )
    lost = world.entity("lost", world.vietnam, MAKES, place=nowhere.id)
    found = network.entities(world, [world.local.id])
    assert list(found.cities) == [world.hanoi.id]
    assert (found.cities[world.hanoi.id].country, world.shown(plant).basis) == ("VN", "주소")
    assert (world.shown(lost).city, world.shown(lost).country) == (None, "VN")


def test_공장_하나의_수량은_종류마다_가장_최근_해의_것이다() -> None:
    world = Map()
    plant = world.entity("plant", world.vietnam, MAKES)
    for year, output, capacity in ((2024, 900.0, 1500.0), (2025, 1000.0, None)):
        world.put(
            D.OUTPUT,
            f"made-{year}",
            entity=plant.id,
            fiscal_year=year,
            period_kind=D.ANNUAL,
            volume_unit=D.THOUSANDS,
            product_category=world.phone.id,
            output=output,
            capacity=capacity,
        )
    world.put(
        D.OUTPUT,
        "half",
        entity=plant.id,
        fiscal_year=2026,
        period_kind="반기",
        volume_unit=D.THOUSANDS,
        output=400.0,
    )
    made = {one.kind: (one.year, one.value) for one in world.shown(plant).made}
    assert made == {"output": (2025, 1000.0), "capacity": (2024, 1500.0)}


def test_생산법인의_재무제표에_적힌_대수도_그_공장의_수량이다() -> None:
    world = Map()
    plant = world.entity("plant", world.vietnam, MAKES)
    world.put(
        D.PLANT,
        "p",
        entity=plant.id,
        fiscal_year=2025,
        product_category=world.phone.id,
        output_k=4285.0,
    )
    (made,) = world.shown(plant).made
    assert (made.kind, made.value, made.product) == ("output", 4285.0, world.phone.id)


def test_근거는_금액의_문서이고_없으면_법인의_문서다() -> None:
    world = Map()
    filed = world.put(D.DISCLOSURE, "filing", "사업보고서", source_url="https://example.com/f")
    listed = world.put(D.DISCLOSURE, "list", "종속기업 목록")
    rich = world.entity("rich", world.korea, MAKES, source=listed.id, source_page="p.9")
    world.money(rich, 2025, revenue=1.0, source=filed.id, source_page="p.31")
    poor = world.entity("poor", world.korea, SELLS, source=listed.id, source_page="p.10")
    gone = world.entity("gone", world.korea, SELLS, source="disclosure/deleted")
    assert (world.shown(rich).paper, world.shown(rich).page) == (filed.id, "p.31")
    assert (world.shown(poor).paper, world.shown(poor).page) == (listed.id, "p.10")
    assert world.shown(gone).paper is None
    papers = network.entities(world, [world.local.id]).papers
    assert papers[filed.id].url == "https://example.com/f"


def test_변동은_최근_해부터_편입과_제외로() -> None:
    world = Map()
    for key, year, direction, name in (
        ("a", 2024, "편입", "가"),
        ("b", 2025, "제외", "나"),
        ("c", 2025, "편입", "다"),
    ):
        world.put(
            D.ENTITY_CHANGE,
            key,
            company=world.local.id,
            change_year=year,
            direction=direction,
            entity_name=name,
            change_kind="설립",
        )
    found = network.entities(world, [world.local.id]).changes
    assert [(one.year, one.direction, one.name) for one in found] == [
        (2025, "제외", "나"),
        (2025, "편입", "다"),
        (2024, "편입", "가"),
    ]


def test_볼_수_있는_기업이_없으면_없다고_답한다() -> None:
    with pytest.raises(NotFound):
        network.entities(Map(), ["company/other"])
