"""법인 지도 — 회사마다 법인을 어느 나라에 어떤 역할로 두었는지.

`overview` 는 회사 전부의 개요와 지도의 배경(나라별 임금 · 전기요금 · 미국 관세)을,
`entities` 는 고른 회사의 법인을 한 줄씩 준다. 기준(법인 수 · 매출 · 자산 …)을 바꾸거나 역할로
거르는 셈은 화면이 한다 — 같은 줄을 다르게 더할 뿐이라 바꿀 때마다 서버에 물을 일이 없다.

**없는 값을 채우지 않는다.** 법인별 매출을 공시하는 회사는 몇 안 된다. 비운 채로 주고, 화면이
「몇 곳 가운데 몇 곳의 값인가」 를 함께 적는다.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from typing import Literal

from sqlalchemy.orm import Session

from app.extensions.mfgcompare import definitions as D
from app.extensions.mfgcompare.layers import tariff_cells, tariff_rate
from app.extensions.mfgcompare.network_schemas import (
    MfgCityOut,
    MfgEntitiesOut,
    MfgEntityChangeOut,
    MfgEntityOut,
    MfgMadeOut,
    MfgNetworkCompanyOut,
    MfgNetworkCountryOut,
    MfgNetworkOut,
    MfgNetworkPlaceOut,
    MfgNetworkProductOut,
    MfgPaperOut,
    MfgShadeOut,
    MfgShadeValueOut,
)
from app.extensions.mfgcompare.reading import Reader, Row, plain
from app.modules.accounts.models import User
from app.shared.errors import NotFound, code

TOP = 3
#: 금액의 이름 → 「법인 요약 재무」 의 칸.
AMOUNTS: dict[Literal["revenue", "assets", "net"], str] = {
    "revenue": "revenue",
    "assets": "total_assets",
    "net": "net_income",
}


class Rates:
    """보고 통화 백만 → 억원. 손익은 그 해 평균, 재무상태는 그 해 말 환율로 바꾼다."""

    def __init__(self, rows: Iterable[Row]) -> None:
        self._average: dict[tuple[str | None, int | None], float | None] = {}
        self._closing: dict[tuple[str | None, int | None], float | None] = {}
        for one in rows:
            at = (one.text("currency"), one.whole("rate_year"))
            self._average[at] = one.number("avg_per_usd")
            self._closing[at] = one.number("end_per_usd")

    def won(
        self,
        amount: float | None,
        currency: str | None,
        year: int | None,
        *,
        closing: bool = False,
    ) -> float | None:
        if amount is None:
            return None
        if currency == "KRW":
            return round(amount / 100, 2)
        table = self._closing if closing else self._average
        rate = 1.0 if currency == "USD" else table.get((currency, year))
        won = table.get(("KRW", year))
        return round(amount / rate * won / 100, 2) if rate and won else None


def reader_for(db: Session, user: User) -> Reader:
    """이 화면이 읽는 타입으로 연 읽기 — 비교 화면과 필요한 타입이 다르다."""
    return Reader(db, user, D.NETWORK_REQUIRED, D.NETWORK_FACTS)


# --- 개요 --------------------------------------------------------------------


def overview(reader: Reader) -> MfgNetworkOut:
    lacking = reader.missing()
    if lacking:
        return MfgNetworkOut(ready=False, missing_types=lacking)
    countries = {one.id: one for one in reader.rows(D.COUNTRY)}
    entities = reader.rows(D.ENTITY)
    products = reader.rows(D.PRODUCT)
    owned: dict[str, list[Row]] = defaultdict(list)
    for one in entities:
        owned[one.ref("group_company") or ""].append(one)
    facts = _yearly(reader.rows(D.ENTITY_FACTS))
    companies = [
        _company(one, owned[one.id], facts, countries)
        for one in reader.rows(D.COMPANY)
        if owned.get(one.id)
    ]
    # 전체 목록을 실은 회사가 먼저다 — 법인 수를 서로 견줄 수 있는 것은 그들뿐이다.
    companies.sort(key=lambda one: (one.scope != D.WHOLE_LIST, -one.entities, one.short))
    shades = _shades(reader, products)
    used = {one.ref("country") for one in entities}
    shaded = {where for shade in shades for where in shade.values}
    parents = {
        child: parent
        for child, parent, _ in reader.links(D.PARENT_RELATION, [one.id for one in products])
    }
    return MfgNetworkOut(
        ready=True,
        missing_types=[],
        notices=reader.notices(),
        notes=D.NOTES["network"],
        companies=companies,
        countries=[
            MfgNetworkCountryOut(
                code=one.key, label=one.label, region=one.text("region") or "기타"
            )
            for one in countries.values()
            if one.id in used or one.key in shaded
        ],
        products=[
            MfgNetworkProductOut(
                id=one.id, key=one.key, label=one.label, parent=parents.get(one.id)
            )
            for one in products
        ],
        shades=shades,
    )


def _company(
    one: Row,
    owned: list[Row],
    facts: Mapping[str, Mapping[int, Row]],
    countries: Mapping[str, Row],
) -> MfgNetworkCompanyOut:
    def code_of(row: Row, key: str) -> str | None:
        found = countries.get(row.ref(key) or "")
        return found.key if found is not None else None

    held = [row for row in owned if row.text("consolidation") not in D.PARTNERS]
    making = [row for row in held if D.MAKING in row.refs("entity_role")]
    latest = [told[max(told)] for row in held if (told := facts.get(row.id))]
    made_in = Counter(where for row in making if (where := code_of(row, "country")))
    return MfgNetworkCompanyOut(
        id=one.id,
        key=one.key,
        label=one.label,
        short=plain(one.label),
        home=code_of(one, "hq_country"),
        scope=one.text("entity_scope"),
        scope_note=one.text("entity_scope_note"),
        listed=one.whole("entity_total"),
        entities=len(held),
        sites=sum(row.text("unit_kind") not in (None, D.LEGAL) for row in held),
        partners=len(owned) - len(held),
        producing=len(making),
        countries=len({where for row in held if (where := code_of(row, "country"))}),
        top=[
            MfgNetworkPlaceOut(code=where, count=count)
            for where, count in sorted(made_in.items(), key=lambda at: (-at[1], at[0]))[:TOP]
        ],
        with_revenue=sum(fact.number("revenue") is not None for fact in latest),
        with_assets=sum(fact.number("total_assets") is not None for fact in latest),
    )


def _yearly(rows: Iterable[Row]) -> dict[str, dict[int, Row]]:
    """법인 → 회계연도 → 요약 재무. **연간만** — 반기 매출을 한 해의 것으로 더하지 않게."""
    found: dict[str, dict[int, Row]] = defaultdict(dict)
    for one in rows:
        year = one.whole("fiscal_year")
        if year is not None and one.text("period_kind") == D.ANNUAL:
            found[one.ref("entity") or ""][year] = one
    return found


def _shades(reader: Reader, products: Iterable[Row]) -> list[MfgShadeOut]:
    """지도의 배경 — 값이 있는 것만. 단계의 경계는 사람이 읽기 좋은 수로 정해 둔다."""
    codes = {one.id: one.key for one in reader.rows(D.COUNTRY)}
    found = [
        MfgShadeOut(
            key="wage",
            label="제조업 월평균 임금",
            unit="달러",
            digits=0,
            cuts=[300, 800, 2000, 3000],
            note="연평균 환율로 환산했습니다. 나라마다 조사 대상이 달라 큰 차이만 읽습니다.",
            values=_factor(reader, D.WAGE, codes),
        ),
        MfgShadeOut(
            key="power",
            label="산업용 전기요금",
            unit="달러/kWh",
            digits=3,
            cuts=[0.05, 0.10, 0.15, 0.20],
            note="세금 · 전압 · 기본요금의 기준이 나라마다 달라 큰 차이만 읽습니다.",
            values=_factor(reader, D.POWER, codes),
        ),
    ]
    names = {one.id: one.label for one in products}
    latest, order, cells = tariff_cells(reader.rows(D.TARIFF))
    for product in order:
        rates = {
            origin: MfgShadeValueOut(value=rate)
            for (origin, made), rows in cells.items()
            if made == product and (rate := tariff_rate(rows)) is not None
        }
        found.append(
            MfgShadeOut(
                key=f"tariff-{product}",
                label=f"미국 관세율 — {names.get(product, '제품')}",
                unit="%",
                digits=1,
                cuts=[10, 20, 30, 50],
                note=f"{latest} 기준. {D.TARIFF_RULE}",
                values=rates,
            )
        )
    return [one for one in found if one.values]


def _factor(
    reader: Reader, name: str, codes: Mapping[str, str]
) -> dict[str, MfgShadeValueOut]:
    """나라마다 가장 최근 해의 「대표」 계열 — 달러로 환산된 값이 있는 해만."""
    found: dict[str, MfgShadeValueOut] = {}
    for one in reader.rows(D.FACTOR, indicator=[name]):
        where, year = codes.get(one.ref("country") or ""), one.whole("stat_year")
        value = one.number("value_usd_fx")
        if where is None or year is None or value is None:
            continue
        if one.text("series_kind") != D.HEADLINE:
            continue
        held = found.get(where)
        if held is None or (held.year or 0) < year:
            found[where] = MfgShadeValueOut(value=value, year=year)
    return found


# --- 법인 --------------------------------------------------------------------


def entities(reader: Reader, company_ids: Iterable[str]) -> MfgEntitiesOut:
    companies = reader.by_id(D.COMPANY, company_ids)
    if not companies:
        raise NotFound(code("MFGCOMPARE", 4), "기업이 삭제됐거나 볼 수 없습니다.")
    rows = reader.rows(D.ENTITY, group_company=companies)
    codes = {one.id: one.key for one in reader.rows(D.COUNTRY)}
    places = {place for row in rows for place in row.refs("place")}
    cities: dict[str, MfgCityOut] = {}
    for one in reader.by_id(D.CITY, places).values():
        city = _city(one, codes)
        if city is not None:
            cities[one.id] = city
    money = reader.rows(D.ENTITY_FACTS, entity=[row.id for row in rows])
    facts = _yearly(money)
    hidden = {field for one in money for field in one.hidden}
    changes = reader.rows(D.ENTITY_CHANGE, company=companies)
    made = _made(reader, [row.id for row in rows])
    rates = Rates(reader.rows(D.FX))
    shown = [
        _entity(row, codes, cities, facts.get(row.id, {}), made.get(row.id, []), rates)
        for row in rows
    ]
    cited = {row.paper for row in shown} | {row.ref("source") for row in changes}
    papers = reader.by_id(D.DISCLOSURE, [paper for paper in cited if paper])
    return MfgEntitiesOut(
        entities=[
            row if row.paper in papers else row.model_copy(update={"paper": None})
            for row in shown
        ],
        cities=cities,
        changes=sorted(
            (_change(one, papers) for one in changes),
            key=lambda one: (-one.year, one.direction, one.name),
        ),
        papers={
            one.id: MfgPaperOut(label=one.label, url=one.text("source_url"))
            for one in papers.values()
        },
        hidden=[name for name, field in AMOUNTS.items() if field in hidden],
    )


def _city(one: Row, codes: Mapping[str, str]) -> MfgCityOut | None:
    lat, lon = one.number("latitude"), one.number("longitude")
    if lat is None or lon is None:
        return None
    return MfgCityOut(
        label=one.label, country=codes.get(one.ref("country") or ""), lat=lat, lon=lon
    )


def _entity(
    row: Row,
    codes: Mapping[str, str],
    cities: Mapping[str, MfgCityOut],
    facts: Mapping[int, Row],
    made: list[MfgMadeOut],
    rates: Rates,
) -> MfgEntityOut:
    year = max(facts, default=None)
    fact = facts[year] if year is not None else None
    earlier = facts.get(year - 1) if year is not None else None
    since, place = row.day("established_on"), row.ref("place")
    name = row.text("local_name")

    def won(one: Row | None, field: str, *, closing: bool = False) -> float | None:
        if one is None:
            return None
        when = one.whole("fiscal_year")
        return rates.won(one.number(field), one.text("currency"), when, closing=closing)

    cited = fact if fact is not None and fact.ref("source") else row
    return MfgEntityOut(
        id=row.id,
        company=row.ref("group_company") or "",
        label=row.label,
        name=name if name != row.label else None,
        unit=row.text("unit_kind"),
        tie=row.text("consolidation"),
        country=codes.get(row.ref("country") or ""),
        city=place if place in cities else None,
        basis=row.text("place_basis"),
        roles=list(row.refs("entity_role")),
        products=list(row.refs("products")),
        since=since.year if since is not None else None,
        year=year,
        revenue=won(fact, "revenue"),
        before=won(earlier, "revenue"),
        assets=won(fact, "total_assets", closing=True),
        net=won(fact, "net_income"),
        made=made,
        paper=cited.ref("source"),
        page=cited.text("source_page"),
    )


def _made(reader: Reader, ids: list[str]) -> dict[str, list[MfgMadeOut]]:
    """공장 하나의 생산실적 · 생산능력 — 법인 · 제품 · 종류마다 가장 최근 해의 것.

    두 유형에서 온다. 「생산 · 판매 수량」 은 회사가 공장을 나눠 공시한 것이고(화친 · 메이디),
    「공장 재무」 의 대수는 생산법인이 자기 재무제표에 적은 것이다(삼성전자의 슬로바키아 ·
    폴란드 공장)."""
    latest: dict[tuple[str, str, str | None], MfgMadeOut] = {}

    def keep(owner: str | None, one: MfgMadeOut) -> None:
        at = (owner or "", one.kind, one.product)
        held = latest.get(at)
        if owner and (held is None or held.year < one.year):
            latest[at] = one

    for row in reader.rows(D.OUTPUT, entity=ids):
        year = row.whole("fiscal_year")
        if row.text("period_kind") != D.ANNUAL or row.text("volume_unit") != D.THOUSANDS:
            continue
        for kind in ("output", "capacity"):
            value = row.number(kind)
            if value is not None and year is not None:
                told = MfgMadeOut(
                    kind=kind,
                    product=row.ref("product_category"),
                    item=row.text("disclosed_item"),
                    year=year,
                    value=value,
                    note=row.text("note"),
                )
                keep(row.ref("entity"), told)
    for row in reader.rows(D.PLANT, entity=ids):
        value, year = row.number("output_k"), row.whole("fiscal_year")
        if value is not None and year is not None:
            keep(
                row.ref("entity"),
                MfgMadeOut(
                    kind="output",
                    product=row.ref("product_category"),
                    year=year,
                    value=value,
                    note="생산법인의 재무제표에 적힌 대수입니다.",
                ),
            )
    found: dict[str, list[MfgMadeOut]] = defaultdict(list)
    for (owner, _, _), one in latest.items():
        found[owner].append(one)
    return found


def _change(one: Row, papers: Mapping[str, Row]) -> MfgEntityChangeOut:
    source = one.ref("source")
    return MfgEntityChangeOut(
        company=one.ref("company") or "",
        year=one.whole("change_year") or 0,
        direction=one.text("direction") or "",
        kind=one.text("change_kind"),
        name=one.text("entity_name") or one.label,
        entity=one.ref("entity"),
        region=one.text("region"),
        paper=source if source in papers else None,
        page=one.text("source_page"),
    )
