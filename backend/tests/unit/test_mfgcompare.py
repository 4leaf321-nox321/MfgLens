"""확장 `mfgcompare` 의 셈 — DB 없이 객체를 손으로 세워 본다.

지키는 것은 **틀린 값이 그럴듯하게 보이지 않는다**는 것이다: 대상의 이익이 없으면 묶음
공시를 이름과 함께 보인다 · 같은 부문을 두 번 세지 않는다 · 공장 한 곳의 생산능력을 회사
것으로 읽지 않는다 · 빈 값에는 까닭이 있다.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterable
from datetime import date
from pathlib import Path
from typing import Any

from app.branding import DEFAULT_APP_SLUG
from app.extensions.mfgcompare import definitions as D
from app.extensions.mfgcompare.layers import Facts, Layers, Party, highlights, quarter_of
from app.extensions.mfgcompare.reading import Reader, Row, aside, plain, scope_of
from app.extensions.mfgcompare.schemas import MfgPartyOut, Side

HERE = Path(D.__file__).parent
ONTOLOGY = HERE.parents[3] / "ontology" / f"{DEFAULT_APP_SLUG}-ontology.json"


class Shelf(Reader):
    """손으로 세운 객체 — 진짜 `Reader` 와 같은 물음에 답한다."""

    def __init__(self) -> None:
        self.held: dict[str, Row] = {}
        self.lines: list[tuple[str, str, str]] = []

    def put(self, slug: str, key: str, label: str = "", **values: Any) -> Row:
        row = Row(id=f"{slug}/{key}", slug=slug, key=key, label=label or key, values=values)
        self.held[row.id] = row
        return row

    def rows(self, slug: str, **among: Iterable[str]) -> list[Row]:
        wanted = {key: set(values) for key, values in among.items()}
        found = [
            one
            for one in self.held.values()
            if one.slug == slug
            and all(one.values.get(key) in values for key, values in wanted.items())
        ]
        return sorted(found, key=lambda one: one.key)

    def by_id(self, slug: str, ids: Iterable[str]) -> dict[str, Row]:
        wanted = set(ids)
        return {one.id: one for one in self.rows(slug) if one.id in wanted}

    def links(
        self, relation: str, sources: Iterable[str]
    ) -> list[tuple[str, str, dict[str, Any]]]:
        wanted = set(sources)
        return [
            (src, dst, {})
            for kind, src, dst in self.lines
            if kind == relation and src in wanted
        ]

    # --- 자주 세우는 것 ------------------------------------------------------

    def facts(self, owner: Row, year: int, **values: Any) -> Row:
        """연간 실적 하나 — 기업이면 연결, 부문이면 부문 실적."""
        segment = owner.slug == D.SEGMENT
        slug, side = (
            (D.SEGMENT_FACTS, {"segment": owner.id})
            if segment
            else (D.COMPANY_FACTS, {"company": owner.id, "statement_basis": D.CONSOLIDATED})
        )
        told = {
            "period_kind": D.ANNUAL,
            "period_end": f"{year}-12-31",
            "currency": "KRW",
            **side,
            **values,
        }
        key = f"{owner.key}-{year}-{told['period_kind']}-{told['period_end']}"
        return self.put(slug, key, fiscal_year=year, **told)


class World:
    """가전 아래 냉장고 · 세탁기, 그리고 TV. 한국과 중국에 기업 하나씩."""

    def __init__(self) -> None:
        shelf = self.shelf = Shelf()
        self.korea = shelf.put(D.COUNTRY, "KR", "대한민국")
        self.china = shelf.put(D.COUNTRY, "CN", "중국")
        self.poland = shelf.put(D.COUNTRY, "PL", "폴란드")
        self.appliance = shelf.put(D.PRODUCT, "home_appliance", "생활가전")
        self.fridge = shelf.put(D.PRODUCT, "refrigerator", "냉장고")
        self.washer = shelf.put(D.PRODUCT, "washer", "세탁기")
        self.tv = shelf.put(D.PRODUCT, "tv", "TV")
        for child in (self.fridge, self.washer):
            shelf.lines.append((D.PARENT_RELATION, child.id, self.appliance.id))
        shelf.put(D.FX, "krw", currency="KRW", rate_year=2025, avg_per_usd=1400.0)
        shelf.put(D.FX, "cny", currency="CNY", rate_year=2025, avg_per_usd=7.0)
        self.local = shelf.put(
            D.COMPANY, "local", "국내전자 (KOREA)", hq_country=self.korea.id
        )
        self.rival = shelf.put(D.COMPANY, "rival", "경쟁가전", hq_country=self.china.id)

    def segment(self, key: str, label: str, *products: Row, **values: Any) -> Row:
        told = {"company": self.local.id, **values}
        return self.shelf.put(
            D.SEGMENT, key, label, products=[one.id for one in products], **told
        )

    def layers(
        self, *sides: tuple[Side, Row], asked: Row | None = None, year: int = 2025
    ) -> Layers:
        companies = {one.id: one for one in self.shelf.rows(D.COMPANY)}
        self.parties = [
            Party(
                row=row, company=companies[row.ref("company") or row.id], side=side, role=None
            )
            for side, row in sides
        ]
        products = {one.id: one for one in self.shelf.rows(D.PRODUCT)}
        scope = scope_of(self.shelf, [(asked or self.appliance).id], products)
        return Layers(
            self.shelf,
            scope=scope,
            products=products,
            facts=Facts(self.shelf, {one.company.id for one in self.parties}),
            parties=self.parties,
            year=year,
        )

    def party(self, row: Row, side: Side = "B", **more: Any) -> MfgPartyOut:
        layers = self.layers((side, row), **more)
        return layers.party(self.parties[0])


# --- 1층: 이익률 ----------------------------------------------------------------


def test_자기_이익이_있으면_그것이_대표_값이다() -> None:
    world = World()
    own = world.segment("hs", "HS사업본부 (생활가전)", world.fridge, world.washer)
    world.shelf.facts(own, 2025, revenue=200.0, operating_profit=10.0)
    world.shelf.facts(own, 2024, revenue=100.0, operating_profit=-4.0)
    shown = world.party(own)
    assert [one.scope for one in shown.margins] == ["own"]
    assert (shown.margins[0].figure.value, shown.margins[0].figure.before) == (5.0, -4.0)
    assert shown.short == "국내전자 HS사업본부"


def test_이익이_공시되지_않으면_가장_작은_묶음을_이름과_함께() -> None:
    """묶음의 값이 대상의 값으로 읽히면 안 된다 — 자기 줄은 까닭과 함께 남는다."""
    world = World()
    da = world.segment("da", "DA 사업부 (생활가전)", world.fridge, world.washer)
    wide = world.segment("dx", "DX 부문", world.fridge, world.washer, world.tv)
    bundle = world.segment("cooling", "주방 · 의류", world.fridge, world.washer)
    phones = world.segment("phones", "세탁기만", world.washer)
    world.shelf.facts(da, 2025, revenue=100.0)
    for one, profit in ((wide, 50.0), (bundle, 3.0), (phones, 9.0)):
        world.shelf.facts(one, 2025, revenue=100.0, operating_profit=profit)
    first, own = world.party(da).margins
    assert (first.scope, first.label, first.figure.value) == ("bundle", "주방 · 의류", 3.0)
    assert (own.scope, own.figure.value) == ("own", None)
    assert own.figure.missing == "미공시 — 영업이익"


def test_묶음도_없으면_까닭만_남는다() -> None:
    world = World()
    da = world.segment("da", "DA 사업부", world.fridge)
    (only,) = world.party(da).margins
    assert (only.scope, only.figure.value) == ("own", None)
    assert only.figure.missing == "기록 없음 — 2025년 실적"


def test_기업은_연결_전체와_범위_안의_보고부문을_본다() -> None:
    """지역 부문 · 다른 제품이 섞인 부문은 빼고, 두 보고서가 따로 실은 같은 부문은 하나만."""
    world = World()
    owner = {"company": world.rival.id, "segment_level": D.REPORTED}
    world.shelf.facts(world.rival, 2025, revenue=1000.0, operating_profit=80.0, currency="CNY")
    fridge = world.segment("r1", "[보고부문] 냉장고/냉동고", world.fridge, **owner)
    again = world.segment("r2", "Refrigerators", world.fridge, **owner)
    washer = world.segment("r3", "[보고부문] 세탁", world.washer, **owner)
    mixed = world.segment("r4", "[보고부문] 기타", world.washer, world.tv, **owner)
    region = world.segment("r5", "북미", **owner)
    group = world.segment("r6", "사업부 단위", world.washer, company=world.rival.id)
    for one, revenue in (
        (fridge, 500.0),
        (again, 502.0),
        (washer, 300.0),
        (mixed, 90.0),
        (region, 400.0),
        (group, 200.0),
    ):
        world.shelf.facts(one, 2025, revenue=revenue, operating_profit=revenue / 10)
    world.shelf.facts(fridge, 2024, revenue=400.0, operating_profit=20.0)
    # 별도 재무제표는 본사만의 것이라 연결 전체의 자리에 서면 안 된다.
    world.shelf.put(
        D.COMPANY_FACTS,
        "a-separate",
        company=world.rival.id,
        statement_basis="별도",
        fiscal_year=2025,
        period_kind=D.ANNUAL,
        currency="CNY",
        revenue=100.0,
        operating_profit=50.0,
    )
    shown = world.party(world.rival, "A")
    assert [(one.scope, one.label) for one in shown.margins] == [
        ("own", "연결 전체"),
        ("part", "냉장고/냉동고"),
        ("part", "세탁"),
    ]
    assert shown.margins[0].figure.value == 8.0
    # 위안 10억을 그 해 평균 환율로 — 1,000 / 7 x 1,400 = 20만 백만원 = 0.2조원.
    assert shown.margins[0].revenue_won == 0.2
    assert shown.efficiency is None


# --- 1층: 분기 ------------------------------------------------------------------


def test_분기는_끝난_달로_맞춘다() -> None:
    world = World()
    own = world.segment("hs", "HS사업본부", world.fridge)
    world.shelf.facts(own, 2025, revenue=100.0, operating_profit=5.0)
    for year, end, profit in (
        (2025, "2024-12-28", 7.0),
        (2025, "2025-03-31", 3.0),
        (2025, "2025-12-31", -2.0),
    ):
        world.shelf.facts(
            own,
            year,
            period_kind=D.QUARTERLY,
            period_end=end,
            revenue=100.0,
            operating_profit=profit,
        )
    shown = world.party(own)
    assert [one.quarter for one in shown.quarters][:4] == [f"2024Q{n}" for n in range(1, 5)]
    assert [one.value for one in shown.quarters] == [None] * 3 + [7.0, 3.0, None, None, -2.0]
    assert shown.quarters_of == "HS사업본부"
    assert [quarter_of(date(2024, month, 1)) for month in (3, 4, 10)] == [
        "2024Q1",
        "2024Q2",
        "2024Q4",
    ]


# --- 1층: 생산 ------------------------------------------------------------------


def _made(world: World, owner: Row, year: int, product: Row, **values: Any) -> Row:
    company = owner.ref("company") or owner.id
    segment = {"segment": owner.id} if owner.slug == D.SEGMENT else {}
    return world.shelf.put(
        D.OUTPUT,
        f"{owner.key}-{year}-{product.key}-{len(world.shelf.held)}",
        company=company,
        product_category=product.id,
        fiscal_year=year,
        period_kind=D.ANNUAL,
        volume_unit="천 대",
        **segment,
        **values,
    )


def test_가동률은_인쇄된_값이_먼저다() -> None:
    world = World()
    own = world.segment("hs", "HS사업본부", world.fridge, world.washer)
    _made(world, own, 2025, world.fridge, capacity=100.0, output=80.0, utilization_pct=81.5)
    _made(world, own, 2025, world.washer, capacity=200.0, output=150.0)
    _made(world, own, 2024, world.washer, capacity=200.0, output=100.0)
    shown = world.party(own).outputs
    assert [(one.label, one.utilization.value) for one in shown] == [
        ("세탁기", 75.0),
        ("냉장고", 81.5),
    ]
    assert shown[0].utilization.before == 50.0


def test_문서의_품목이_제품군보다_넓으면_그_이름을_함께_준다() -> None:
    """「TV」 줄의 4,436만 대가 모니터까지 담은 수라는 것이 비고에만 있으면 아무도 모른다."""
    world = World()
    _made(world, world.rival, 2025, world.tv, output=9.0, disclosed_item="TV, 모니터 등")
    _made(world, world.rival, 2025, world.fridge, output=5.0)
    (tv,) = world.party(world.rival, "A", asked=world.tv).outputs
    assert (tv.label, tv.item) == ("TV", "TV, 모니터 등")
    (fridge,) = world.party(world.rival, "A").outputs
    assert (fridge.label, fridge.item) == ("냉장고", None)


def test_생산능력만_있는_기록은_회사_값으로_보이지_않는다() -> None:
    """한 공장의 생산능력이 회사 것으로 읽혔다(하이얼 「에어컨 600만 대」 는 태국 한 곳)."""
    world = World()
    _made(world, world.rival, 2025, world.fridge, capacity=6000.0)
    layers = world.layers(("A", world.rival))
    shown = layers.party(world.parties[0])
    assert shown.outputs == []
    assert shown.outputs_missing == "미공시 — 생산 · 판매 수량"
    assert any("생산능력만 있는 기록 1건" in one for one in layers.notices)


def test_그_해_기록이_있으면_전년에만_있는_줄은_빠진다() -> None:
    """없앤 옛 분류가 새 분류와 나란히 서면 같은 제품을 두 번 센다."""
    world = World()
    _made(world, world.rival, 2025, world.fridge, output=10.0)
    _made(world, world.rival, 2024, world.washer, output=90.0)
    assert [one.label for one in world.party(world.rival, "A").outputs] == ["냉장고"]

    lone = World()
    _made(lone, lone.rival, 2024, lone.washer, sales_volume=90.0)
    (only,) = lone.party(lone.rival, "A").outputs
    assert (only.year, only.sales) == (2024, 90.0)
    assert only.utilization.missing == "미공시 — 생산능력, 생산실적"


def test_다른_제품과_다른_부문의_생산은_섞이지_않는다() -> None:
    world = World()
    own = world.segment("hs", "HS사업본부", world.fridge)
    other = world.segment("ms", "MS사업본부", world.tv)
    _made(world, own, 2025, world.fridge, output=10.0)
    _made(world, other, 2025, world.tv, output=20.0)
    assert [one.label for one in world.party(own).outputs] == ["냉장고"]
    # 기업이 대상이면 어느 부문의 것이든 — 다만 비교하는 제품만.
    assert [one.label for one in world.party(world.local).outputs] == ["냉장고"]


# --- 2층 ------------------------------------------------------------------------


def _efficiency(world: World, company: Row, segment: Row | None = None, **values: Any) -> Row:
    side = {"segment": segment.id} if segment else {}
    key = f"eff-{(segment or company).key}-{values.get('fiscal_year', 2025)}"
    told = {"fiscal_year": 2025, **values}
    return world.shelf.put(D.EFFICIENCY, key, company=company.id, **side, **told)


def test_효율이_비면_빠진_항목을_말한다() -> None:
    world = World()
    own = world.segment("hs", "HS사업본부", world.fridge)
    _efficiency(world, world.local, own, calc_status="미공시", missing="인건비 · 유형자산")
    _efficiency(world, world.local, calc_status="계산됨", labour_share_pct=65.0)
    layers = world.layers(("B", own))
    shown = layers.party(world.parties[0]).efficiency
    assert shown is not None and shown.labour_share.value is None
    assert shown.labour_share.missing == "미공시 — 인건비 · 유형자산"
    whole = layers.company(world.local, "B", direct=False)
    assert whole.efficiency.labour_share.value == 65.0
    assert (
        world.layers(("A", world.rival))
        .company(world.rival, "A", direct=True)
        .efficiency.labour_share.missing
        == "기록 없음 — 2025년 부가가치 효율"
    )


def test_연결_손익의_몫과_재고일수() -> None:
    world = World()
    world.shelf.facts(
        world.rival,
        2025,
        revenue=1000.0,
        cogs=730.0,
        sga=150.0,
        operating_profit=80.0,
        inventory=146.0,
        capex=60.0,
        depreciation_amortization=50.0,
    )
    shown = world.layers(("A", world.rival)).company(world.rival, "A", direct=True).profile
    assert (shown.cogs.value, shown.sga.value, shown.profit.value) == (73.0, 15.0, 8.0)
    assert (shown.inventory_days.value, shown.capex_ratio.value) == (73.0, 120.0)
    assert shown.rnd.missing == "미공시 — 연구개발비"


def test_원가_구성은_분모마다_따로_모은다() -> None:
    world = World()

    def cost(basis: str, item: str, **values: Any) -> None:
        world.shelf.put(
            D.COST_MIX,
            f"{basis}-{item}-{len(world.shelf.held)}",
            company=world.rival.id,
            fiscal_year=2025,
            period_kind=D.ANNUAL,
            cost_basis=basis,
            cost_item=item,
            **values,
        )

    cost("매출원가 구성", "원재료 · 상품", share_pct=84.0, product_category=world.appliance.id)
    cost("매출원가 구성", "기타", share_pct=7.0, product_category=world.appliance.id)
    cost("매출원가 구성", "기타", share_pct=9.0, product_category=world.appliance.id)
    cost("매출원가 구성", "기타", share_pct=99.0, product_category=world.tv.id)
    cost("성격별 비용(전체)", "인건비", amount=12.0)
    made, whole = (
        world.layers(("A", world.rival)).company(world.rival, "A", direct=True).cost_mix
    )
    assert (made.basis, made.label) == ("매출원가 구성", "생활가전")
    assert [(one.item, one.share) for one in made.parts] == [
        ("원재료 · 상품", 84.0),
        ("기타", 16.0),
    ]
    # 근거는 항목마다 — 「기타」 는 두 기록을 더한 값이다. 비중이 없으면 묶음이 든다.
    assert [len(one.evidence) for one in made.parts] == [1, 2]
    assert (made.evidence, len(whole.evidence)) == ([], 1)
    assert (whole.label, whole.parts) == (None, [])
    assert whole.missing == "미공시 — 비중(금액만 공시)"


# --- 3층 ------------------------------------------------------------------------


def _trade(world: World, country: Row, year: int = 2025, **values: Any) -> Row:
    told = {"hs_code": "841810", "product_category": world.fridge.id, **values}
    return world.shelf.put(
        D.TRADE,
        f"{country.key}-{year}-{told['hs_code']}-{len(world.shelf.held)}",
        country=country.id,
        stat_year=year,
        measure=D.EXPORT,
        **told,
    )


def test_신고처가_둘이면_값이_있는_쪽을_쓴다() -> None:
    world = World()
    _trade(world, world.korea, value_usd_m=1400.0)
    _trade(world, world.korea, usd_per_kg=7.05, value_yoy_pct=-28.5)
    _trade(world, world.korea, 2024, usd_per_kg=7.9)
    _trade(world, world.china, usd_per_kg=3.1, usd_per_unit=181.0, value_usd_m=9000.0)
    _trade(world, world.poland, usd_per_unit=480.0, value_usd_m=900.0)
    # 단가를 아는 나라가 하나뿐인 품목은 싣지 않는다 · 기준 연도 뒤의 통계도 보지 않는다.
    _trade(world, world.china, hs_code="845012", usd_per_kg=2.0)
    _trade(world, world.china, 2026, usd_per_kg=99.0)
    da = world.segment("da", "DA 사업부", world.fridge)
    shown = world.layers(("A", world.rival), ("B", da)).exports()
    assert (shown.year, shown.unit) == (2025, "kg")
    (item,) = shown.items
    assert item.label == D.HS_NAMES["841810"]
    assert [(one.code, one.side) for one in item.countries] == [
        ("CN", "A"),
        ("KR", "B"),
        ("PL", None),
    ]
    korea = item.countries[1]
    assert (korea.per_kg.value, korea.per_kg.before) == (7.05, 7.9)
    assert (korea.value_usd_m, korea.growth) == (1400.0, -28.5)
    assert korea.per_unit.missing == "믿을 수 있는 신고 대수 없음"


def test_두_편의_본사가_같은_나라면_색을_주지_않는다() -> None:
    world = World()
    for country in (world.korea, world.china, world.poland):
        _trade(world, country, usd_per_kg=3.0, value_usd_m=1.0)
    twin = world.shelf.put(D.COMPANY, "twin", "이웃전자", hq_country=world.korea.id)
    (item,) = world.layers(("A", twin), ("B", world.local)).exports().items
    assert {one.side for one in item.countries} == {None}


def test_관세는_가장_최근_기준일의_특혜_적용_값이다() -> None:
    world = World()

    def rate(origin: str, value: float, **values: Any) -> None:
        told = {
            "as_of": "2026-12-22",
            "preference": "특혜 적용",
            "metal_case": "15% 이상",
            "hs_code": "841810",
            "product_category": world.fridge.id,
            **values,
        }
        world.shelf.put(
            D.TARIFF,
            f"{origin}-{len(world.shelf.held)}",
            origin=origin,
            total_rate_pct=value,
            **told,
        )

    rate("CN", 50.0)
    rate("CN", 40.0, hs_code="841821")
    rate("CN", 99.0, preference=D.NO_PREFERENCE)
    rate("CN", 5.0, metal_case=D.LOW_METAL)
    rate("CN", 145.0, as_of="2025-06-01")
    rate("KR", 25.0)
    rate("KR", 18.0, product_category=world.washer.id, hs_code="845020")
    shown = world.layers(("A", world.rival), ("B", world.local)).tariffs()
    assert (shown.as_of, shown.products) == ("2026-12-22", ["냉장고", "세탁기"])
    assert [(one.label, one.side) for one in shown.origins] == [
        ("중국", "A"),
        ("대한민국", "B"),
    ]
    china, korea = shown.origins
    assert [one.value for one in china.rates] == [45.0, None]
    assert china.rates[1].missing == "이 원산지의 관세율 기록 없음"
    assert [one.value for one in korea.rates] == [25.0, 18.0]


# --- 공장 -----------------------------------------------------------------------


def _plant(world: World, site: str, year: int, company: Row | None, **values: Any) -> Row:
    side = {"company": company.id} if company else {}
    return world.shelf.put(
        D.PLANT,
        f"{site}-{year}",
        site_name=site,
        company_name=company.label if company else "제삼자",
        country=world.poland.id,
        product_category=world.fridge.id,
        fiscal_year=year,
        **side,
        **values,
    )


def test_공장은_비중이_있는_가장_최근_해를_본다() -> None:
    world = World()
    shares = {"service_share": 12.0, "labor_share": 9.0, "depreciation_share": 6.0}
    _plant(world, "브로츠와프", 2023, world.local, nonmaterial_share=24.5)
    _plant(world, "브로츠와프", 2024, world.local, nonmaterial_share=30.0, **shares)
    _plant(world, "브로츠와프", 2025, world.local, revenue=100.0, operating_profit=4.0)
    _plant(world, "므와바", 2025, world.local, revenue=100.0, operating_profit=3.0)
    _plant(world, "우치", 2025, None, nonmaterial_share=19.7)
    known, empty, third = world.layers(("A", world.rival), ("B", world.local)).plants()
    assert (known.label, known.year, known.side) == ("브로츠와프", 2024, "B")
    assert (known.nonmaterial.value, known.nonmaterial.before) == (30.0, 24.5)
    assert known.other == 3.0
    assert [(one.year, one.nonmaterial) for one in known.history] == [
        (2023, 24.5),
        (2024, 30.0),
    ]
    assert (empty.label, empty.nonmaterial.value, empty.margin) == ("므와바", None, 3.0)
    assert empty.nonmaterial.missing == "미공시 — 비용의 성격별 구분"
    assert (third.label, third.side, third.other) == ("우치", None, None)


# --- 요약 · 정의 -----------------------------------------------------------------


def test_요약은_폭과_까닭만_말한다() -> None:
    world = World()
    da = world.segment("da", "DA 사업부 (생활가전)", world.fridge)
    bundle = world.segment("vdda", "VD / 가전 (의료기기 포함)", world.fridge, world.tv)
    world.shelf.facts(bundle, 2025, revenue=100.0, operating_profit=-1.0)
    world.shelf.facts(world.rival, 2025, revenue=100.0, operating_profit=8.0)
    _efficiency(world, world.local, calc_status="계산됨", labour_share_pct=65.0)
    _efficiency(world, world.rival, calc_status="계산됨", labour_share_pct=42.0)
    _trade(world, world.korea, usd_per_kg=7.0, value_usd_m=10.0)
    _trade(world, world.china, usd_per_kg=3.0, value_usd_m=90.0)
    _trade(world, world.poland, usd_per_kg=6.0, value_usd_m=20.0)
    layers = world.layers(("A", world.rival), ("B", da))
    shown = [layers.party(one) for one in world.parties]
    companies = [
        layers.company(one.company, one.side, direct=not one.is_segment)
        for one in world.parties
    ]
    _plant(world, "브로츠와프", 2024, world.local, nonmaterial_share=30.0)
    _plant(world, "므와바", 2025, world.local, nonmaterial_share=5.0)
    margin, labour, price, plant = highlights(
        shown, companies, layers.exports(), layers.plants(), 2025
    )
    assert (margin.a.low, margin.b.low) == (8.0, -1.0)
    assert margin.b.names == ["국내전자 DA 사업부 (묶음 공시: VD / 가전)"]
    assert (labour.a.low, labour.b.low) == (42.0, None)
    assert labour.b.missing == "사업부 단위 미공시 (연결 전체는 65.0%)"
    assert (price.unit, price.a.low, price.b.low) == ("달러/kg", 3.0, 7.0)
    assert price.detail == f"본사 소재국의 {D.HS_NAMES['841810']} 수출, 2025년"
    assert (plant.a.total, plant.a.missing) == (0, "비중이 공개된 공장 없음")
    # 공장마다 가장 최근 해가 다르다 — 기준 연도가 아닌 것만 해를 밝힌다.
    assert set(plant.b.names) == {"므와바", "브로츠와프 (2024년)"}


def test_근거는_한_번만_싣고_문서를_따라간다() -> None:
    world = World()
    paper = world.shelf.put(
        D.DISCLOSURE, "report", "사업보고서 2025", source_url="https://example.com/report"
    )
    own = world.segment("hs", "HS사업본부", world.fridge)
    world.shelf.facts(
        own,
        2025,
        revenue=100.0,
        operating_profit=5.0,
        source=paper.id,
        source_page="p.31",
        value_basis="공시 원문",
        note="가" * 400,
    )
    layers = world.layers(("B", own))
    figure = layers.party(world.parties[0]).margins[0].figure
    records = layers.records.out(world.shelf)
    assert set(figure.evidence) == set(records)
    (record,) = records.values()
    assert (record.source, record.url) == ("사업보고서 2025", "https://example.com/report")
    assert (record.where, record.basis) == ("p.31", "공시 원문")
    assert record.note is not None and len(record.note) == 301 and record.note[-1] == "…"


def test_이름은_괄호_앞까지다() -> None:
    assert plain("VD 사업부 (영상디스플레이)") == "VD 사업부"
    assert plain("(주)국내전자") == "(주)국내전자"
    # 뗀 것은 따로 준다 — 「홍하이정밀」 만으로는 폭스콘인 줄 모른다.
    assert aside("홍하이정밀(폭스콘)") == "폭스콘"
    assert aside("(주)국내전자") is None
    assert aside("샤오미") is None


#: 코드에 글자로 있지만 온톨로지의 칸이 아닌 것 — 응답의 선택 값과 요약의 열쇠.
NOT_KEYS = {"a", "b", "own", "bundle", "part", "kg", "unit", "margin", "labour", "price"} | {
    "plant",
    "benchmark_side",
    "mfgcompare",
}


def test_읽는_타입과_칸이_정의에_있다() -> None:
    """**정의에서 이름이 바뀌면 화면은 조용히 빈다** — 코드가 읽는 이름을 정의와 견준다."""
    definition = json.loads(ONTOLOGY.read_text(encoding="utf-8"))
    types = {one["slug"]: one for one in definition["types"]}
    assert set(D.TYPES) <= set(types)

    def keys(owner: dict[str, Any]) -> set[str]:
        return {str(one["key"]) for one in owner.get("properties") or []}

    relations = {one["slug"]: one for one in definition["relation_types"]}
    known = keys(relations[D.SIDE_RELATION]).union(*(keys(types[slug]) for slug in D.TYPES))
    for one in definition["interfaces"]:
        known |= keys(one)
    source = "".join(
        (HERE / name).read_text(encoding="utf-8") for name in ("layers.py", "services.py")
    )
    read = set(re.findall(r'"([a-z][a-z0-9_]*)"', source)) | set(D.FIELD_LABELS)
    assert read - NOT_KEYS <= known, sorted(read - NOT_KEYS - known)
    assert D.PARENT_RELATION in relations


def test_견주는_선택_값이_정의에_있다() -> None:
    definition = json.loads(ONTOLOGY.read_text(encoding="utf-8"))
    options: dict[str, set[str]] = {}
    for owner in [*definition["types"], *definition["interfaces"]]:
        for one in owner.get("properties") or []:
            options.setdefault(one["key"], set()).update(one.get("enum_options") or [])
    assert {D.ANNUAL, D.QUARTERLY} <= options["period_kind"]
    assert D.CONSOLIDATED in options["statement_basis"]
    assert D.REPORTED in options["segment_level"]
    assert D.EXPORT in options["measure"]
    assert D.NO_PREFERENCE in options["preference"]
    assert D.LOW_METAL in options["metal_case"]
