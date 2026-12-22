"""회사별 미국 라인업의 「표준 원가」 — 제품 크기 · 형태만으로 정해지는 몫을 떼어내는 자.

    python3 backend/scripts/lineup_cost.py <에너지스타 목록 폴더> ontology/data [--write]

미국 에너지스타 인증 목록(냉장고 p5st-her9 · 세탁기 bghd-e2wd · 룸에어컨 5xn2-dv4h)의 규격마다
같은 제품 분류와 용적의 에너지부 분해 추정 원가(기준 효율, `ref_unit_cost.json`)를 이어,
회사별로 평균한다. **그 회사의 실제 원가가 아니다** — 같은 물건을 업계 표준 방식으로 만들면
얼마인가이고, 판매량으로 가중하지 않았다. 회사끼리의 원가 차이에서 이만큼은 만드는 능력이
아니라 파는 제품이 달라서 난다.

폴더의 파일: `ref_*.json` · `wash_*.json` · `ac_*.json` (공개 API 응답을 5,000줄씩 받은 것).
"""

from __future__ import annotations

import glob
import json
import statistics
import sys
from itertools import pairwise
from pathlib import Path

LISTS = {"refrigerator": "ref_*.json", "washer": "wash_*.json", "air_conditioner": "ac_*.json"}


def curves(rows: list[dict]) -> dict:
    """분류마다 (용적, 원가) 점 — 기준 효율의 「분해 추정」 줄에서."""
    out: dict = {}
    for r in rows:
        if r["is_baseline"] and r["row_kind"] == "분해 추정" and r["mpc_usd"] is not None:
            out.setdefault((r["product_category"], r["product_class"]), []).append(
                (r["capacity_value"], r["mpc_usd"])
            )
    return {k: sorted(v, key=lambda x: x[0] or 0) for k, v in out.items()}


def along(points: list[tuple[float, float]], x: float) -> float:
    """점 사이는 직선, 바깥은 가장 가까운 두 점의 기울기로 잇는다."""
    if x <= points[1][0] or len(points) == 2:
        (a, b), (c, d) = points[0], points[1]
    else:
        (a, b), (c, d) = points[-2], points[-1]
        for left, right in pairwise(points[1:]):
            if left[0] <= x <= right[0]:
                (a, b), (c, d) = left, right
    return b + (d - b) * (x - a) / (c - a)


def refrigerator(row: dict, cost: dict) -> float | None:
    klass = row["product_class"].split(" - ")[0].split(" -")[0].strip()
    volume = float(row["adjusted_volume_ft3"])
    top, bottom = cost["refrigerator", "PC 3"], cost["refrigerator", "PC 5"]
    small = sorted(
        cost["refrigerator", "PC 11A"] + cost["refrigerator", "PC 17"]
    )  # 소형 셋을 한 곡선으로
    slope = (bottom[1][1] - bottom[0][1]) / (bottom[1][0] - bottom[0][0])

    def single(
        name: str,
    ) -> float:  # 점이 하나뿐인 대형 분류는 하단냉동(PC 5)의 기울기를 빌린다
        at, usd = cost["refrigerator", name][0]
        return usd + slope * (volume - at)

    base = klass.replace("I", "")  # 제빙기 유무(5I 등)는 원가표에서 한 분류다
    if base in ("1", "1A", "2", "3", "3A", "3-B", "3A-B", "6"):
        return along(top, volume)
    if base == "5":
        return along(bottom, volume)
    if base == "5A":
        return single("PC 5A")
    if base == "5-B":
        return single("PC 5-BI")
    if base in ("4", "7", "4-B", "7-B"):
        return single("PC 7")
    if base in ("11", "11A", "12", "13", "13A", "14", "15"):
        return along(small, volume)
    return None


def washer(row: dict, cost: dict) -> float | None:
    size = float(row["volume_cubic_feet"])
    if row["load_configuration"].startswith("Top"):
        name = "PC 1" if size < 1.6 else "PC 2"
    elif row["load_configuration"].startswith("Front"):
        name = "PC 3" if size < 3.0 else "PC 4"
    else:
        return None
    return cost["washer", name][0][1]


def air_conditioner(row: dict, cost: dict) -> float | None:
    klass = "PC " + row["product_class"].split(".")[0].strip().replace("A", "a").replace(
        "B", "b"
    )
    points = cost.get(("air_conditioner", klass))
    return points[0][1] if points else None


def spec(category: str, row: dict) -> tuple:
    if category == "refrigerator":
        return tuple(
            row.get(k)
            for k in (
                "type",
                "product_class",
                "capacity_total_volume_ft3",
                "annual_energy_use_kwh_yr",
            )
        )
    if category == "washer":
        return tuple(
            row.get(k)
            for k in ("load_configuration", "volume_cubic_feet", "annual_energy_use_kwh_year")
        )
    return tuple(
        row.get(k)
        for k in (
            "type",
            "product_class",
            "cooling_capacity_btu_hour",
            "annual_energy_use_kwh_yr",
        )
    )


def main() -> int:
    folder, data = Path(sys.argv[1]), Path(sys.argv[2])
    cost = curves(
        json.loads((data / "ref_unit_cost.json").read_text(encoding="utf-8"))["rows"]
    )
    target = data / "ref_model_count.json"
    models = json.loads(target.read_text(encoding="utf-8"))
    price = {
        "refrigerator": refrigerator,
        "washer": washer,
        "air_conditioner": air_conditioner,
    }
    lists = {}
    for category, pattern in LISTS.items():
        rows = [
            r
            for f in sorted(glob.glob(str(folder / pattern)))
            for r in json.loads(Path(f).read_text(encoding="utf-8"))
        ]
        lists[category] = [r for r in rows if "United States" in (r.get("markets") or "")]
    for one in models["rows"]:
        category = one["product_category"]
        if category not in lists or one["product_form"]:
            continue
        brands = {
            b.strip().lower() for b in one.get("brand_strings") or one["brands"].split(",")
        }
        mine = [r for r in lists[category] if r["brand_name"].strip().lower() in brands]
        specs = {spec(category, r): r for r in mine}
        values = [price[category](r, cost) for r in specs.values()]
        known = [v for v in values if v is not None]
        numbers = {r["model_number"] for r in mine}
        print(
            f"{one['company_name'][:18]:18} {category:15} 줄 {len(mine):4} "
            f"모델 {len(numbers):4} (조사 {one['model_count']}) "
            f"규격 {len(specs):3} (조사 {one['spec_count']}) 이은 규격 {len(known):3} "
            + (
                f"평균 {statistics.mean(known):6.1f} 중앙값 {statistics.median(known):6.1f}"
                if known
                else "-"
            )
        )
        if known:
            one["std_cost_mean_usd"], one["std_cost_median_usd"] = (
                round(statistics.mean(known), 1),
                round(statistics.median(known), 1),
            )
            one["std_cost_specs"] = len(known)
    if "--write" in sys.argv:
        target.write_text(json.dumps(models, ensure_ascii=False, indent=1), encoding="utf-8")
        print("적었습니다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
