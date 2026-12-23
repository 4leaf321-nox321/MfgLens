"""제조 경쟁력 세 층의 지표를 플랫폼 지표로 정의하고 계산한다.

다시 돌리면 정의를 맞추고 다시 센다.

1층 결과(res_*)  가동률 · 부문 이익률 · 수출 증감 — 시장에서 이기고 있는가
2층 효율(eff_*)  부가가치로 보는 사람 · 설비의 효율
3층 가격(prc_*)  같은 품목코드의 수출 단가

cd backend && .venv/bin/python scripts/define_metrics.py [--apply]
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

import app.all_models  # noqa: F401
from app.database import SessionLocal
from app.modules.accounts.models import User
from app.modules.metrics import schemas, services
from app.modules.metrics.models import MetricDef

TIME = {"address": "properties.period_end", "grain": "year"}
DIMS = [{"name": "company", "address": "properties.company"}]
ONLY_COMPANY = [{"field": "segment", "op": "empty", "value": ""}]


def total(field: str) -> dict:
    return {
        "measure": "sum",
        "measure_field": f"properties.{field}",
        "time": TIME,
        "dimensions": DIMS,
        "filters": ONLY_COMPANY,
    }


def ratio(field: str, over: str, per: float = 1) -> dict:
    return {
        **total(field),
        "denominator": {"metric": over, "on": ["company"], "time": "period", "per": per},
    }


def where(field: str, op: str = "notempty", value: str = "") -> dict:
    return {"field": field, "op": op, "value": value}


def spec(
    field: str,
    dims: tuple[str, ...],
    filters: list[dict],
    grain: str = "year",
    over: str | None = None,
    per: float = 1,
    measure: str = "sum",
) -> dict:
    out = {
        "measure": measure,
        "measure_field": f"properties.{field}",
        "time": {"address": "properties.period_end", "grain": grain},
        "dimensions": [{"name": one, "address": f"properties.{one}"} for one in dims],
        "filters": filters,
    }
    if over:
        out["denominator"] = {"metric": over, "on": list(dims), "time": "period", "per": per}
    return out


YEAR, QUARTER = where("period_kind", "eq", "연간"), where("period_kind", "eq", "분기")
MADE = ("company", "segment", "product_category")
#: 공장 하나의 줄(`entity`)은 뺀다 — 회사 전체의 제품별 줄과 두 번 세게 된다.
MADE_ROWS = [
    YEAR,
    where("volume_unit", "eq", "천 대"),
    where("capacity"),
    where("output"),
    where("entity", "empty"),
]
SEG, SEG_ROWS = ("segment",), [where("operating_profit"), where("revenue")]
CO = ("company",)


def group(top: str, bottom: str) -> list[dict]:
    """연간 연결 손익에서 두 칸이 모두 있는 줄만 — 분자와 분모가 같은 줄에서 나오게."""
    return [YEAR, where("statement_basis", "eq", "연결"), where(top), where(bottom)]


def pair(slug: str, label: str, about: str, top: str, bottom: str, per: float) -> list[tuple]:
    rows = group(top, bottom)
    return [
        (
            "company_financials",
            f"{slug}_base",
            f"{label} — 분모",
            f"{label} 의 분모(보고 통화 백만).",
            spec(bottom, CO, rows),
        ),
        (
            "company_financials",
            slug,
            label,
            about,
            spec(top, CO, rows, over=f"{slug}_base", per=per),
        ),
    ]


TRADE = ("country", "product_category", "hs_code")
EXPORT = where("measure", "eq", "수출")
BY_UNIT, BY_KG = [EXPORT, where("usd_per_unit")], [EXPORT, where("usd_per_kg")]


def factor(slug: str, label: str, about: str, item: str, field: str, **more: object) -> tuple:
    """나라별 생산요소 — 나라 · 항목 · 연도마다 하나인 「대표」 계열만."""
    rows = [where("indicator", "eq", item), where("series_kind", "eq", "대표"), where(field)]
    return ("country_indicator", slug, label, about, spec(field, ("country",), rows, **more))


def plant(slug: str, label: str, about: str, field: str, **more: object) -> tuple:
    """공장별 원가 구성 — 비용을 성격별로 낸 생산법인만."""
    rows = [where("material_cost"), where(field)]
    return ("plant_account", slug, label, about, spec(field, ("site_name",), rows, **more))


def plant_share(slug: str, label: str, about: str, field: str) -> tuple:
    return plant(slug, label, about, field, over="plt_cost_base", per=100)


METRICS = [
    # 1층 — 결과
    (
        "production",
        "res_capacity",
        "생산능력 (천 대)",
        "생산능력과 생산실적이 함께 공시된 줄만. 가동률의 분모.",
        spec("capacity", MADE, MADE_ROWS),
    ),
    (
        "production",
        "res_utilization",
        "가동률 (%)",
        "생산실적 ÷ 생산능력. 100 을 넘으면 정한 능력보다 더 돌린 것이다.",
        spec("output", MADE, MADE_ROWS, over="res_capacity", per=100),
    ),
    (
        "segment_financials",
        "res_seg_revenue",
        "부문 매출 (연간, 보고 통화 백만)",
        "부문 영업이익률의 분모.",
        spec("revenue", SEG, [YEAR, *SEG_ROWS]),
    ),
    (
        "segment_financials",
        "res_seg_margin",
        "부문 영업이익률 (연간, %)",
        "부문 영업이익 ÷ 부문 매출. 부문 이익의 정의는 회사마다 다르니 수준보다 추이를 본다.",
        spec("operating_profit", SEG, [YEAR, *SEG_ROWS], over="res_seg_revenue", per=100),
    ),
    (
        "segment_financials",
        "res_seg_revenue_q",
        "부문 매출 (분기, 보고 통화 백만)",
        "분기 이익률의 분모.",
        spec("revenue", SEG, [QUARTER, *SEG_ROWS], grain="quarter"),
    ),
    (
        "segment_financials",
        "res_seg_margin_q",
        "부문 영업이익률 (분기, %)",
        "분기 부문 영업이익 ÷ 분기 부문 매출.",
        spec(
            "operating_profit",
            SEG,
            [QUARTER, *SEG_ROWS],
            grain="quarter",
            over="res_seg_revenue_q",
            per=100,
        ),
    ),
    (
        "market_stat",
        "res_export_yoy",
        "수출액 전년 대비 (%)",
        "국가 · 품목코드마다. 그 나라 전체의 수출이며 한 회사의 것이 아니다.",
        spec("value_yoy_pct", TRADE, [EXPORT, where("value_yoy_pct")], measure="avg"),
    ),
    # 재무로 보는 제조 운영 — 기업 연결 전체라 여러 사업이 섞여 있다
    *pair(
        "fin_inventory_days",
        "재고일수 (일)",
        "기말 재고 ÷ (매출원가 ÷ 365). 짧을수록 빨리 돈다.",
        "inventory",
        "cogs",
        365,
    ),
    *pair(
        "fin_capex_dep",
        "설비투자 ÷ 감가상각 (%)",
        "100 아래면 닳는 만큼 새로 채우지 않는 것이다.",
        "capex",
        "depreciation_amortization",
        100,
    ),
    *pair(
        "fin_capex_rev",
        "설비투자 ÷ 매출 (%)",
        "설비에 얼마나 쓰는가.",
        "capex",
        "revenue",
        100,
    ),
    *pair(
        "fin_gross_margin",
        "매출총이익률 (%)",
        "매출총이익 ÷ 매출. 원가에 넣는 범위가 회사마다 다르다.",
        "gross_profit",
        "revenue",
        100,
    ),
    *pair("fin_sga", "판관비율 (%)", "판매비와 관리비 ÷ 매출.", "sga", "revenue", 100),
    *pair("fin_rnd", "연구개발비율 (%)", "연구개발비 ÷ 매출.", "rnd_expense", "revenue", 100),
    *pair(
        "fin_grants",
        "정부보조금 ÷ 매출 (%)",
        "손익에 잡힌 보조금만. 토지 · 금리 혜택은 드러나지 않는다.",
        "gov_grants",
        "revenue",
        100,
    ),
    # 품질 · 품종 · 제품 구성 — 미국 공공 자료
    (
        "recall",
        "qual_recall_units",
        "미국 리콜 대수",
        "공고가 겹치는 줄은 한 번만 센다. 판매 대수가 공개되지 않아 리콜률이 아니다.",
        {
            **spec(
                "units_us",
                ("company", "product_category"),
                [where("company"), where("count_in_total", "eq", "true")],
            ),
            "time": {"address": "properties.recall_date", "grain": "year"},
        },
    ),
    (
        "model_count",
        "mix_spec_count",
        "미국 인증 규격 수",
        "형태 · 용량 · 전력이 같은 모델을 하나로 센 수. 에너지스타 인증 모델만.",
        spec(
            "spec_count",
            ("company", "product_category"),
            [where("company"), where("product_form", "empty"), where("spec_count")],
        ),
    ),
    (
        "model_count",
        "mix_std_cost",
        "미국 라인업 표준원가 (USD)",
        "제품 크기 · 형태만으로 정해지는 업계 표준 원가의 규격 평균. "
        "그 회사의 실제 원가가 아니다.",
        spec(
            "std_cost_mean_usd",
            ("company", "product_category"),
            [where("company"), where("std_cost_mean_usd")],
            measure="avg",
        ),
    ),
    # 생산요소 — 어느 나라에서 만드느냐가 정하는 값
    factor(
        "fac_productivity",
        "제조업 1인당 부가가치 (USD)",
        "제조업 부가가치 ÷ 취업자. 업종 구성이 섞인 나라 평균이다.",
        "제조업 노동생산성",
        "value_usd_fx",
    ),
    factor(
        "fac_wage_month",
        "제조업 월평균 임금 (USD)",
        "연평균 환율 환산. 중국은 비사영단위, 인도 · 인도네시아 · 멕시코 · 튀르키예는 "
        "가구조사라 공장 임금보다 낮을 수 있다.",
        "제조업 월평균 임금",
        "value_usd_fx",
    ),
    factor(
        "fac_wage_share",
        "임금 ÷ 1인당 부가가치 (%)",
        "연간 임금(월평균의 12배) ÷ 제조업 1인당 부가가치. "
        "임금이 생산성에 견주어 비싼지를 본다.",
        "제조업 월평균 임금",
        "value_usd_fx",
        over="fac_productivity",
        per=1200,
    ),
    factor(
        "fac_labor_cost",
        "제조업 시간당 노동비용 (USD)",
        "임금에 사회보험 · 퇴직급여를 더한 값. 중국 · 베트남 · 인도 · 인도네시아는 없다.",
        "제조업 시간당 노동비용",
        "value_usd_fx",
    ),
    factor(
        "fac_hours",
        "제조업 주당 근로시간",
        "실제로 일한 시간. 조사 방식이 나라마다 다르다.",
        "제조업 주당 근로시간",
        "value",
    ),
    factor(
        "fac_power",
        "산업용 전기요금 (USD/kWh)",
        "세금 · 전압 · 기본요금 기준이 나라마다 달라 큰 차이만 읽는다.",
        "산업용 전기요금",
        "value_usd_fx",
    ),
    factor(
        "fac_robot",
        "제조업 로봇밀도 (대/1만 명)",
        "제조업 종사자 1만 명당 산업용 로봇. 자동차 · 전자 비중이 큰 나라가 높다. "
        "중국은 고용 통계가 바뀐 2024년부터만 싣는다.",
        "제조업 로봇밀도",
        "value",
    ),
    # 공장 — 생산법인의 등록 재무제표로 보는 원가 구성
    plant("plt_cost_base", "공장 영업비용 — 분모", "공장 비중 지표의 분모.", "total_cost"),
    plant_share(
        "plt_nonmaterial",
        "공장 재료 외 비용 비중 (%)",
        "인건비 · 감가상각 · 외부 용역 · 기타. 공장과 조직이 바꿀 수 있는 몫이다.",
        "nonmaterial_cost",
    ),
    plant_share(
        "plt_labor",
        "공장 인건비 비중 (%)",
        "직접 고용한 인원의 급여와 사회보험. 파견 비용은 외부 용역에 들 수 있다.",
        "labor_cost",
    ),
    plant_share(
        "plt_depreciation",
        "공장 감가상각 비중 (%)",
        "물량이 줄면 오른다.",
        "depreciation",
    ),
    (
        "plant_account",
        "plt_units_per_head",
        "공장 1인당 생산 대수",
        "직원과 파견 인력을 모두 아는 해만. 제품 크기와 작업 범위가 다르면 견줄 수 없다.",
        spec("units_per_head", ("site_name",), [where("units_per_head")], measure="avg"),
    ),
    # 3층 — 가격
    (
        "tariff_total",
        "prc_us_tariff",
        "미국 합계 관세율 (%)",
        "원산지별로 겹친 관세의 합, HS 코드 단순 평균. 특혜는 적용, 금속 중량은 15% 이상으로 "
        "본다. 반덤핑은 뺐다. 2025년 가전은 금속 함량에 따라 달라 비어 있다.",
        {
            **spec(
                "total_rate_pct",
                ("origin", "product_category"),
                [
                    where("total_rate_pct"),
                    where("preference", "ne", "특혜 미적용"),
                    where("metal_case", "ne", "15% 미만"),
                ],
                measure="avg",
            ),
            "time": {"address": "properties.as_of", "grain": "month"},
        },
    ),
    (
        "market_stat",
        "prc_export_qty",
        "수출 수량 (천 대, 단가 계산분)",
        "대당 단가의 분모 — 신고 수량이 믿을 만한 줄만.",
        spec("quantity", TRADE, BY_UNIT),
    ),
    (
        "market_stat",
        "prc_export_unit",
        "수출 대당 단가 (USD)",
        "수출액 ÷ 수량. 원가가 아니라 가격이고, 크기 · 사양 차이가 그대로 들어 있다.",
        spec("value_usd_m", TRADE, BY_UNIT, over="prc_export_qty", per=1000),
    ),
    (
        "market_stat",
        "prc_export_weight",
        "수출 중량 (톤, 단가 계산분)",
        "kg당 단가의 분모 — 신고 중량이 있는 줄만.",
        spec("net_weight_t", TRADE, BY_KG),
    ),
    (
        "market_stat",
        "prc_export_kg",
        "수출 kg당 단가 (USD)",
        "수출액 ÷ 순중량. 크기 차이를 덜 탄다.",
        spec("value_usd_m", TRADE, BY_KG, over="prc_export_weight", per=1000),
    ),
    # 2층 — 효율
    (
        "efficiency",
        "eff_value_added",
        "부가가치 (보고 통화, 백만)",
        "영업이익 + 인건비 + 감가상각 · 상각. 통화가 회사마다 달라 회사끼리 더하지 않는다 — "
        "비율 지표의 분모로 쓴다.",
        total("value_added"),
    ),
    (
        "efficiency",
        "eff_ppe",
        "유형자산 (보고 통화, 백만)",
        "부가가치 ÷ 유형자산의 분모.",
        total("ppe"),
    ),
    (
        "efficiency",
        "eff_headcount",
        "연결 인원",
        "연결 전체 인원이 공시된 회사만.",
        total("headcount"),
    ),
    (
        "efficiency",
        "eff_revenue",
        "매출 (보고 통화, 백만)",
        "부가가치율의 분모.",
        total("revenue"),
    ),
    (
        "efficiency",
        "eff_labour_share",
        "인건비 ÷ 부가가치 (%)",
        "보탠 가치 100 에 인건비가 얼마 드는가. 낮을수록 사람을 덜 쓰고 같은 가치를 만든다.",
        ratio("employee_cost", "eff_value_added", 100),
    ),
    (
        "efficiency",
        "eff_va_per_ppe",
        "부가가치 ÷ 유형자산 (배)",
        "설비 1 이 가치를 얼마 만드는가.",
        ratio("value_added", "eff_ppe"),
    ),
    (
        "efficiency",
        "eff_va_per_head",
        "인당 부가가치 (천 USD)",
        "그 해 평균 환율로 환산한 부가가치 ÷ 연결 인원.",
        ratio("value_added_usd_m", "eff_headcount", 1000),
    ),
    (
        "efficiency",
        "eff_va_ratio",
        "부가가치율 (%)",
        "부가가치 ÷ 매출 — 사 온 재료를 뺀 몫이 매출의 얼마인가.",
        ratio("value_added", "eff_revenue", 100),
    ),
]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    db = SessionLocal()
    failed = False
    try:
        user = db.scalar(
            select(User).where(User.is_system_admin.is_(True)).order_by(User.created_at)
        )
        for source, slug, label, description, one_spec in METRICS:
            found = services.plan(
                db, schemas.PlanIn(slug=slug, source_type_slug=source, spec=one_spec)
            )
            errors = [str(one) for one in (found.errors or [])]
            print(
                slug,
                "ok" if found.ok else "거절",
                errors or "",
                [str(w) for w in (found.warnings or [])][:2],
            )
            if not found.ok:
                failed = True
                if not args.apply:
                    continue
                break
            if not args.apply:
                continue
            payload = schemas.MetricIn(
                slug=slug,
                label=label,
                description=description,
                source_type_slug=source,
                spec=one_spec,
                interval_hours=24,
            )
            existing = db.scalar(select(MetricDef).where(MetricDef.slug == slug))
            if existing is None:
                services.create(db, user, payload)
            else:
                services.update(
                    db,
                    user,
                    existing,
                    schemas.MetricPatch(
                        label=label, description=description, spec=payload.spec
                    ),
                )
            db.commit()  # 분모가 되는 지표가 먼저 저장돼 있어야 다음 계획이 선다
        if args.apply and not failed:
            done = services.run_recompute(
                db, [one[1] for one in METRICS], job_id=None, progress=lambda *_: None
            )
            for run in done.get("runs", []):
                print(
                    "  계산",
                    run.get("slug"),
                    run.get("status"),
                    run.get("cells", ""),
                    run.get("error", ""),
                )
    finally:
        db.close()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
