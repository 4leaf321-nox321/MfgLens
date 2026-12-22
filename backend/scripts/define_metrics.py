"""제조 경쟁력 세 층의 지표를 플랫폼 지표로 정의하고 계산한다. 다시 돌리면 정의를 맞추고 다시 센다.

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

from sqlalchemy import select  # noqa: E402

import app.all_models  # noqa: E402,F401
from app.database import SessionLocal  # noqa: E402
from app.modules.accounts.models import User  # noqa: E402
from app.modules.metrics import schemas, services  # noqa: E402
from app.modules.metrics.models import MetricDef  # noqa: E402

TIME = {"address": "properties.period_end", "grain": "year"}
DIMS = [{"name": "company", "address": "properties.company"}]
ONLY_COMPANY = [{"field": "segment", "op": "empty", "value": ""}]


def total(field: str) -> dict:
    return {"measure": "sum", "measure_field": f"properties.{field}", "time": TIME, "dimensions": DIMS,
            "filters": ONLY_COMPANY}


def ratio(field: str, over: str, per: float = 1) -> dict:
    return {**total(field), "denominator": {"metric": over, "on": ["company"], "time": "period", "per": per}}


def where(field: str, op: str = "notempty", value: str = "") -> dict:
    return {"field": field, "op": op, "value": value}


def spec(field: str, dims: tuple[str, ...], filters: list[dict], grain: str = "year",
         over: str | None = None, per: float = 1, measure: str = "sum") -> dict:
    out = {"measure": measure, "measure_field": f"properties.{field}",
           "time": {"address": "properties.period_end", "grain": grain},
           "dimensions": [{"name": one, "address": f"properties.{one}"} for one in dims], "filters": filters}
    if over:
        out["denominator"] = {"metric": over, "on": list(dims), "time": "period", "per": per}
    return out


YEAR, QUARTER = where("period_kind", "eq", "연간"), where("period_kind", "eq", "분기")
MADE = ("company", "segment", "product_category")
MADE_ROWS = [YEAR, where("volume_unit", "eq", "천 대"), where("capacity"), where("output")]
SEG, SEG_ROWS = ("segment",), [where("operating_profit"), where("revenue")]
TRADE = ("country", "product_category", "hs_code")
EXPORT = where("measure", "eq", "수출")
BY_UNIT, BY_KG = [EXPORT, where("usd_per_unit")], [EXPORT, where("usd_per_kg")]

METRICS = [
    # 1층 — 결과
    ("production", "res_capacity", "생산능력 (천 대)", "생산능력과 생산실적이 함께 공시된 줄만. 가동률의 분모.",
     spec("capacity", MADE, MADE_ROWS)),
    ("production", "res_utilization", "가동률 (%)", "생산실적 ÷ 생산능력. 100 을 넘으면 정한 능력보다 더 돌린 것이다.",
     spec("output", MADE, MADE_ROWS, over="res_capacity", per=100)),
    ("segment_financials", "res_seg_revenue", "부문 매출 (연간, 보고 통화 백만)", "부문 영업이익률의 분모.",
     spec("revenue", SEG, [YEAR, *SEG_ROWS])),
    ("segment_financials", "res_seg_margin", "부문 영업이익률 (연간, %)", "부문 영업이익 ÷ 부문 매출. 부문 이익의 정의는 회사마다 다르니 수준보다 추이를 본다.",
     spec("operating_profit", SEG, [YEAR, *SEG_ROWS], over="res_seg_revenue", per=100)),
    ("segment_financials", "res_seg_revenue_q", "부문 매출 (분기, 보고 통화 백만)", "분기 이익률의 분모.",
     spec("revenue", SEG, [QUARTER, *SEG_ROWS], grain="quarter")),
    ("segment_financials", "res_seg_margin_q", "부문 영업이익률 (분기, %)", "분기 부문 영업이익 ÷ 분기 부문 매출.",
     spec("operating_profit", SEG, [QUARTER, *SEG_ROWS], grain="quarter", over="res_seg_revenue_q", per=100)),
    ("market_stat", "res_export_yoy", "수출액 전년 대비 (%)", "국가 · 품목코드마다. 그 나라 전체의 수출이며 한 회사의 것이 아니다.",
     spec("value_yoy_pct", TRADE, [EXPORT, where("value_yoy_pct")], measure="avg")),
    # 3층 — 가격
    ("market_stat", "prc_export_qty", "수출 수량 (천 대, 단가 계산분)", "대당 단가의 분모 — 신고 수량이 믿을 만한 줄만.",
     spec("quantity", TRADE, BY_UNIT)),
    ("market_stat", "prc_export_unit", "수출 대당 단가 (USD)", "수출액 ÷ 수량. 원가가 아니라 가격이고, 크기 · 사양 차이가 그대로 들어 있다.",
     spec("value_usd_m", TRADE, BY_UNIT, over="prc_export_qty", per=1000)),
    ("market_stat", "prc_export_weight", "수출 중량 (톤, 단가 계산분)", "kg당 단가의 분모 — 신고 중량이 있는 줄만.",
     spec("net_weight_t", TRADE, BY_KG)),
    ("market_stat", "prc_export_kg", "수출 kg당 단가 (USD)", "수출액 ÷ 순중량. 크기 차이를 덜 탄다.",
     spec("value_usd_m", TRADE, BY_KG, over="prc_export_weight", per=1000)),
    # 2층 — 효율
    ("efficiency", "eff_value_added", "부가가치 (보고 통화, 백만)",
     "영업이익 + 인건비 + 감가상각 · 상각. 통화가 회사마다 달라 회사끼리 더하지 않는다 — 비율 지표의 분모로 쓴다.",
     total("value_added")),
    ("efficiency", "eff_ppe", "유형자산 (보고 통화, 백만)", "부가가치 ÷ 유형자산의 분모.", total("ppe")),
    ("efficiency", "eff_headcount", "연결 인원", "연결 전체 인원이 공시된 회사만.", total("headcount")),
    ("efficiency", "eff_revenue", "매출 (보고 통화, 백만)", "부가가치율의 분모.", total("revenue")),
    ("efficiency", "eff_labour_share", "인건비 ÷ 부가가치 (%)",
     "보탠 가치 100 에 인건비가 얼마 드는가. 낮을수록 사람을 덜 쓰고 같은 가치를 만든다.",
     ratio("employee_cost", "eff_value_added", 100)),
    ("efficiency", "eff_va_per_ppe", "부가가치 ÷ 유형자산 (배)", "설비 1 이 가치를 얼마 만드는가.",
     ratio("value_added", "eff_ppe")),
    ("efficiency", "eff_va_per_head", "인당 부가가치 (천 USD)", "그 해 평균 환율로 환산한 부가가치 ÷ 연결 인원.",
     ratio("value_added_usd_m", "eff_headcount", 1000)),
    ("efficiency", "eff_va_ratio", "부가가치율 (%)", "부가가치 ÷ 매출 — 사 온 재료를 뺀 몫이 매출의 얼마인가.",
     ratio("value_added", "eff_revenue", 100)),
]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    db = SessionLocal()
    failed = False
    try:
        user = db.scalar(select(User).where(User.is_system_admin.is_(True)).order_by(User.created_at))
        for source, slug, label, description, one_spec in METRICS:
            found = services.plan(db, schemas.PlanIn(slug=slug, source_type_slug=source, spec=one_spec))
            errors = [str(one) for one in (found.errors or [])]
            print(slug, "ok" if found.ok else "거절", errors or "", [str(w) for w in (found.warnings or [])][:2])
            if not found.ok:
                failed = True
                if not args.apply:
                    continue
                break
            if not args.apply:
                continue
            payload = schemas.MetricIn(slug=slug, label=label, description=description,
                                       source_type_slug=source, spec=one_spec, interval_hours=24)
            existing = db.scalar(select(MetricDef).where(MetricDef.slug == slug))
            if existing is None:
                services.create(db, user, payload)
            else:
                services.update(db, user, existing, schemas.MetricPatch(
                    label=label, description=description, spec=payload.spec))
            db.commit()  # 분모가 되는 지표가 먼저 저장돼 있어야 다음 계획이 선다
        if args.apply and not failed:
            done = services.run_recompute(db, [one[1] for one in METRICS], job_id=None,
                                          progress=lambda *_: None)
            for run in done.get("runs", []):
                print("  계산", run.get("slug"), run.get("status"), run.get("cells", ""), run.get("error", ""))
    finally:
        db.close()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
