"""부가가치 효율 지표를 플랫폼 지표로 정의하고 계산한다. 다시 돌리면 정의를 맞추고 다시 센다.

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

SOURCE = "efficiency"
TIME = {"address": "properties.period_end", "grain": "year"}
DIMS = [{"name": "company", "address": "properties.company"}]
ONLY_COMPANY = [{"field": "segment", "op": "empty", "value": ""}]


def total(field: str) -> dict:
    return {"measure": "sum", "measure_field": f"properties.{field}", "time": TIME, "dimensions": DIMS,
            "filters": ONLY_COMPANY}


def ratio(field: str, over: str, per: float = 1) -> dict:
    return {**total(field), "denominator": {"metric": over, "on": ["company"], "time": "period", "per": per}}


METRICS = [
    ("eff_value_added", "부가가치 (보고 통화, 백만)",
     "영업이익 + 인건비 + 감가상각 · 상각. 통화가 회사마다 달라 회사끼리 더하지 않는다 — 비율 지표의 분모로 쓴다.",
     total("value_added")),
    ("eff_ppe", "유형자산 (보고 통화, 백만)", "부가가치 ÷ 유형자산의 분모.", total("ppe")),
    ("eff_headcount", "연결 인원", "연결 전체 인원이 공시된 회사만.", total("headcount")),
    ("eff_revenue", "매출 (보고 통화, 백만)", "부가가치율의 분모.", total("revenue")),
    ("eff_labour_share", "인건비 ÷ 부가가치 (%)",
     "보탠 가치 100 에 인건비가 얼마 드는가. 낮을수록 사람을 덜 쓰고 같은 가치를 만든다.",
     ratio("employee_cost", "eff_value_added", 100)),
    ("eff_va_per_ppe", "부가가치 ÷ 유형자산 (배)", "설비 1 이 가치를 얼마 만드는가.",
     ratio("value_added", "eff_ppe")),
    ("eff_va_per_head", "인당 부가가치 (천 USD)", "그 해 평균 환율로 환산한 부가가치 ÷ 연결 인원.",
     ratio("value_added_usd_m", "eff_headcount", 1000)),
    ("eff_va_ratio", "부가가치율 (%)", "부가가치 ÷ 매출 — 사 온 재료를 뺀 몫이 매출의 얼마인가.",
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
        for slug, label, description, spec in METRICS:
            found = services.plan(db, schemas.PlanIn(slug=slug, source_type_slug=SOURCE, spec=spec))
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
                                       source_type_slug=SOURCE, spec=spec, interval_hours=24)
            existing = db.scalar(select(MetricDef).where(MetricDef.slug == slug))
            if existing is None:
                services.create(db, user, payload)
            else:
                services.update(db, user, existing, schemas.MetricPatch(
                    label=label, description=description, spec=payload.spec))
            db.commit()  # 분모가 되는 지표가 먼저 저장돼 있어야 다음 계획이 선다
        if args.apply and not failed:
            done = services.run_recompute(db, [one[0] for one in METRICS], job_id=None,
                                          progress=lambda *_: None)
            for run in done.get("runs", []):
                print("  계산", run.get("slug"), run.get("status"), run.get("cells", ""), run.get("error", ""))
    finally:
        db.close()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
