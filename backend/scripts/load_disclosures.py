"""공시에서 옮긴 자료 묶음을 온톨로지에 넣는다 — 기업 · 사업부문 · 법인 · 공시 실적 · 관계.

    python scripts/load_disclosures.py ../ontology/data            # 계획만(아무것도 안 바꾼다)
    python scripts/load_disclosures.py ../ontology/data --apply    # 넣는다
    python scripts/load_disclosures.py ../ontology/data --only entity,production

폴더에는 `seed.json`(제품군 · 비교 과제)과 기업마다 한 파일(`<기업 key>.json`),
`fx.json`(환율)이 있다. 화면의 일괄 입력과 **같은 함수**(`objects/bulk.py`)로 넣으므로
검사 · 감사 기록이 같고, 식별자로 다시 찾으므로 두 번 돌려도 두 벌이 안 된다. 타입 하나라도
오류가 있으면 **아무것도 안 넣는다**(전부 한 번 계획해 보고 나서 넣는다).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import zlib
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

import app.all_models  # noqa: F401  (DB 를 만지는 스크립트는 반드시 이것을 읽는다)
from app.database import SessionLocal
from app.modules.accounts.models import User
from app.modules.objects import bulk
from app.modules.ontology.models import ObjectType

COUNTRIES = {
    "KR": ("대한민국", "한국"),
    "CN": ("중국", "중국"),
    "TW": ("대만", "기타"),
    "HK": ("홍콩", "중국"),
    "JP": ("일본", "일본"),
    "US": ("미국", "북미"),
    "MX": ("멕시코", "북미"),
    "CA": ("캐나다", "북미"),
    "BR": ("브라질", "중남미"),
    "AR": ("아르헨티나", "중남미"),
    "VN": ("베트남", "동남아"),
    "TH": ("태국", "동남아"),
    "ID": ("인도네시아", "동남아"),
    "MY": ("말레이시아", "동남아"),
    "SG": ("싱가포르", "동남아"),
    "PH": ("필리핀", "동남아"),
    "IN": ("인도", "서남아"),
    "PK": ("파키스탄", "서남아"),
    "BD": ("방글라데시", "서남아"),
    "HU": ("헝가리", "유럽"),
    "SK": ("슬로바키아", "유럽"),
    "PL": ("폴란드", "유럽"),
    "CZ": ("체코", "유럽"),
    "DE": ("독일", "유럽"),
    "GB": ("영국", "유럽"),
    "IE": ("아일랜드", "유럽"),
    "NL": ("네덜란드", "유럽"),
    "IT": ("이탈리아", "유럽"),
    "FR": ("프랑스", "유럽"),
    "ES": ("스페인", "유럽"),
    "RO": ("루마니아", "유럽"),
    "SI": ("슬로베니아", "유럽"),
    "RS": ("세르비아", "유럽"),
    "AT": ("오스트리아", "유럽"),
    "BE": ("벨기에", "유럽"),
    "CH": ("스위스", "유럽"),
    "DK": ("덴마크", "유럽"),
    "FI": ("핀란드", "유럽"),
    "NO": ("노르웨이", "유럽"),
    "SE": ("스웨덴", "유럽"),
    "UA": ("우크라이나", "유럽"),
    "RU": ("러시아", "유럽"),
    "TR": ("튀르키예", "중동 · 아프리카"),
    "EG": ("이집트", "중동 · 아프리카"),
    "ZA": ("남아프리카공화국", "중동 · 아프리카"),
    "AE": ("아랍에미리트", "중동 · 아프리카"),
    "SA": ("사우디아라비아", "중동 · 아프리카"),
    "IL": ("이스라엘", "중동 · 아프리카"),
    "MA": ("모로코", "중동 · 아프리카"),
    "DZ": ("알제리", "중동 · 아프리카"),
    "NG": ("나이지리아", "중동 · 아프리카"),
    "NZ": ("뉴질랜드", "기타"),
    "AU": ("호주", "기타"),
    "KY": ("케이맨제도", "기타"),
    "VG": ("영국령 버진아일랜드", "기타"),
    "BM": ("버뮤다", "기타"),
    "PA": ("파나마", "중남미"),
    "CO": ("콜롬비아", "중남미"),
    "CL": ("칠레", "중남미"),
    "PE": ("페루", "중남미"),
    "VE": ("베네수엘라", "중남미"),
    "GT": ("과테말라", "중남미"),
    "HN": ("온두라스", "중남미"),
    "PR": ("푸에르토리코", "중남미"),
    "PT": ("포르투갈", "유럽"),
    "LV": ("라트비아", "유럽"),
    "EE": ("에스토니아", "유럽"),
    "LT": ("리투아니아", "유럽"),
    "LU": ("룩셈부르크", "유럽"),
    "GR": ("그리스", "유럽"),
    "BG": ("불가리아", "유럽"),
    "KZ": ("카자흐스탄", "기타"),
    "AZ": ("아제르바이잔", "기타"),
    "UZ": ("우즈베키스탄", "기타"),
    "BS": ("바하마", "기타"),
    "WS": ("사모아", "기타"),
    "JO": ("요르단", "중동 · 아프리카"),
    "TN": ("튀니지", "중동 · 아프리카"),
    "KE": ("케냐", "중동 · 아프리카"),
    "MU": ("모리셔스", "중동 · 아프리카"),
    "AO": ("앙골라", "중동 · 아프리카"),
    "LA": ("라오스", "동남아"),
    "NP": ("네팔", "서남아"),
    "LK": ("스리랑카", "서남아"),
    "MO": ("마카오", "중국"),
}
BASIS_CODE = {"매출원가 구성": "cogs", "성격별 비용(전체)": "nature"}
ITEM_CODE = {
    "원재료 · 상품": "material",
    "인건비": "labor",
    "감가상각 · 상각": "depreciation",
    "에너지 · 동력": "energy",
    "외주가공": "outsourcing",
    "물류 · 운반": "logistics",
    "기타": "other",
}
COVERAGE_CODE = {
    "연결 전체": "group",
    "지배회사(별도)": "parent",
    "국내": "domestic",
    "해외": "overseas",
    "부문": "segment",
}
FACT = (
    "fiscal_year",
    "period_kind",
    "period_end",
    "currency",
    "source",
    "source_page",
    "value_basis",
)


DECIMALS = {
    "latitude": 4,
    "longitude": 4,
    "avg_per_usd": 4,
    "end_per_usd": 4,
    "share_ratio": 4,
    "avg_pay": 3,
    "share_pct": 2,
    "utilization_pct": 1,
    "asp_change_pct": 1,
    "revenue_share_pct": 1,
    "avg_tenure_years": 1,
    "headcount_total": 0,
    "headcount_production": 0,
    "headcount_rnd": 0,
    "headcount_sales": 0,
    "headcount_admin": 0,
}
"""정의가 소수 자리를 정한 칸 — 그 자리로 맞춰 넣는다(정의와 같은 값이어야 한다)."""


def _clean(row: dict[str, Any]) -> dict[str, Any]:
    """빈 값은 「안 보냄」 — 열을 아예 뺀다. 여러 값은 `;` 로 잇는다."""
    out: dict[str, Any] = {}
    for key, value in row.items():
        if value is None or value == "" or value == []:
            continue
        if key in DECIMALS and isinstance(value, int | float) and not isinstance(value, bool):
            value = round(value, DECIMALS[key]) if DECIMALS[key] else round(value)
        out[key] = ";".join(str(one) for one in value) if isinstance(value, list) else value
    return out


def _note(one: dict[str, Any]) -> str | None:
    parts = [
        one.get("note") or "",
        f"원문 단위: {one['raw_unit']}" if one.get("raw_unit") else "",
    ]
    return " / ".join(part for part in parts if part) or None


def _fact(one: dict[str, Any], default_source: str | None = None) -> dict[str, Any]:
    out = {name: one.get(name) for name in FACT}
    out["period_kind"] = out["period_kind"] or "연간"
    out["source"] = out["source"] or default_source
    out["value_basis"] = out["value_basis"] or "공시 원문"
    out["note"] = _note(one)
    return out


def _period(one: dict[str, Any]) -> tuple[str, str]:
    """분기 · 반기 줄의 키 꼬리와 이름 꼬리 — 연간 줄과 키가 겹치지 않게 한다.
    분기 번호는 자료의 quarter(회계 분기)를 먼저 쓰고, 없으면 결산일의 달로 센다."""
    kind = one.get("period_kind")
    if kind == "분기":
        quarter = one.get("quarter") or (int(str(one["period_end"])[5:7]) + 2) // 3
        return f"-q{quarter}", f" {quarter}Q"
    if kind == "반기":
        return "-h1", " 상반기"
    return "", ""


WORKFORCE_VALUES = (
    "headcount_total",
    "headcount_production",
    "headcount_rnd",
    "headcount_sales",
    "headcount_admin",
    "employee_cost",
    "avg_pay",
    "avg_tenure_years",
)


def _merged_workforce(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """같은 기간 · 범위의 줄이 **서로 다른 칸**만 채웠으면 한 줄로 합친다.

    인원은 연차보고서, 급여는 재무제표처럼 두 문서에 나뉘어 나올 때다. 한 줄이어야
    「급여 ÷ 인원」 을 셀 수 있다. 같은 칸을 둘이 **다른 값**으로 채웠으면 합치지
    않는다(뒤 줄은 차례 번호가 붙어 따로 선다)."""
    same = ("fiscal_year", "coverage", "segment", "period_kind", "period_end")
    out: list[dict[str, Any]] = []
    for one in rows:
        match = next(
            (
                kept
                for kept in out
                if all(kept.get(k) == one.get(k) for k in same)
                and not any(
                    kept.get(k) is not None
                    and one.get(k) is not None
                    and kept.get(k) != one.get(k)
                    for k in WORKFORCE_VALUES
                )
            ),
            None,
        )
        if match is None:
            out.append(dict(one))
            continue
        filled = [
            k for k in WORKFORCE_VALUES if one.get(k) is not None and match.get(k) is None
        ]
        for key in filled:
            match[key] = one[key]
        where = " ".join(
            str(part) for part in (one.get("source"), one.get("source_page")) if part
        )
        extra = f"{', '.join(filled)} 의 출처: {where}"
        match["note"] = " / ".join(
            part for part in (match.get("note"), extra, one.get("note")) if part
        )
    return out


class Bundle:
    """타입마다 줄을 모은다 — 넣는 차례는 `ORDER`."""

    def __init__(self) -> None:
        self.objects: dict[str, list[dict[str, Any]]] = {}
        self.relations: dict[str, list[dict[str, Any]]] = {}
        self.countries: set[str] = set()
        self.companies: set[str] = set()
        self.seen: dict[str, dict[str, int]] = {}

    def add(self, type_slug: str, row: dict[str, Any]) -> None:
        # 같은 식별자가 한 번 더 나오면 차례 번호를 붙인다 — 공시의 항목 둘이 우리 분류 하나에
        # 들 때다(「직접비용」 과 「기타」 가 모두 「기타」). 파일의 차례가 같으면 번호도 같다.
        key = row.get("key")
        if key:
            seen = self.seen.setdefault(type_slug, {})
            seen[key] = seen.get(key, 0) + 1
            if seen[key] > 1:
                row = {**row, "key": f"{key}-{seen[key]}"}
        self.objects.setdefault(type_slug, []).append(_clean(row))

    def link(self, src_type: str, row: dict[str, Any]) -> None:
        self.relations.setdefault(src_type, []).append(_clean(row))


def read_seed(bundle: Bundle, seed: dict[str, Any]) -> None:
    for one in seed.get("product_categories", []):
        bundle.add(
            "product_category",
            {
                "key": one["key"],
                "label": one["label"],
                "aliases": one.get("aliases"),
                "default_volume_unit": one.get("default_volume_unit"),
            },
        )
        if one.get("parent"):
            bundle.link(
                "product_category",
                {
                    "src": one["key"],
                    "relation": "part_of",
                    "dst": one["parent"],
                    "dst_type": "product_category",
                },
            )
    for one in seed.get("benchmarks", []):
        bundle.add(
            "benchmark",
            {
                "key": one["key"],
                "label": one["label"],
                "question": one.get("question"),
                "product_scope": one.get("product_scope"),
                "year_from": one.get("year_from"),
                "year_to": one.get("year_to"),
                "progress": one.get("progress"),
                "caveat": one.get("caveat"),
            },
        )
        for side in one.get("sides", []):
            bundle.link(
                "benchmark",
                {
                    "src": one["key"],
                    "relation": "benchmark_side",
                    "dst": side["dst"],
                    "dst_type": side["dst_type"],
                    "side": side["side"],
                    "side_role": side.get("role"),
                },
            )


def read_fx(bundle: Bundle, data: dict[str, Any]) -> None:
    for one in data.get("rates", []):
        if one.get("avg_per_usd") is None and one.get("end_per_usd") is None:
            continue
        bundle.add(
            "fx_rate",
            {
                "key": f"{one['currency'].lower()}-{one['rate_year']}",
                "label": f"{one['currency']} {one['rate_year']}",
                "currency": one["currency"],
                "rate_year": one["rate_year"],
                "avg_per_usd": one.get("avg_per_usd"),
                "end_per_usd": one.get("end_per_usd"),
                "rate_source": one.get("rate_source"),
                "description": one.get("note"),
            },
        )


MEASURE_CODE = {"생산": "out", "내수 판매": "dom", "수출": "exp", "수입": "imp"}


MIN_TRADE_USD_M = 10
"""이보다 작은 교역은 단가 · 증감을 내지 않는다 — 몇 건의 거래가 값을 흔든다."""


def _trade_weight(one: dict[str, Any]) -> float | None:
    """신고 순중량(톤). UN 통계의 추정 표시(legacyEstimationFlag 4 · 6 = 중량 추정)가 붙은 줄은
    버린다 — 표준 단가로 금액에서 거꾸로 만든 중량이라 kg당 단가가 나라마다 같은 값이 된다."""
    note = one.get("note") or ""
    if one.get("scope_key") == "kcs":  # 관세청: 중량이 신고값
        found = re.search(r"중량 ([\d,]+) kg", note)
        return float(found.group(1).replace(",", "")) / 1000 if found else None
    found, flag = (
        re.search(r"netWgt=([\d.]+) kg", note),
        re.search(r"legacyEstimationFlag=(\d+)", note),
    )
    if not found or not flag or flag.group(1) not in ("0", "2"):
        return None
    return float(found.group(1)) / 1000 or None


def _trade_prices(
    one: dict[str, Any], rows: list[dict[str, Any]], customs: set[str]
) -> dict[str, Any]:
    """수출입 줄의 중량 · 단가 · 증감.

    상대국 신고를 합친 줄(mirror)은 신고국이 해마다 달라 비우고, 관세청 줄이 따로 있는
    나라는 그 줄에만 싣는다(같은 거래를 두 번 세지 않게)."""
    if one["measure"] not in ("수출", "수입") or one.get("scope_key") == "mirror":
        return {}
    if one["country"] in customs and one.get("scope_key") != "kcs":
        return {}
    value, weight = one.get("value_usd_m"), _trade_weight(one)
    out: dict[str, Any] = {"net_weight_t": None if weight is None else round(weight, 1)}
    if value is None or value < MIN_TRADE_USD_M:
        return out
    if one.get("quantity") and "[점검]" not in (one.get("note") or ""):
        out["usd_per_unit"] = round(value * 1000 / one["quantity"], 1)
    if weight:
        out["usd_per_kg"] = round(value * 1000 / weight, 2)
    same = ("country", "measure", "hs_code", "scope_key")
    before = next(
        (
            r["value_usd_m"]
            for r in rows
            if r["stat_year"] == one["stat_year"] - 1
            and all(r.get(k) == one.get(k) for k in same)
            and r.get("value_usd_m")
        ),
        None,
    )
    if before and before >= MIN_TRADE_USD_M:
        out["value_yoy_pct"] = round((value / before - 1) * 100, 1)
    return out


def read_stats(bundle: Bundle, data: dict[str, Any], customs: set[str]) -> None:
    """국가별 · 제품별 공공 통계(stats_*.json) — 통계청 생산량, 세관 수출입."""
    for one in data.get("stats", []):
        if one.get("quantity") is None and one.get("value_usd_m") is None:
            continue
        bundle.countries.add(one["country"])
        parts = [
            one["country"].lower(),
            str(one["stat_year"]),
            one["product_category"],
            MEASURE_CODE[one["measure"]],
            one.get("hs_code"),
            one.get("scope_key"),
        ]
        scope = f" ({one['scope_label']})" if one.get("scope_label") else ""
        code = f" HS {one['hs_code']}" if one.get("hs_code") else ""
        url = (one.get("source_url") or "").split(" ")[0] or None
        bundle.add(
            "market_stat",
            {
                "key": "-".join(part for part in parts if part),
                "label": (
                    f"{one['country']} {one['stat_year']} {one['product_category']} "
                    f"{one['measure']}{code}{scope}"
                )[:200],
                **{
                    k: one.get(k)
                    for k in (
                        "country",
                        "product_category",
                        "stat_year",
                        "measure",
                        "quantity",
                        "value_usd_m",
                        "hs_code",
                        "scope_label",
                        "series_name",
                        "source_name",
                    )
                },
                "quantity": None if one.get("quantity") is None else round(one["quantity"], 1),
                "value_usd_m": None
                if one.get("value_usd_m") is None
                else round(one["value_usd_m"], 1),
                "source_url": url,
                "description": one.get("note"),
                "period_end": f"{one['stat_year']}-12-31",
                **_trade_prices(one, data["stats"], customs),
            },
        )


REFERENCE = {
    "city": ("country", "name_en", "latitude", "longitude"),
    "unit_cost": (
        "product_category",
        "row_kind",
        "product_class",
        "class_label",
        "capacity_value",
        "capacity_unit",
        "efficiency_level",
        "is_baseline",
        "mpc_usd",
        "dollar_year",
        "materials_usd",
        "labor_usd",
        "materials_pct",
        "labor_pct",
        "depreciation_pct",
        "overhead_pct",
        "us_production_pct",
        "rule_year",
    ),
    "country_indicator": (
        "country",
        "indicator",
        "stat_year",
        "period_end",
        "value",
        "currency",
        "unit",
        "value_usd",
        "value_usd_fx",
        "indicator_basis",
        "series_kind",
        "series_name",
        "series_flag",
    ),
    "tariff": (
        "importer",
        "origin",
        "product_category",
        "hs_code",
        "measure_name",
        "legal_basis",
        "rate_pct",
        "rate_type",
        "rate_base",
        "condition",
        "effective_from",
        "effective_to",
        "in_force",
        "stacking_note",
    ),
    "tariff_total": (
        "importer",
        "origin",
        "product_category",
        "hs_code",
        "as_of",
        "preference",
        "metal_case",
        "total_rate_pct",
        "ieepa_part_pct",
        "total_excl_ieepa_pct",
        "separate_ad_note",
    ),
    "recall": (
        "company",
        "company_name",
        "brand_names",
        "product_category",
        "product_name",
        "recall_date",
        "units_us",
        "units_other",
        "count_in_total",
        "hazard",
        "incidents",
        "injuries",
        "manufactured_in",
        "remedy",
        "relation",
    ),
    "model_count": (
        "company",
        "company_name",
        "brands",
        "market",
        "product_category",
        "product_form",
        "period_end",
        "model_count",
        "spec_count",
        "family_count",
        "capacity_unit",
        "capacity_min",
        "capacity_median",
        "capacity_max",
        "annual_kwh_median",
        "std_cost_mean_usd",
        "std_cost_median_usd",
        "std_cost_specs",
    ),
    "plant_case": (
        "company",
        "company_name",
        "site_name",
        "country",
        "city",
        "product_category",
        "case_year",
        "metric",
        "value",
        "unit",
        "direction",
        "baseline_note",
        "claim_by",
        "quote",
    ),
    "plant_account": (
        "company",
        "company_name",
        "entity",
        "site_name",
        "country",
        "city",
        "product_category",
        "fiscal_year",
        "period_end",
        "currency",
        "revenue",
        "core_profit",
        "operating_profit",
        "net_income",
        "total_cost",
        "material_cost",
        "goods_cost",
        "service_cost",
        "labor_cost",
        "depreciation",
        "other_cost",
        "nonmaterial_cost",
        "cogs",
        "material_share",
        "service_share",
        "labor_share",
        "depreciation_share",
        "nonmaterial_share",
        "employees",
        "outsourced",
        "output_k",
        "units_per_head",
        "material_per_unit",
        "conversion_per_unit",
        "cogs_per_unit",
    ),
}
"""참고 자료 유형과 그 칸 — `ref_<유형>.json` 의 줄을 그대로 싣는다(출처 세 칸은 모두 같다)."""


def read_reference(bundle: Bundle, data: dict[str, Any]) -> None:
    kind = data["type"]
    for one in data["rows"]:
        if one.get("country"):
            bundle.countries.add(one["country"])
        bundle.add(
            kind,
            {
                "key": one["key"],
                "label": one["label"][:200],
                **{name: one.get(name) for name in REFERENCE[kind]},
                "source_name": one.get("source_name"),
                "source_locator": one.get("source_locator"),
                "source_url": (one.get("source_url") or "").split(" ")[0] or None,
                "description": one.get("note"),
            },
        )


ENTITY_VALUES = (
    "total_assets",
    "total_liabilities",
    "revenue",
    "operating_profit",
    "net_income",
)


def _add_entity_financials(
    bundle: Bundle, one: dict[str, Any], fin: dict[str, Any] | None, first_doc: str | None
) -> None:
    """법인 하나의 한 해 재무. 값의 출처가 법인 목록과 다른 문서면 그 문서를 적는다."""
    if not fin or all(fin.get(name) is None for name in ENTITY_VALUES):
        return
    fy = fin["fiscal_year"]
    bundle.add(
        "entity_financials",
        {
            "key": f"{one['key']}-{fy}",
            "label": f"{one['label']} {fy}",
            "entity": one["key"],
            "fiscal_year": fy,
            "period_kind": "연간",
            "currency": fin.get("currency"),
            "source": one.get("financials_source") or one.get("source") or first_doc,
            "source_page": one.get("financials_page") or one.get("source_page"),
            "value_basis": "공시 원문",
            "note": _note(fin),
            **{name: fin.get(name) for name in ENTITY_VALUES},
        },
    )


def read_company(bundle: Bundle, data: dict[str, Any]) -> None:
    company = data["company"]
    ckey, cname = company["key"], company["label"]
    bundle.companies.add(ckey)
    if company.get("hq_country"):
        bundle.countries.add(company["hq_country"])
    bundle.add(
        "company",
        {
            **{
                k: company.get(k)
                for k in (
                    "key",
                    "label",
                    "legal_name",
                    "company_role",
                    "hq_country",
                    "exchange",
                    "ticker",
                    "fiscal_year_end_month",
                    "reporting_currency",
                    "accounting_standard",
                    "ir_url",
                    "entity_scope",
                    "entity_total",
                    "entity_scope_note",
                )
            },
            "description": data.get("notes"),
        },
    )

    docs = data.get("disclosures", [])
    for one in docs:
        bundle.add(
            "disclosure",
            {
                "company": ckey,
                **{
                    k: one.get(k)
                    for k in (
                        "key",
                        "label",
                        "doc_kind",
                        "fiscal_year",
                        "period_end",
                        "published_on",
                        "doc_language",
                        "source_url",
                    )
                },
            },
        )
    first_doc = docs[0]["key"] if docs else None

    seg_names: dict[str, str] = {}
    for one in data.get("segments", []):
        seg_names[one["key"]] = one["label"]
        bundle.add(
            "segment",
            {
                "company": ckey,
                **{
                    k: one.get(k)
                    for k in (
                        "key",
                        "label",
                        "segment_level",
                        "disclosed_separately",
                        "products",
                        "value_chain_stage",
                        "summary",
                    )
                },
            },
        )
        if one.get("parent_key"):
            bundle.link(
                "segment",
                {
                    "src": one["key"],
                    "relation": "part_of",
                    "dst": one["parent_key"],
                    "dst_type": "segment",
                },
            )

    money = (
        "revenue",
        "cogs",
        "gross_profit",
        "sga",
        "rnd_expense",
        "operating_profit",
        "pretax_income",
        "income_tax",
        "net_income",
        "depreciation_amortization",
        "gov_grants",
        "capex",
        "inventory",
        "ppe",
        "total_assets",
        "total_equity",
    )
    for one in data.get("company_financials", []):
        fy, basis = one["fiscal_year"], one.get("statement_basis") or "연결"
        bundle.add(
            "company_financials",
            {
                "key": f"{ckey}-{fy}{_period(one)[0]}-{'cons' if basis == '연결' else 'sep'}",
                "label": f"{cname} {fy}{_period(one)[1]} {basis}",
                "company": ckey,
                "statement_basis": basis,
                **_fact(one, first_doc),
                **{k: one.get(k) for k in money},
            },
        )

    for one in data.get("segment_financials", []):
        seg, fy = one["segment"], one["fiscal_year"]
        tail, shown = _period(one)
        bundle.add(
            "segment_financials",
            {
                "key": f"{seg}-{fy}{tail}",
                "label": f"{seg_names.get(seg, seg)} {fy}{shown}",
                "segment": seg,
                **_fact(one, first_doc),
                **{
                    k: one.get(k)
                    for k in (
                        "revenue",
                        "intersegment_revenue",
                        "operating_profit",
                        "depreciation_amortization",
                        "capex",
                        "segment_assets",
                    )
                },
            },
        )

    for one in _merged_workforce(data.get("workforce", [])):
        fy, seg, coverage = one["fiscal_year"], one.get("segment"), one["coverage"]
        tail = f"-{seg}" if seg else ""
        bundle.add(
            "workforce",
            {
                "key": f"{ckey}-{fy}{_period(one)[0]}-{COVERAGE_CODE[coverage]}{tail}",
                "label": (
                    f"{seg_names.get(seg, cname) if seg else cname} "
                    f"{fy}{_period(one)[1]} 인력({coverage})"
                ),
                "company": ckey,
                "segment": seg,
                "coverage": coverage,
                **_fact(one, first_doc),
                **{
                    k: one.get(k)
                    for k in (
                        "headcount_total",
                        "headcount_production",
                        "headcount_rnd",
                        "headcount_sales",
                        "headcount_admin",
                        "employee_cost",
                        "avg_pay",
                        "avg_tenure_years",
                    )
                },
            },
        )

    for one in data.get("production", []):
        fy, seg, product = one["fiscal_year"], one.get("segment"), one["product_category"]
        tail = f"-{seg}" if seg else ""
        if one.get(
            "scope_key"
        ):  # 같은 제품 · 연도에 범위가 다른 줄(중국/해외, 사업장별)을 가른다
            tail += "-" + one["scope_key"]
        scope_label = " (" + one["scope_label"] + ")" if one.get("scope_label") else ""
        bundle.add(
            "production",
            {
                "key": f"{ckey}-{fy}{_period(one)[0]}-{product}{tail}",
                "label": f"{cname} {fy}{_period(one)[1]} {product}{scope_label}",
                "company": ckey,
                "segment": seg,
                "product_category": product,
                "disclosed_item": one.get("disclosed_item"),
                "entity": one.get("entity"),
                "volume_unit": one.get("volume_unit") or "기타",
                **_fact(one, first_doc),
                **{
                    k: one.get(k)
                    for k in (
                        "capacity",
                        "output",
                        "utilization_pct",
                        "sales_volume",
                        "inventory_volume",
                        "asp_change_pct",
                    )
                },
            },
        )

    for one in data.get("cost_breakdown", []):
        fy, seg, product = one["fiscal_year"], one.get("segment"), one.get("product_category")
        basis, item = one["cost_basis"], one["cost_item"]
        scope = "-".join(part for part in (product, seg) if part) or "all"
        bundle.add(
            "cost_breakdown",
            {
                "key": (
                    f"{ckey}-{fy}{_period(one)[0]}"
                    f"-{BASIS_CODE[basis]}-{scope}-{ITEM_CODE[item]}"
                ),
                "label": f"{cname} {fy}{_period(one)[1]} {product or '전체'} {item}",
                "company": ckey,
                "segment": seg,
                "product_category": product,
                "cost_basis": basis,
                "cost_item": item,
                **_fact(one, first_doc),
                "amount": one.get("amount"),
                "share_pct": one.get("share_pct"),
            },
        )

    for one in data.get("entities", []):
        if one.get("country"):
            bundle.countries.add(one["country"])
        bundle.add(
            "entity",
            {
                "group_company": ckey,
                "description": one.get("note"),
                **{
                    k: one.get(k)
                    for k in (
                        "key",
                        "label",
                        "local_name",
                        "country",
                        "city",
                        "entity_role",
                        "main_business",
                        "products",
                        "consolidation",
                        "established_on",
                        "address",
                        "place",
                        "place_basis",
                    )
                },
                "unit_kind": one.get("unit_kind") or "법인",
                "source_grade": one.get("source_grade") or "공시",
            },
        )
        evidence = " ".join(
            str(part) for part in (one.get("source"), one.get("source_page")) if part
        )
        bundle.link(
            "company",
            {
                "src": ckey,
                "relation": "owns",
                "dst": one["key"],
                "dst_type": "entity",
                "share_ratio": one.get("share_ratio"),
                "evidence": evidence[:200] or None,
            },
        )
        for seg in one.get("serves_segments") or []:
            bundle.link(
                "entity",
                {
                    "src": one["key"],
                    "relation": "serves_segment",
                    "dst": seg,
                    "evidence": evidence[:200] or None,
                },
            )
        for fin in (one.get("financials"), *(one.get("financials_more") or [])):
            _add_entity_financials(bundle, one, fin, first_doc)

    for one in data.get("entity_changes", []):
        year, coming = one["year"], one["direction"] == "편입"
        mark = f"{zlib.crc32(one['name'].encode()):08x}"
        bundle.add(
            "entity_change",
            {
                "key": f"{ckey}-{year}-{'in' if coming else 'out'}-{mark}",
                "label": f"{one['name']} {year} {one['direction']}"[:200],
                "company": ckey,
                "change_year": year,
                "period_end": f"{year}-12-31",
                "direction": one["direction"],
                "change_kind": one.get("kind"),
                "entity_name": one["name"],
                "entity": one.get("entity"),
                "region": one.get("region"),
                "source": one.get("source") or first_doc,
                "source_page": one.get("source_page"),
            },
        )

    for one in data.get("supplies", []):
        for end, label in (("from", "from_label"), ("to", "to_label")):
            if one.get(label):
                bundle.objects.setdefault("_extra_company", []).append(
                    {"key": one[end], "label": one[label]}
                )
        bundle.link(
            "company",
            {
                "src": one["from"],
                "relation": "supplies",
                "dst": one["to"],
                "dst_type": "company",
                "supply_mode": one.get("supply_mode"),
                "item": one.get("item"),
                "revenue_share_pct": one.get("revenue_share_pct"),
                "basis_year": one.get("basis_year"),
                "evidence": (one.get("evidence") or "")[:200] or None,
            },
        )


def _annual(rows: list[dict[str, Any]], year: int) -> list[dict[str, Any]]:
    return [
        r
        for r in rows
        if r.get("fiscal_year") == year and r.get("period_kind", "연간") == "연간"
    ]


def _ratio(
    top: float | None, bottom: float | None, times: float = 1.0, digits: int = 2
) -> float | None:
    if top is None or not bottom:
        return None
    return round(top / bottom * times, digits)


def read_efficiency(bundle: Bundle, folder: Path) -> None:
    """부가가치 효율 — 공시 실적에서 만드는 파생 기록.

    부가가치 = 영업이익 + 인건비 + 감가상각 · 상각. 인건비 · 인원은 「연결 전체」 범위의 줄만
    쓴다(본사 인원으로 연결 손익을 나누지 않는다)."""
    fx: dict[tuple[str, int], float] = {}
    fx_path = folder / "fx.json"
    if fx_path.exists():
        for one in json.loads(fx_path.read_text(encoding="utf-8")).get("rates", []):
            if one.get("avg_per_usd"):
                fx[(one["currency"], one["rate_year"])] = one["avg_per_usd"]
    targets: set[str] = set()  # 비교 과제에 세운 사업부문 — 공시가 없어도 빈 줄을 둔다
    seed_path = folder / "seed.json"
    if seed_path.exists():
        for bench in json.loads(seed_path.read_text(encoding="utf-8")).get("benchmarks", []):
            targets.update(
                side["dst"]
                for side in bench.get("sides", [])
                if side.get("dst_type") == "segment"
            )

    for path in sorted(folder.glob("*.json")):
        if path.name in ("seed.json", "fx.json") or path.name.startswith(("stats_", "ref_")):
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        company = data["company"]
        ckey, cname = company["key"], company["label"]
        years = sorted(
            {
                r["fiscal_year"]
                for r in data.get("company_financials", [])
                if r.get("period_kind", "연간") == "연간"
            }
        )
        seg_names = {one["key"]: one["label"] for one in data.get("segments", [])}
        for fy in years:
            fin = _annual(data.get("company_financials", []), fy)[0]
            staff = [
                w
                for w in _annual(data.get("workforce", []), fy)
                if not w.get("segment") and w.get("coverage") == "연결 전체"
            ]
            scopes: list[tuple[str | None, dict[str, Any], float | None, float | None]] = [
                (
                    None,
                    fin,
                    next(
                        (
                            w["employee_cost"]
                            for w in staff
                            if w.get("employee_cost") is not None
                        ),
                        None,
                    ),
                    next(
                        (
                            w["headcount_total"]
                            for w in staff
                            if w.get("headcount_total") is not None
                        ),
                        None,
                    ),
                )
            ]
            for seg in sorted(targets & set(seg_names)):
                rows = [
                    r
                    for r in _annual(data.get("segment_financials", []), fy)
                    if r.get("segment") == seg
                ]
                seg_staff = [
                    w
                    for w in _annual(data.get("workforce", []), fy)
                    if w.get("segment") == seg
                ]
                # 사업부문의 인원은 본사 소속만 공시되는 경우가 많아 싣지 않는다
                scopes.append(
                    (
                        seg,
                        rows[0] if rows else {},
                        next(
                            (
                                w["employee_cost"]
                                for w in seg_staff
                                if w.get("employee_cost") is not None
                            ),
                            None,
                        ),
                        None,
                    )
                )
            for seg, row, pay, heads in scopes:
                currency = row.get("currency") or fin.get("currency")
                revenue, profit = row.get("revenue"), row.get("operating_profit")
                wear = row.get("depreciation_amortization")
                plant = row.get("ppe") if seg is None else None
                added = None if None in (profit, pay, wear) else profit + pay + wear
                rate = 1.0 if currency == "USD" else fx.get((currency, fy))
                added_usd = None if added is None or not rate else added / rate
                missing = [
                    name
                    for name, value in (
                        ("매출", revenue),
                        ("영업이익", profit),
                        ("인건비", pay),
                        ("감가상각", wear),
                        ("유형자산", plant),
                        ("연결 인원", heads),
                    )
                    if value is None
                ]
                status = (
                    "계산됨" if not missing else ("미공시" if added is None else "일부 미공시")
                )
                scope_name = seg_names.get(seg, "") if seg else "연결"
                bundle.add(
                    "efficiency",
                    {
                        "key": f"{seg or ckey}-{fy}-eff",
                        "label": f"{cname} {scope_name} {fy} 부가가치 효율"[:200],
                        "company": ckey,
                        "segment": seg,
                        "fiscal_year": fy,
                        "period_end": row.get("period_end") or fin.get("period_end"),
                        "calc_status": status,
                        "missing": " · ".join(missing) or None,
                        "currency": currency,
                        "revenue": None if revenue is None else round(revenue, 1),
                        "operating_profit": None if profit is None else round(profit, 1),
                        "employee_cost": None if pay is None else round(pay, 1),
                        "depreciation": None if wear is None else round(wear, 1),
                        "value_added": None if added is None else round(added, 1),
                        "ppe": None if plant is None else round(plant, 1),
                        "headcount": heads,
                        "value_added_usd_m": None
                        if added_usd is None
                        else round(added_usd, 1),
                        "va_ratio_pct": _ratio(added, revenue, 100),
                        "labour_share_pct": _ratio(pay, added, 100),
                        "depreciation_share_pct": _ratio(wear, added, 100),
                        "profit_share_pct": _ratio(profit, added, 100),
                        "va_per_ppe": _ratio(added, plant),
                        "va_per_head_usd_k": _ratio(added_usd, heads, 1000, 1),
                        "basis": (
                            "부가가치 = 영업이익 + 인건비 + 감가상각 · 상각 "
                            "(공시값으로 계산). "
                            "인건비 · 인원은 연결 전체 범위의 공시만 쓴다. "
                            "환산은 그 해 평균 환율. "
                            + (
                                "사업부문 줄 — 부문별 인건비 · 인원이 공시되지 않으면 비운다."
                                if seg
                                else "기업 연결 전체 — 여러 사업이 섞여 있다."
                            )
                        ),
                    },
                )


ORDER = (
    "country",
    "city",
    "product_category",
    "company",
    "segment",
    "disclosure",
    "entity",
    "entity_change",
    "benchmark",
    "fx_rate",
    "market_stat",
    "company_financials",
    "segment_financials",
    "entity_financials",
    "workforce",
    "production",
    "cost_breakdown",
    "efficiency",
    *(kind for kind in REFERENCE if kind != "city"),
)
LINK_ORDER = ("product_category", "segment", "company", "entity", "benchmark")


def run(folder: Path, apply: bool, only: set[str] | None = None) -> int:
    """`only` 를 주면 그 유형의 객체와 그 유형에서 나가는 관계만 다룬다.

    가리키는 상대는 이미 DB 에 있어야 한다. 점검을 나눠 동시에 돌리거나, 새로 더한
    유형 하나만 넣을 때 쓴다."""
    bundle = Bundle()
    customs = {
        one["country"]
        for path in folder.glob("stats_*.json")
        for one in json.loads(path.read_text(encoding="utf-8")).get("stats", [])
        if one.get("scope_key") == "kcs"
    }
    for path in sorted(folder.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if path.name == "seed.json":
            read_seed(bundle, data)
        elif path.name == "fx.json":
            read_fx(bundle, data)
        elif path.name.startswith("ref_"):
            read_reference(bundle, data)
        elif path.name.startswith("stats_"):
            read_stats(bundle, data, customs)
        else:
            read_company(bundle, data)
    read_efficiency(bundle, folder)
    for one in bundle.objects.pop("_extra_company", []):
        if one["key"] not in bundle.companies:
            bundle.companies.add(one["key"])
            bundle.add("company", one)
    for iso in sorted(bundle.countries):
        name, region = COUNTRIES.get(iso, (iso, "기타"))
        bundle.add("country", {"key": iso, "label": name, "region": region})

    if only is not None:
        unknown = only - set(ORDER)
        if unknown:
            print(f"모르는 유형: {', '.join(sorted(unknown))}")
            return 1
        bundle.objects = {k: v for k, v in bundle.objects.items() if k in only}
        bundle.relations = {k: v for k, v in bundle.relations.items() if k in only}

    db = SessionLocal()
    failed = False
    try:
        user = db.scalar(
            select(User).where(User.is_system_admin.is_(True)).order_by(User.created_at)
        )
        if user is None:
            print("시스템 관리자 계정이 없습니다 — seed_install.py 를 먼저 돌리세요.")
            return 1
        types = {row.slug: row for row in db.scalars(select(ObjectType))}

        def report(what: str, slug: str, plan: bulk.Plan) -> None:
            nonlocal failed
            counts = {k: v for k, v in plan.counts.items() if v}
            print(f"{what:4} {slug:20} {counts}")
            for message in plan.errors:
                failed = True
                print(f"     ! {message}")
            for row in plan.rows:
                if row.action == "error":
                    failed = True
                    print(f"     ! {row.row}행 {row.key or row.label}: {row.message}")

        # 객체는 차례대로 넣어야 뒤의 타입이 앞의 것을 가리킨다 — 계획만 볼 때도 넣어 보고
        # 되돌린다.
        for slug in ORDER:
            rows = bundle.objects.get(slug)
            if rows:
                report(
                    "객체",
                    slug,
                    bulk.apply_objects(
                        db, user, types[slug], rows, owner_workspace_id=None, commit=False
                    ),
                )
                if failed:
                    break
        if not failed:
            db.flush()
            for slug in LINK_ORDER:
                rows = bundle.relations.get(slug)
                if rows:
                    report("관계", slug, bulk.plan_relations(db, user, types[slug], rows))
        if failed or not apply:
            db.rollback()
            print(
                "오류가 있어 아무것도 넣지 않았습니다."
                if failed
                else "계획만 봤습니다 — 넣으려면 --apply"
            )
            return 1 if failed else 0
        db.commit()
        for slug in LINK_ORDER:
            rows = bundle.relations.get(slug)
            if rows:
                plan = bulk.apply_relations(db, user, types[slug], rows)
                if not plan.ok:
                    report("관계", slug, plan)
        print("넣었습니다." if not failed else "객체는 넣었고 관계 일부가 실패했습니다.")
        return 1 if failed else 0
    finally:
        db.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="공시 자료 묶음을 온톨로지에 넣는다")
    parser.add_argument("folder", type=Path)
    parser.add_argument("--apply", action="store_true", help="넣는다(없으면 계획만)")
    parser.add_argument("--only", default="", help="쉼표로 나눈 유형 slug — 그 유형만")
    args = parser.parse_args()
    only = {one.strip() for one in args.only.split(",") if one.strip()}
    return run(args.folder, args.apply, only or None)


if __name__ == "__main__":
    sys.exit(main())
