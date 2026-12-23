"""비교 과제를 읽어 한 화면의 값으로 모은다.

비교 과제 · 기업 · 실적은 모두 **온톨로지의 객체**다 — 이 확장은 표를 갖지 않는다. 값을
고치는 자리는 그 객체의 화면이고, 여기서는 읽기만 한다.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import date

from sqlalchemy.orm import Session

from app.extensions.mfgcompare import definitions as D
from app.extensions.mfgcompare.layers import Facts, Layers, Party, highlights
from app.extensions.mfgcompare.reading import Reader, Row, scope_of
from app.extensions.mfgcompare.schemas import MfgCaseOut, MfgCasesOut, MfgCompareOut, Side
from app.modules.accounts.models import User
from app.modules.server import services as server_services
from app.shared.errors import AppError, Conflict, NotFound, code

NAME = "mfgcompare"


def held_types(db: Session) -> dict[str, str]:
    """이 확장이 글자로 쥔 타입(ADR 0093) — 켠 설치에서만 이름 바꾸기를 막는다."""
    if NAME not in server_services.enabled_names(db):
        return {}
    reason = (
        "확장 mfgcompare(제조 경쟁력 비교)가 코드에서 이 타입의 slug 와 키를 씁니다 — 바꾸면 "
        "비교 화면이 빈 칸을 읽습니다."
    )
    return {slug: reason for slug in D.TYPES}


def _sides(
    reader: Reader, cases: Iterable[Row]
) -> tuple[dict[str, list[Party]], dict[str, int]]:
    """과제마다의 비교 대상 — 그리고 볼 수 없거나 삭제돼 빠진 대상의 수."""
    links = reader.links(D.SIDE_RELATION, [one.id for one in cases])
    targets = {target for _, target, _ in links}
    segments = reader.by_id(D.SEGMENT, targets)
    owners = {owner for one in segments.values() if (owner := one.ref("company"))}
    companies = reader.by_id(D.COMPANY, targets | owners)
    found: dict[str, list[Party]] = {}
    lost: dict[str, int] = {}
    for case, target, told in links:
        side: Side | None = told.get("side") if told.get("side") in ("A", "B") else None
        row = segments.get(target) or companies.get(target)
        company = (
            companies.get(row.ref("company") or "") if target in segments and row else row
        )
        if side is None or row is None or company is None:
            lost[case] = lost.get(case, 0) + 1
            continue
        role = told.get("side_role")
        party = Party(row=row, company=company, side=side, role=str(role) if role else None)
        found.setdefault(case, []).append(party)
    return found, lost


def _names(products: Mapping[str, Row], ids: Iterable[str]) -> list[str]:
    return [products[one].label for one in ids if one in products]


def cases(db: Session, user: User) -> MfgCasesOut:
    """비교 과제의 목록 — 타입이 없는 설치에서는 무엇이 없는지 말한다."""
    reader = Reader(db, user)
    lacking = reader.missing()
    if lacking:
        return MfgCasesOut(ready=False, missing_types=lacking, items=[])
    rows = reader.rows(D.BENCHMARK)
    products = {one.id: one for one in reader.rows(D.PRODUCT)}
    sides, _ = _sides(reader, rows)

    def names(case: str, side: Side) -> list[str]:
        # 기업은 괄호 안까지 — 「홍하이정밀(폭스콘)」 을 앞의 이름만으로 알아보기는 어렵다.
        return [
            one.short if one.is_segment else one.row.label
            for one in sides.get(case, [])
            if one.side == side
        ]

    items = [
        MfgCaseOut(
            id=one.id,
            label=one.label,
            question=one.text("question"),
            products=_names(products, one.refs("product_scope")),
            year_from=one.whole("year_from"),
            year_to=one.whole("year_to"),
            progress=one.text("progress"),
            a=names(one.id, "A"),
            b=names(one.id, "B"),
        )
        for one in sorted(rows, key=lambda row: row.label)
    ]
    return MfgCasesOut(ready=True, missing_types=[], items=items)


def _years(case: Row, facts: Facts, parties: Iterable[Party]) -> list[int]:
    """고를 수 있는 해 — 과제의 기간 안에서 실적이 있는 회계연도."""
    known = facts.years({one.row.id for one in parties} | {one.company.id for one in parties})
    low, high = case.whole("year_from"), case.whole("year_to")
    inside = [
        one for one in known if (low is None or one >= low) and (high is None or one <= high)
    ]
    return inside or known[-1:] or [high or date.today().year - 1]


def compare(db: Session, user: User, benchmark_id: str, year: int | None) -> MfgCompareOut:
    reader = Reader(db, user)
    lacking = reader.missing()
    if lacking:
        raise Conflict(
            code("MFGCOMPARE", 1), f"온톨로지에 필요한 타입이 없습니다: {', '.join(lacking)}"
        )
    case = reader.by_id(D.BENCHMARK, [benchmark_id]).get(benchmark_id)
    if case is None:
        raise NotFound(code("MFGCOMPARE", 2), "비교 과제가 삭제됐거나 볼 수 없습니다.")

    found, lost = _sides(reader, [case])
    parties = found.get(case.id, [])
    products = {one.id: one for one in reader.rows(D.PRODUCT)}
    facts = Facts(reader, [one.company.id for one in parties])
    years = _years(case, facts, parties)
    if year is not None and year not in years:
        raise AppError(
            code("MFGCOMPARE", 3),
            f"{year}년 실적이 없습니다 — {', '.join(map(str, years))} 중에서 선택하세요.",
            status=422,
        )
    picked = year or years[-1]
    asked = case.refs("product_scope")
    layers = Layers(
        reader,
        scope=scope_of(reader, asked, products),
        products=products,
        facts=facts,
        parties=parties,
        year=picked,
    )

    shown = [layers.party(one) for one in parties]
    size = {one.id: one.margins[-1 if one.type_slug == D.SEGMENT else 0] for one in shown}
    shown.sort(key=lambda one: (one.side, -(size[one.id].revenue_won or 0), one.short))
    direct = {one.company.id for one in parties if not one.is_segment}
    owners = {one.company.id: one for one in parties}
    order = list(dict.fromkeys(one.company_id for one in shown))
    companies = [
        layers.company(owners[one].company, owners[one].side, direct=one in direct)
        for one in order
    ]
    exports, plants = layers.exports(), layers.plants()
    notices = [*reader.notices(), *layers.notices]
    if case.id in lost:
        notices.append(
            f"비교 대상 {lost[case.id]}개는 삭제됐거나 볼 수 없어 표시하지 않았습니다."
        )
    return MfgCompareOut(
        id=case.id,
        label=case.label,
        question=case.text("question"),
        caveat=case.text("caveat"),
        progress=case.text("progress"),
        products=_names(products, asked),
        years=years,
        year=picked,
        notices=notices,
        notes=D.NOTES,
        highlights=highlights(shown, companies, exports, plants, picked),
        parties=shown,
        companies=companies,
        exports=exports,
        tariffs=layers.tariffs(),
        plants=plants,
        records=layers.records.out(reader),
    )
