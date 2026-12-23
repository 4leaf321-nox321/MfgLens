"""세 층과 공장 원가 구성 — 읽은 객체에서 화면의 값으로.

**셈은 몇 안 된다**: 이익률(영업이익 ÷ 매출) · 매출 대비 몫 · 재고일수 · 가동률(인쇄된 값이
없을 때만 생산실적 ÷ 생산능력) · 관세율 평균. 나머지는 기록의 값을 그대로 옮긴다. 플랫폼 지표
(`scripts/define_metrics.py`)와 같은 식이라 두 화면의 숫자가 같다.

**없는 값을 채우지 않는다.** 대상의 이익이 공시되지 않으면 그 제품을 담은 묶음 공시를
**이름과 함께** 옆에 두고, 그것도 없으면 까닭을 적는다.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Literal

from app.extensions.mfgcompare import definitions as D
from app.extensions.mfgcompare.reading import Reader, Row, Scope, aside, plain
from app.extensions.mfgcompare.schemas import (
    MfgCompanyOut,
    MfgCostMixOut,
    MfgCostPartOut,
    MfgEfficiencyOut,
    MfgExportCountryOut,
    MfgExportOut,
    MfgExportsOut,
    MfgFigureOut,
    MfgHighlightOut,
    MfgMarginOut,
    MfgOutputOut,
    MfgPartyOut,
    MfgPlantOut,
    MfgPlantYearOut,
    MfgProfileOut,
    MfgQuarterOut,
    MfgRecordOut,
    MfgSpanOut,
    MfgTariffOriginOut,
    MfgTariffsOut,
    Side,
)

#: 두 부문의 매출이 이 비율 안이면 같은 부문을 두 기준으로 실은 것으로 본다.
SAME_REVENUE = 0.01
#: 단가를 아는 나라가 이보다 적은 품목은 싣지 않는다 — 견줄 것이 없다.
MIN_COUNTRIES = 3
#: 근거에 싣는 비고의 길이 — 전문은 그 기록의 화면에 있다.
NOTE_LENGTH = 300


def share(part: float | None, whole: float | None, per: float = 100) -> float | None:
    if part is None or not whole:
        return None
    return round(part / whole * per, 4)


def margin(row: Row | None) -> float | None:
    if row is None:
        return None
    return share(row.number("operating_profit"), row.number("revenue"))


def quarter_of(end: date) -> str:
    """끝난 달로 정하는 달력 분기 — 애플의 12월 28일도 삼성의 12월 31일도 4분기다."""
    return f"{end.year}Q{(end.month - 1) // 3 + 1}"


Cells = dict[tuple[str, str], list[Row]]


def tariff_cells(rows: Iterable[Row]) -> tuple[str | None, list[str], Cells]:
    """가장 최근 기준일의 합계 관세율 — (기준일, 제품의 차례, (원산지, 제품)마다의 기록)."""
    known = [
        one
        for one in rows
        if one.number("total_rate_pct") is not None
        and one.text("preference") != D.NO_PREFERENCE
        and one.text("metal_case") != D.LOW_METAL
    ]
    latest = max((day for one in known if (day := one.text("as_of"))), default=None)
    cells: Cells = defaultdict(list)
    order: dict[str, str] = {}
    for one in known:
        origin, product = one.text("origin"), one.ref("product_category")
        if one.text("as_of") == latest and origin and product:
            cells[(origin, product)].append(one)
            order.setdefault(product, one.text("hs_code") or "")
    return latest, sorted(order, key=lambda one: order[one]), cells


def tariff_rate(rows: Iterable[Row]) -> float | None:
    """한 원산지 · 한 제품의 관세율 — HS 코드마다의 합계를 단순 평균한다."""
    rates = [value for one in rows if (value := one.number("total_rate_pct")) is not None]
    return round(sum(rates) / len(rates), 4) if rates else None


@dataclass(frozen=True)
class Party:
    """비교 대상 하나 — 기업 자신이거나 그 기업의 사업부문."""

    row: Row
    company: Row
    side: Side
    role: str | None

    @property
    def is_segment(self) -> bool:
        return self.row.slug == D.SEGMENT

    @property
    def short(self) -> str:
        name = plain(self.row.label)
        return f"{plain(self.company.label)} {name}" if self.is_segment else name


class Records:
    """값의 근거가 된 기록 — 여러 값이 같은 기록을 쓰므로 한 번만 싣는다."""

    def __init__(self) -> None:
        self._rows: dict[str, Row] = {}

    def use(self, *rows: Row | None) -> list[str]:
        used = [one for one in rows if one is not None]
        self._rows.update({one.id: one for one in used})
        return [one.id for one in used]

    def out(self, reader: Reader) -> dict[str, MfgRecordOut]:
        wanted = [found for one in self._rows.values() if (found := one.ref("source"))]
        papers = reader.by_id(D.DISCLOSURE, wanted)
        return {
            one.id: _record(one, papers.get(one.ref("source") or ""))
            for one in self._rows.values()
        }


def _record(row: Row, paper: Row | None) -> MfgRecordOut:
    return MfgRecordOut(
        type_slug=row.slug,
        label=row.label,
        source=paper.label if paper is not None else row.text("source_name"),
        url=(paper or row).text("source_url"),
        where=row.text("source_page") or row.text("source_locator"),
        basis=row.text("value_basis"),
        note=_short(row.text("note") or row.text("basis") or row.description),
    )


def _short(note: str) -> str | None:
    return f"{note[:NOTE_LENGTH].rstrip()}…" if len(note) > NOTE_LENGTH else note or None


class Facts:
    """대상들의 공시 실적 — 기업이든 부문이든 그 id 와 기간으로 찾는다."""

    def __init__(self, reader: Reader, companies: Iterable[str]) -> None:
        owners = set(companies)
        self.segments = reader.rows(D.SEGMENT, company=owners)
        self.kept: Counter[str] = Counter()
        self._annual: dict[tuple[str, int], Row] = {}
        self._quarters: dict[str, dict[str, Row]] = defaultdict(dict)
        for row in reader.rows(D.COMPANY_FACTS, company=owners):
            if row.text("statement_basis") in (None, D.CONSOLIDATED):
                self._keep(row.ref("company"), row)
        for row in reader.rows(D.SEGMENT_FACTS, segment=[one.id for one in self.segments]):
            self._keep(row.ref("segment"), row)

    def _keep(self, owner: str | None, row: Row) -> None:
        year = row.whole("fiscal_year")
        if owner is None or year is None:
            return
        self.kept[owner] += 1
        kind, end = row.text("period_kind"), row.day("period_end")
        if kind == D.ANNUAL:
            self._annual.setdefault((owner, year), row)
        elif kind == D.QUARTERLY and end is not None:
            self._quarters[owner].setdefault(quarter_of(end), row)

    def annual(self, owner: str, year: int) -> Row | None:
        return self._annual.get((owner, year))

    def quarters(self, owner: str) -> Mapping[str, Row]:
        return self._quarters.get(owner, {})

    def years(self, owners: Iterable[str]) -> list[int]:
        wanted = set(owners)
        return sorted({year for owner, year in self._annual if owner in wanted})


class Layers:
    """한 과제 · 한 해의 셈."""

    def __init__(
        self,
        reader: Reader,
        *,
        scope: Scope,
        products: Mapping[str, Row],
        facts: Facts,
        parties: Sequence[Party],
        year: int,
    ) -> None:
        self._reader = reader
        self._scope = scope
        self._products = products
        self._facts = facts
        self._parties = parties
        self._year = year
        self.records = Records()
        self.notices: list[str] = []
        self._segments = {one.id: one for one in facts.segments}
        owners = {one.company.id for one in parties}
        self._outputs = [
            one
            for one in reader.rows(D.OUTPUT, company=owners)
            # 공장 하나의 줄은 뺀다 — 회사 전체의 제품별 줄과 두 번 세게 된다.
            if one.text("period_kind") == D.ANNUAL and one.ref("entity") is None
        ]
        self._efficiency: dict[tuple[str, str | None, int], Row] = {}
        for one in reader.rows(D.EFFICIENCY, company=owners):
            company, when = one.ref("company"), one.whole("fiscal_year")
            if company is not None and when is not None:
                self._efficiency[(company, one.ref("segment"), when)] = one
        self._costs = [
            one
            for one in reader.rows(D.COST_MIX, company=owners)
            if one.text("period_kind") == D.ANNUAL and one.whole("fiscal_year") == year
        ]
        self._rates = {
            (one.text("currency"), one.whole("rate_year")): one.number("avg_per_usd")
            for one in reader.rows(D.FX)
        }
        self._countries = {one.id: one for one in reader.rows(D.COUNTRY)}
        self._homes = self._home_sides()

    # --- 공통 ---------------------------------------------------------------

    def _home_sides(self) -> dict[str, Side]:
        """본사 소재국 → 편. 두 편이 같은 나라면 색으로 가를 수 없어 뺀다."""
        sides: dict[str, set[Side]] = defaultdict(set)
        for one in self._parties:
            home = one.company.ref("hq_country")
            if home is not None:
                sides[home].add(one.side)
        return {home: next(iter(found)) for home, found in sides.items() if len(found) == 1}

    def _name(self, product: str | None) -> str | None:
        found = self._products.get(product or "")
        return found.label if found is not None else None

    def _won(self, row: Row | None) -> float | None:
        """매출을 조원으로 — 보고 통화 백만을 그 해 평균 환율로 바꾼다."""
        if row is None:
            return None
        amount, currency = row.number("revenue"), row.text("currency")
        when = row.whole("fiscal_year")
        rate = 1.0 if currency == "USD" else self._rates.get((currency, when))
        won = self._rates.get(("KRW", when))
        if amount is None or not rate or won is None:
            return None
        return round(amount / rate * won / 1_000_000, 4)

    def _why(self, row: Row | None, keys: Iterable[str]) -> str:
        if row is None:
            return f"기록 없음 — {self._year}년 실적"
        empty = [key for key in keys if row.number(key) is None]
        if any(key in row.hidden for key in empty):
            return D.HIDDEN
        if not empty:
            return "계산할 수 없습니다 — 분모가 0"
        return f"{D.UNDISCLOSED} — {', '.join(D.FIELD_LABELS[key] for key in empty)}"

    def _ratio(self, owner: str, top: str, bottom: str, per: float = 100) -> MfgFigureOut:
        """연간 실적의 한 칸 ÷ 다른 칸 — 올해와 전년."""
        now = self._facts.annual(owner, self._year)
        past = self._facts.annual(owner, self._year - 1)

        def of(row: Row | None) -> float | None:
            return None if row is None else share(row.number(top), row.number(bottom), per)

        value = of(now)
        return MfgFigureOut(
            value=value,
            before=of(past),
            missing=None if value is not None else self._why(now, (top, bottom)),
            evidence=self.records.use(now, past),
        )

    # --- 1층 결과 -----------------------------------------------------------

    def party(self, one: Party) -> MfgPartyOut:
        margins = self._margins(one)
        quarters, owner = self._quarters(one, margins)
        outputs, missing = self._made(one)
        return MfgPartyOut(
            id=one.row.id,
            type_slug=one.row.slug,
            short=one.short,
            alias=aside(one.row.label),
            side=one.side,
            role=one.role,
            company_id=one.company.id,
            margins=[shown for shown, _ in margins],
            quarters=quarters,
            quarters_of=owner,
            outputs=outputs,
            outputs_missing=missing,
            efficiency=self._efficient(one.company.id, one.row.id) if one.is_segment else None,
        )

    def _margin(
        self, scope: Literal["own", "bundle", "part"], label: str, owner: str
    ) -> tuple[MfgMarginOut, str]:
        figure = self._ratio(owner, "operating_profit", "revenue")
        won = self._won(self._facts.annual(owner, self._year))
        return MfgMarginOut(scope=scope, label=label, figure=figure, revenue_won=won), owner

    def _margins(self, one: Party) -> list[tuple[MfgMarginOut, str]]:
        """그 대상의 이익률들과 각각의 임자 — 첫 줄이 대표 값이다."""
        if not one.is_segment:
            parts = [
                self._margin("part", _part_name(found), found.id)
                for found in self._parts(one.company.id)
            ]
            return [self._margin("own", "연결 전체", one.row.id), *parts]
        own = self._margin("own", plain(one.row.label), one.row.id)
        if own[0].figure.value is not None:
            return [own]
        bundle = self._bundle(one)
        return (
            [own] if bundle is None else [self._margin("bundle", bundle.label, bundle.id), own]
        )

    def _siblings(self, company: str) -> list[Row]:
        """이익률을 셈할 수 있는 그 기업의 부문."""
        return [
            one
            for one in self._facts.segments
            if one.ref("company") == company
            and margin(self._facts.annual(one.id, self._year)) is not None
        ]

    def _bundle(self, one: Party) -> Row | None:
        """이익이 공시된 부문 중 그 대상의 제품군을 모두 담은 **가장 작은** 부문."""
        wanted = set(one.row.refs("products"))
        found = [
            other
            for other in self._siblings(one.company.id)
            if wanted and other.id != one.row.id and wanted <= set(other.refs("products"))
        ]
        return min(found, key=lambda row: (len(row.refs("products")), row.key), default=None)

    def _parts(self, company: str) -> list[Row]:
        """제품이 모두 비교 범위에 드는 보고부문 — 같은 부문의 다른 기준은 하나만 남긴다."""
        found: list[Row] = []
        offered = [
            one
            for one in self._siblings(company)
            if one.text("segment_level") == D.REPORTED
            and self._scope.holds(one.refs("products"))
        ]
        for one in sorted(offered, key=lambda row: (-self._facts.kept[row.id], row.key)):
            if not any(self._same(one, kept) for kept in found):
                found.append(one)
        return sorted(found, key=lambda row: -self._revenue(row))

    def _revenue(self, segment: Row) -> float:
        row = self._facts.annual(segment.id, self._year)
        return (row.number("revenue") if row is not None else None) or 0.0

    def _same(self, one: Row, other: Row) -> bool:
        """두 보고서(A주 · H주)가 같은 부문을 따로 실은 것인가."""
        mine, theirs = self._revenue(one), self._revenue(other)
        return set(one.refs("products")) == set(other.refs("products")) and abs(
            mine - theirs
        ) <= SAME_REVENUE * max(mine, theirs)

    def _quarters(
        self, one: Party, margins: Sequence[tuple[MfgMarginOut, str]]
    ) -> tuple[list[MfgQuarterOut], str | None]:
        """대표 값과 같은 단위의 분기 이익률 — 전년 1분기부터 여덟."""
        names = [f"{when}Q{n}" for when in (self._year - 1, self._year) for n in range(1, 5)]
        for shown, owner in margins:
            if shown.scope == "part":
                continue
            rows = self._facts.quarters(owner)
            if all(margin(rows.get(name)) is None for name in names):
                continue
            found = [
                MfgQuarterOut(
                    quarter=name,
                    value=(value := margin(rows.get(name))),
                    evidence=[] if value is None else self.records.use(rows.get(name)),
                )
                for name in names
            ]
            return found, shown.label
        return [], None

    def _made(self, one: Party) -> tuple[list[MfgOutputOut], str | None]:
        """제품별 생산 — 그 해 기록이 하나도 없을 때만 전년 것을 해와 함께 보인다."""
        found: dict[tuple[str | None, ...], dict[int, Row]] = defaultdict(dict)
        capacity_only = 0
        for row in self._outputs:
            when = row.whole("fiscal_year")
            mine = row.ref("segment") == one.row.id if one.is_segment else True
            if row.ref("company") != one.company.id or not mine or not self._covers(row):
                continue
            if when is None or not self._year - 2 < when <= self._year:
                continue
            if all(row.number(key) is None for key in ("output", "sales_volume")) and (
                row.number("utilization_pct") is None
            ):
                # 생산능력만 있는 줄은 한 공장의 값일 수 있다 — 회사 값으로 읽히면 틀린다.
                capacity_only += row.number("capacity") is not None and when == self._year
                continue
            key = (row.ref("segment"), row.ref("product_category"), row.text("volume_unit"))
            found[key].setdefault(when, row)
        if capacity_only:
            self.notices.append(
                f"{one.short}: 생산능력만 있는 기록 {capacity_only}건은 표시하지 않았습니다 — "
                "공장 한 곳의 값일 수 있습니다."
            )
        # 그 해 기록이 있으면 전년에만 있는 줄은 뺀다 — 없앤 옛 분류가 새 분류와 나란히 서면
        # 같은 제품을 두 번 세어 읽는다.
        fresh = [rows for rows in found.values() if self._year in rows]
        shown = [self._output(rows) for rows in fresh or found.values()]
        shown.sort(key=lambda row: -(row.output or row.sales or 0))
        return shown, None if shown else f"{D.UNDISCLOSED} — 생산 · 판매 수량"

    def _covers(self, row: Row) -> bool:
        """비교하는 제품의 수량인가 — 더 넓은 제품군으로 적혔으면 부문이 만드는 것을 본다."""
        product = row.ref("product_category")
        if product in self._scope.inside:
            return True
        segment = self._segments.get(row.ref("segment") or "")
        made = segment.refs("products") if segment is not None else ()
        return (product is None or product in self._scope.above) and self._scope.touches(made)

    def _output(self, rows: Mapping[int, Row]) -> MfgOutputOut:
        when = max(rows)
        row, past = rows[when], rows.get(when - 1)
        value = _utilization(row)
        product = row.ref("product_category")
        segment = self._segments.get(row.ref("segment") or "")
        wide = product not in self._scope.inside and segment is not None
        label = plain(segment.label) if wide and segment else self._name(product)
        return MfgOutputOut(
            label=label or row.label,
            item=row.text("disclosed_item"),
            year=when,
            unit=row.text("volume_unit"),
            utilization=MfgFigureOut(
                value=value,
                before=_utilization(past),
                missing=None if value is not None else self._why(row, ("capacity", "output")),
                evidence=self.records.use(row, past),
            ),
            capacity=row.number("capacity"),
            output=row.number("output"),
            sales=row.number("sales_volume"),
        )

    # --- 2층 효율 -----------------------------------------------------------

    def company(self, one: Row, side: Side, *, direct: bool) -> MfgCompanyOut:
        profile = MfgProfileOut(
            cogs=self._ratio(one.id, "cogs", "revenue"),
            sga=self._ratio(one.id, "sga", "revenue"),
            rnd=self._ratio(one.id, "rnd_expense", "revenue"),
            profit=self._ratio(one.id, "operating_profit", "revenue"),
            inventory_days=self._ratio(one.id, "inventory", "cogs", 365),
            capex_ratio=self._ratio(one.id, "capex", "depreciation_amortization"),
        )
        return MfgCompanyOut(
            id=one.id,
            short=plain(one.label),
            side=side,
            direct=direct,
            efficiency=self._efficient(one.id, None),
            profile=profile,
            cost_mix=self._cost_mix(one.id),
        )

    def _efficient(self, company: str, segment: str | None) -> MfgEfficiencyOut:
        now = self._efficiency.get((company, segment, self._year))
        past = self._efficiency.get((company, segment, self._year - 1))
        lacking = now.text("missing") if now is not None else None

        def figure(key: str) -> MfgFigureOut:
            value = now.number(key) if now is not None else None
            why = None
            if now is None:
                why = f"기록 없음 — {self._year}년 부가가치 효율"
            elif value is None:
                hidden = key in now.hidden
                why = D.HIDDEN if hidden else f"{D.UNDISCLOSED} — {lacking or '항목 미상'}"
            return MfgFigureOut(
                value=value,
                before=past.number(key) if past is not None else None,
                missing=why,
                evidence=self.records.use(now, past),
            )

        return MfgEfficiencyOut(
            status=now.text("calc_status") if now is not None else None,
            missing=lacking,
            labour_share=figure("labour_share_pct"),
            per_ppe=figure("va_per_ppe"),
            per_head=figure("va_per_head_usd_k"),
            value_ratio=figure("va_ratio_pct"),
        )

    def _cost_mix(self, company: str) -> list[MfgCostMixOut]:
        """원가 구성 — 분모(매출원가 · 전체 비용)와 제품군마다 하나."""
        groups: dict[tuple[str, str | None], list[Row]] = defaultdict(list)
        for row in self._costs:
            product, segment = row.ref("product_category"), row.ref("segment")
            wide = product is None and segment is None
            if row.ref("company") == company and (wide or self._covers(row)):
                name = self._name(product)
                if name is None and segment in self._segments:
                    name = plain(self._segments[segment].label)
                groups[(row.text("cost_basis") or "", name)].append(row)
        shown = []
        for (basis, label), rows in sorted(groups.items(), key=lambda one: str(one[0])):
            parts: dict[str, list[tuple[float, Row]]] = defaultdict(list)
            for row in rows:
                value, item = row.number("share_pct"), row.text("cost_item")
                if value is not None and item is not None:
                    parts[item].append((value, row))
            shares = [
                MfgCostPartOut(
                    item=item,
                    share=round(sum(value for value, _ in known), 4),
                    evidence=self.records.use(*(row for _, row in known)),
                )
                for item, known in parts.items()
            ]
            shown.append(
                MfgCostMixOut(
                    basis=basis,
                    label=label,
                    parts=sorted(shares, key=lambda one: -one.share),
                    missing=None if shares else f"{D.UNDISCLOSED} — 비중(금액만 공시)",
                    evidence=[] if shares else self.records.use(*rows),
                )
            )
        return shown

    # --- 3층 가격 -----------------------------------------------------------

    def exports(self) -> MfgExportsOut:
        rows = self._reader.rows(
            D.TRADE, product_category=self._scope.inside, measure=[D.EXPORT]
        )
        years = {
            when
            for row in rows
            if (when := row.whole("stat_year")) is not None and when <= self._year
        }
        if not years:
            return MfgExportsOut(year=None, unit="kg", items=[])
        used = max(years)
        groups: dict[str, dict[str, list[Row]]] = defaultdict(lambda: defaultdict(list))
        for row in rows:
            hs_code, country = row.text("hs_code"), row.ref("country")
            if hs_code and country in self._countries:
                groups[hs_code][country].append(row)
        items = [
            shown
            for hs_code, countries in sorted(groups.items())
            if _priced(shown := self._export(hs_code, countries, used)) >= MIN_COUNTRIES
        ]
        return MfgExportsOut(year=used, unit=_first_unit(items), items=items)

    def _export(
        self, hs_code: str, countries: Mapping[str, Sequence[Row]], year: int
    ) -> MfgExportOut:
        shown: list[MfgExportCountryOut] = []
        described: Row | None = None
        for country, rows in countries.items():
            now = [one for one in rows if one.whole("stat_year") == year]
            past = [one for one in rows if one.whole("stat_year") == year - 1]
            side = self._homes.get(country)
            described = described or next(iter(now), None)
            per_kg = self._price(now, past, "usd_per_kg", "믿을 수 있는 신고 중량 없음")
            per_unit = self._price(now, past, "usd_per_unit", "믿을 수 있는 신고 대수 없음")
            if not now or (side is None and per_kg.value is None and per_unit.value is None):
                continue
            value, growth = _first(now, "value_usd_m"), _first(now, "value_yoy_pct")
            shown.append(
                MfgExportCountryOut(
                    code=self._countries[country].key,
                    label=self._countries[country].label,
                    side=side,
                    per_kg=per_kg,
                    per_unit=per_unit,
                    value_usd_m=value.number("value_usd_m") if value else None,
                    growth=growth.number("value_yoy_pct") if growth else None,
                )
            )
        shown.sort(key=lambda one: -(one.value_usd_m or 0))
        fallback = described.text("series_name") if described is not None else None
        return MfgExportOut(
            hs_code=hs_code,
            label=D.HS_NAMES.get(hs_code) or fallback or hs_code,
            product=self._name(described.ref("product_category")) if described else None,
            countries=shown,
        )

    def _price(
        self, now: Sequence[Row], past: Sequence[Row], key: str, why: str
    ) -> MfgFigureOut:
        """그 나라의 단가 — 신고처가 둘이면(UN · 관세청) 값이 있는 쪽을 쓴다."""
        found, before = _first(now, key), _first(past, key)
        return MfgFigureOut(
            value=found.number(key) if found else None,
            before=before.number(key) if before else None,
            missing=None if found else why,
            evidence=self.records.use(found, before),
        )

    def tariffs(self) -> MfgTariffsOut:
        """미국의 원산지별 합계 관세율 — 기준 연도와 무관하게 가장 최근 기준일의 것."""
        latest, products, cells = tariff_cells(
            self._reader.rows(D.TARIFF, product_category=self._scope.inside)
        )
        by_code = {one.key: one for one in self._countries.values()}
        origins = []
        for origin in {code for code, _ in cells}:
            country = by_code.get(origin)
            origins.append(
                MfgTariffOriginOut(
                    code=origin,
                    label=country.label if country else origin,
                    side=self._homes.get(country.id) if country else None,
                    rates=[self._rate(cells.get((origin, one), [])) for one in products],
                )
            )
        origins.sort(key=lambda one: ({"A": 0, "B": 1}.get(one.side or "", 2), one.label))
        return MfgTariffsOut(
            as_of=latest,
            rule=D.TARIFF_RULE,
            products=[self._name(one) or one for one in products],
            origins=origins,
        )

    def _rate(self, rows: Sequence[Row]) -> MfgFigureOut:
        rate = tariff_rate(rows)
        return MfgFigureOut(
            value=rate,
            missing=None if rate is not None else "이 원산지의 관세율 기록 없음",
            evidence=self.records.use(*rows),
        )

    # --- 공장 원가 구성 ------------------------------------------------------

    def plants(self) -> list[MfgPlantOut]:
        sides = {one.company.id: one.side for one in self._parties}
        sites: dict[tuple[str, str], dict[int, Row]] = defaultdict(dict)
        for row in self._reader.rows(D.PLANT, product_category=self._scope.inside):
            when = row.whole("fiscal_year")
            owner = row.ref("company") or row.text("company_name") or ""
            if when is not None and when <= self._year:
                sites[(owner, row.text("site_name") or row.label)][when] = row
        shown = [
            self._plant(rows, sides.get(owner), site) for (owner, site), rows in sites.items()
        ]
        rank = {"A": 0, "B": 1}
        shown.sort(
            key=lambda one: (
                rank.get(one.side or "", 2),
                one.nonmaterial.value is None,
                one.label,
            )
        )
        return shown

    def _plant(self, rows: Mapping[int, Row], side: Side | None, site: str) -> MfgPlantOut:
        """공장 하나 — 비중이 있는 가장 최근 해, 없으면 가장 최근 해."""
        known = {
            when: value
            for when, row in rows.items()
            if (value := row.number("nonmaterial_share")) is not None
        }
        when = max(known or rows)
        row = rows[when]
        service, labor = row.number("service_share"), row.number("labor_share")
        worn = row.number("depreciation_share")
        rest = None
        if when in known and None not in (service, labor, worn):
            spent = (service or 0) + (labor or 0) + (worn or 0)
            rest = round(max(known[when] - spent, 0), 4)
        country = self._countries.get(row.ref("country") or "")
        return MfgPlantOut(
            label=site,
            company=row.text("company_name") or row.label,
            side=side,
            country=country.label if country is not None else None,
            product=self._name(row.ref("product_category")),
            year=when,
            nonmaterial=MfgFigureOut(
                value=known.get(when),
                before=known.get(when - 1),
                missing=None if when in known else f"{D.UNDISCLOSED} — 비용의 성격별 구분",
                evidence=self.records.use(row, rows.get(when - 1)),
            ),
            material=row.number("material_share"),
            service=service if when in known else None,
            labor=labor if when in known else None,
            depreciation=worn if when in known else None,
            other=rest,
            margin=margin(row),
            currency=row.text("currency"),
            unit_cost=row.number("cogs_per_unit"),
            unit_nonmaterial=row.number("conversion_per_unit"),
            units_per_head=row.number("units_per_head"),
            employees=row.number("employees"),
            history=[
                MfgPlantYearOut(year=one, nonmaterial=value)
                for one, value in sorted(known.items())
            ],
        )


# --- 맨 위의 요약 -------------------------------------------------------------


def highlights(
    parties: Sequence[MfgPartyOut],
    companies: Sequence[MfgCompanyOut],
    exports: MfgExportsOut,
    plants: Sequence[MfgPlantOut],
    year: int,
) -> list[MfgHighlightOut]:
    """층마다 한 줄 — 양편의 값이 어디쯤 있는지만 말하고 판정하지 않는다."""

    def both(make: Callable[[Side], MfgSpanOut]) -> dict[str, MfgSpanOut]:
        return {"a": make("A"), "b": make("B")}

    def margins(side: Side) -> MfgSpanOut:
        found = []
        for one in parties:
            if one.side == side:
                lead = one.margins[0]
                bundled = (
                    f" (묶음 공시: {plain(lead.label)})" if lead.scope == "bundle" else ""
                )
                name = f"{one.short}{bundled}"
                found.append((name, lead.figure.value))
        return _span(found, f"{D.UNDISCLOSED} — 영업이익")

    def labour(side: Side) -> MfgSpanOut:
        own = [
            (one.short, one.efficiency.labour_share.value)
            for one in parties
            if one.side == side and one.efficiency is not None
        ] + [
            (one.short, one.efficiency.labour_share.value)
            for one in companies
            if one.side == side and one.direct
        ]
        whole = _span(
            [
                (one.short, one.efficiency.labour_share.value)
                for one in companies
                if one.side == side and not one.direct
            ],
            "",
        )
        why = f"사업부 단위 {D.UNDISCLOSED}"
        if whole.known:
            why += f" (연결 전체는 {_said(whole)}%)"
        return _span(own, why)

    def nonmaterial(side: Side) -> MfgSpanOut:
        # 공장마다 가장 최근 해가 다르다 — 기준 연도가 아니면 해를 밝힌다.
        found = [
            (
                one.label if one.year == year else f"{one.label} ({one.year}년)",
                one.nonmaterial.value,
            )
            for one in plants
            if one.side == side
        ]
        return _span(found, "비중이 공개된 공장 없음")

    label, unit, price = _price_gap(exports)
    return [
        MfgHighlightOut(
            key="margin",
            label="영업이익률",
            unit="%",
            digits=1,
            detail="대상의 이익이 따로 공시되지 않으면 묶음 공시 값",
            **both(margins),
        ),
        MfgHighlightOut(
            key="labour",
            label="인건비 ÷ 부가가치",
            unit="%",
            digits=1,
            detail="보탠 가치 100에 든 인건비. 낮을수록 사람을 덜 쓴다",
            **both(labour),
        ),
        MfgHighlightOut(
            key="price",
            label="수출 단가",
            unit=unit,
            digits=1,
            detail=label,
            **both(price),
        ),
        MfgHighlightOut(
            key="plant",
            label="공장 재료 외 비용",
            unit="%",
            digits=1,
            detail="공장 영업비용 중 외부 용역 · 인건비 · 감가상각 · 기타의 몫",
            **both(nonmaterial),
        ),
    ]


def _price_gap(exports: MfgExportsOut) -> tuple[str, str, Callable[[Side], MfgSpanOut]]:
    """양편의 본사 소재국이 모두 값을 가진 품목 중 **양편이 모두 많이 수출하는** 것."""
    units: tuple[Literal["kg", "unit"], ...] = ("kg", "unit")
    order = sorted(units, key=lambda one: one != exports.unit)

    def priced(item: MfgExportOut, side: Side, unit: str) -> list[tuple[str, float | None]]:
        return [
            (one.label, _of(one, unit).value) for one in item.countries if one.side == side
        ]

    def weight(item: MfgExportOut) -> float:
        """수출액이 작은 쪽의 크기 — 한편만 많이 파는 품목은 견주는 뜻이 작다."""
        return min(
            sum(one.value_usd_m or 0 for one in item.countries if one.side == side)
            for side in ("A", "B")
        )

    ranked = [
        (
            all(_known(priced(item, side, unit)) for side in ("A", "B")),
            weight(item),
            item,
            unit,
        )
        for unit in order
        for item in exports.items
    ]
    if not ranked:
        return "수출 통계 없음", "", lambda _: _span([], "수출 통계 없음")
    _, _, item, unit = max(ranked, key=lambda one: (one[0], one[1]))
    shown = "달러/kg" if unit == "kg" else "달러/대"
    lacking = (
        "본사 소재국의 신고 중량 없음" if unit == "kg" else "본사 소재국의 신고 대수 없음"
    )
    label = f"본사 소재국의 {item.label} 수출, {exports.year}년"
    return label, shown, lambda side: _span(priced(item, side, unit), lacking)


def _of(country: MfgExportCountryOut, unit: str) -> MfgFigureOut:
    return country.per_kg if unit == "kg" else country.per_unit


def _priced(item: MfgExportOut) -> int:
    """단가를 하나라도 아는 나라의 수."""
    return sum(
        one.per_kg.value is not None or one.per_unit.value is not None
        for one in item.countries
    )


def _known(found: Iterable[tuple[str, float | None]]) -> bool:
    return any(value is not None for _, value in found)


def _first_unit(items: Sequence[MfgExportOut]) -> Literal["kg", "unit"]:
    def paired(unit: str) -> int:
        return sum(
            all(
                any(
                    one.side == side and _of(one, unit).value is not None
                    for one in item.countries
                )
                for side in ("A", "B")
            )
            for item in items
        )

    def filled(unit: str) -> int:
        return sum(
            _of(one, unit).value is not None for item in items for one in item.countries
        )

    kg, unit = (paired("kg"), filled("kg")), (paired("unit"), filled("unit"))
    return "kg" if kg >= unit else "unit"


def _span(found: Sequence[tuple[str, float | None]], missing: str) -> MfgSpanOut:
    known = [(name, value) for name, value in found if value is not None]
    values = [value for _, value in known]
    return MfgSpanOut(
        low=min(values, default=None),
        high=max(values, default=None),
        known=len(known),
        total=len(found),
        names=[name for name, _ in known],
        missing=None if known else missing,
    )


def _said(span: MfgSpanOut) -> str:
    low, high = f"{span.low or 0:.1f}", f"{span.high or 0:.1f}"
    return low if low == high else f"{low}~{high}"


def _part_name(row: Row) -> str:
    """부문 이름 앞의 「[보고부문]」 은 뗀다 — 이 줄은 모두 보고부문이다."""
    return plain(row.label).removeprefix(f"[{D.REPORTED}]").strip()


def _utilization(row: Row | None) -> float | None:
    if row is None:
        return None
    printed = row.number("utilization_pct")
    return (
        printed if printed is not None else share(row.number("output"), row.number("capacity"))
    )


def _first(rows: Iterable[Row], key: str) -> Row | None:
    return next((one for one in rows if one.number(key) is not None), None)
