"""확장 `mfgcompare` — 비교 과제를 여는 API 와 법인 지도의 API.

셈은 `tests/unit/test_mfgcompare.py` · `test_mfgnetwork.py` 가 본다. 여기서는 **진짜 정의와
진짜 객체**로 연결을 본다: 켜야 보인다 · 누구나 읽는다 · 없는 과제와 없는 해를 말한다 ·
가려진 값은 「미공시」 가 아니라 「열람 제한」 이다.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.branding import DEFAULT_APP_SLUG
from app.extensions.mfgcompare import definitions as D
from app.modules.accounts.models import User
from app.modules.objects.models import ObjectInstance, ObjectRelation
from app.modules.ontology import importer
from app.modules.ontology.models import (
    NavGroup,
    ObjectInterface,
    ObjectType,
    PropertyDef,
    RelationType,
)
from app.modules.server.models import ExtensionState
from app.shared.errors import code
from tests.api.conftest import Signed
from tests.api.test_ontology import _make_object

BASE = "/api/ext/mfgcompare/benchmarks"
NETWORK = "/api/ext/mfgcompare/network"
ONTOLOGY = Path(D.__file__).parents[4] / "ontology" / f"{DEFAULT_APP_SLUG}-ontology.json"


@pytest.fixture(autouse=True)
def _on(client: TestClient, admin: Signed, db: Session) -> Iterator[None]:
    """확장을 켜고 시작한다 — CI 에는 `.env` 가 없어 기본값이 「꺼짐」 이다."""
    _toggle(client, admin, True)
    yield
    db.rollback()
    db.execute(delete(ExtensionState))
    db.commit()


def _toggle(client: TestClient, admin: Signed, on: bool) -> None:
    got = client.patch(
        "/api/server/extensions/mfgcompare", json={"enabled": on}, headers=admin.headers
    )
    assert got.status_code == 200, got.text


def _definition() -> dict[str, Any]:
    """정의 파일에서 이 확장이 쓰는 타입과, 그 칸이 가리키는 타입만."""
    whole = json.loads(ONTOLOGY.read_text(encoding="utf-8"))
    types = {one["slug"]: one for one in whole["types"]}
    wanted, waiting = set(D.TYPES), list(D.TYPES)
    while waiting:
        for one in types[waiting.pop()]["properties"]:
            target = one.get("ref_type_slug")
            if target and target not in wanted:
                wanted.add(target)
                waiting.append(target)
    kept = (D.SIDE_RELATION, D.PARENT_RELATION)
    return {
        "groups": whole["groups"],
        "interfaces": whole["interfaces"],
        "types": [one for one in whole["types"] if one["slug"] in wanted],
        "relation_types": [one for one in whole["relation_types"] if one["slug"] in kept],
    }


@dataclass
class Study:
    """과제 하나 — 경쟁가전(중국) 대 국내전자의 가전 사업부(한국)."""

    client: TestClient
    admin: Signed
    ids: dict[str, str] = field(default_factory=dict)

    def put(self, slug: str, key: str, label: str = "", **values: Any) -> str:
        made = _make_object(
            self.client,
            self.admin,
            slug,
            key=key,
            label=label or key,
            properties=values,
            workspace_slug=None,
        )
        self.ids[key] = str(made["id"])
        return self.ids[key]

    def link(self, slug: str, src: str, relation: str, dst: str, **told: Any) -> None:
        got = self.client.post(
            f"/api/objects/{slug}/{self.ids[src]}/relations",
            json={"relation": relation, "dst_object_id": self.ids[dst], "properties": told},
            headers=self.admin.headers,
        )
        assert got.status_code == 201, got.text

    def facts(self, slug: str, key: str, year: int, **values: Any) -> None:
        self.put(
            slug,
            f"{key}-{year}",
            fiscal_year=year,
            period_kind=D.ANNUAL,
            period_end=f"{year}-12-31",
            currency="KRW",
            value_basis="공시 원문",
            **values,
        )


@pytest.fixture
def study(client: TestClient, admin: Signed, db: Session) -> Iterator[Study]:
    """정의를 세우고 객체를 넣는다. **끝나면 새로 생긴 것을 모두 지운다** — 시험 DB 는
    스위트가 함께 쓰고, 타입의 slug 가 고정이라 남기면 다음 시험의 이름과 부딪친다."""
    kinds = (ObjectType, RelationType, ObjectInterface, NavGroup)
    before = {kind: set(db.scalars(select(kind.id))) for kind in kinds}
    actor = db.scalar(select(User).where(User.email == admin.email))
    plan = importer.apply(db, _definition(), actor=actor)
    assert plan.errors == [], plan.errors
    db.commit()
    yield _fill(Study(client, admin))
    db.rollback()
    made = {kind: set(db.scalars(select(kind.id))) - before[kind] for kind in kinds}
    held = select(ObjectInstance.id).where(ObjectInstance.type_id.in_(made[ObjectType]))
    db.execute(delete(ObjectRelation).where(ObjectRelation.src_object_id.in_(held)))
    db.execute(delete(ObjectInstance).where(ObjectInstance.type_id.in_(made[ObjectType])))
    owners = made[ObjectType] | made[RelationType] | made[ObjectInterface]
    db.execute(delete(PropertyDef).where(PropertyDef.owner_id.in_(owners)))
    for kind in kinds:
        db.execute(delete(kind).where(kind.id.in_(made[kind])))
    db.commit()


def _fill(one: Study) -> Study:
    one.put(D.COUNTRY, "KR", "대한민국")
    one.put(D.COUNTRY, "CN", "중국")
    one.put(D.PRODUCT, "home_appliance", "생활가전")
    one.put(D.PRODUCT, "refrigerator", "냉장고")
    one.link(D.PRODUCT, "refrigerator", D.PARENT_RELATION, "home_appliance")
    ids = one.ids
    one.put(
        D.COMPANY, "rival", "경쟁가전 (RIVAL)", hq_country=ids["CN"], reporting_currency="CNY"
    )
    one.put(D.COMPANY, "local", "국내전자", hq_country=ids["KR"], reporting_currency="KRW")
    made = [ids["refrigerator"]]
    one.put(D.SEGMENT, "da", "DA 사업부 (생활가전)", company=ids["local"], products=made)
    one.put(D.SEGMENT, "vdda", "VD / 가전", company=ids["local"], products=made)
    for year, profit, bundled in ((2024, 70.0, 30.0), (2025, 80.0, -3.5)):
        one.facts(
            D.COMPANY_FACTS,
            "rival",
            year,
            company=ids["rival"],
            statement_basis=D.CONSOLIDATED,
            revenue=1000.0,
            operating_profit=profit,
        )
        one.facts(D.SEGMENT_FACTS, "da", year, segment=ids["da"], revenue=400.0)
        one.facts(
            D.SEGMENT_FACTS,
            "vdda",
            year,
            segment=ids["vdda"],
            revenue=1000.0,
            operating_profit=bundled,
        )
    one.put(
        D.BENCHMARK,
        "bm",
        "경쟁가전 대 국내전자 DA",
        question="무엇이 다른가",
        product_scope=[ids["home_appliance"]],
        year_from=2024,
        year_to=2025,
        progress="자료 수집",
    )
    one.link(D.BENCHMARK, "bm", D.SIDE_RELATION, "rival", side="A", side_role="위탁 생산")
    one.link(D.BENCHMARK, "bm", D.SIDE_RELATION, "da", side="B")
    return one


def _open(client: TestClient, who: Signed, study: Study, query: str = "") -> dict[str, Any]:
    got = client.get(f"{BASE}/{study.ids['bm']}{query}", headers=who.headers)
    assert got.status_code == 200, got.text
    return dict(got.json())


def test_끄면_없다(client: TestClient, admin: Signed) -> None:
    _toggle(client, admin, False)
    assert client.get(BASE, headers=admin.headers).status_code == 404


def test_로그인해야_보인다(client: TestClient) -> None:
    assert client.get(BASE).status_code == 401


def test_타입이_없는_설치에서는_무엇이_없는지_말한다(
    client: TestClient, member: Signed
) -> None:
    body = client.get(BASE, headers=member.headers).json()
    assert body == {
        "ready": False,
        "missing_types": ["비교 과제", "기업", "사업부문", "제품군"],
        "items": [],
    }
    one = client.get(f"{BASE}/{uuid.uuid4()}", headers=member.headers)
    assert one.status_code == 409
    assert one.json()["error"]["code"] == code("MFGCOMPARE", 1)


def test_과제의_목록과_양편(client: TestClient, member: Signed, study: Study) -> None:
    """**평범한 구성원도 읽는다** — 비교는 읽기뿐이라 권한을 따로 두지 않는다."""
    body = client.get(BASE, headers=member.headers).json()
    assert body["ready"] is True
    (one,) = body["items"]
    assert (one["label"], one["products"]) == ("경쟁가전 대 국내전자 DA", ["생활가전"])
    assert (one["a"], one["b"]) == (["경쟁가전 (RIVAL)"], ["국내전자 DA 사업부"])
    assert (one["question"], one["progress"]) == ("무엇이 다른가", "자료 수집")


def test_과제를_열면_양편의_값과_근거(
    client: TestClient, member: Signed, study: Study
) -> None:
    body = _open(client, member, study)
    assert (body["years"], body["year"]) == ([2024, 2025], 2025)
    rival, local = body["parties"]
    assert (rival["side"], rival["role"]) == ("A", "위탁 생산")
    assert (rival["margins"][0]["label"], rival["margins"][0]["figure"]["value"]) == (
        "연결 전체",
        8.0,
    )
    lead, own = local["margins"]
    assert (lead["scope"], lead["label"], lead["figure"]["value"]) == (
        "bundle",
        "VD / 가전",
        -0.35,
    )
    assert own["figure"]["missing"] == "미공시 — 영업이익"
    assert [one["direct"] for one in body["companies"]] == [True, False]
    used = {
        key
        for party in body["parties"]
        for one in party["margins"]
        for key in one["figure"]["evidence"]
    }
    assert used and used <= set(body["records"])

    earlier = _open(client, member, study, "?year=2024")
    assert earlier["year"] == 2024
    assert earlier["parties"][0]["margins"][0]["figure"]["value"] == 7.0


def test_없는_과제와_없는_해를_말한다(client: TestClient, admin: Signed, study: Study) -> None:
    gone = client.get(f"{BASE}/{uuid.uuid4()}", headers=admin.headers)
    assert gone.status_code == 404
    assert gone.json()["error"]["code"] == code("MFGCOMPARE", 2)

    # 기업의 id 를 과제 자리에 넣어도 없는 것이다.
    other = client.get(f"{BASE}/{study.ids['rival']}", headers=admin.headers)
    assert other.status_code == 404

    late = client.get(f"{BASE}/{study.ids['bm']}?year=2031", headers=admin.headers)
    assert late.status_code == 422
    assert late.json()["error"]["code"] == code("MFGCOMPARE", 3)
    assert "2024, 2025 중에서" in late.json()["error"]["message"]


def _restrict(client: TestClient, admin: Signed, **rule: Any) -> None:
    """먼 부서에만 보이게 — 시험의 구성원에게는 가려진다."""
    far = f"far-{uuid.uuid4().hex[:8]}"
    made = client.post(
        "/api/workspaces", json={"slug": far, "name": "먼 부서"}, headers=admin.headers
    )
    assert made.status_code == 201, made.text
    got = client.post(
        "/api/ontology/view-restrictions",
        json={"workspaces": [far], **rule},
        headers=admin.headers,
    )
    assert got.status_code == 201, got.text


def test_가려진_대상은_빠지고_그렇다고_말한다(
    client: TestClient, admin: Signed, member: Signed, study: Study
) -> None:
    """한쪽이 빈 비교를 말없이 주면 「상대가 없는 과제」 로 읽힌다. 이름은 말하지 않는다."""
    _restrict(
        client,
        admin,
        type_slug=D.COMPANY,
        kind="row",
        key="reporting_currency",
        values=["CNY"],
    )
    body = _open(client, member, study)
    assert [one["side"] for one in body["parties"]] == ["B"]
    assert [one["short"] for one in body["companies"]] == ["국내전자"]
    assert any("비교 대상 1개" in one for one in body["notices"]), body["notices"]
    assert "경쟁가전" not in " ".join(body["notices"])
    assert len(_open(client, admin, study)["parties"]) == 2


def test_가려진_칸은_미공시가_아니라_열람_제한이다(
    client: TestClient, admin: Signed, member: Signed, study: Study
) -> None:
    """둘을 같은 말로 적으면 회사가 공개하지 않은 것으로 읽힌다."""
    _restrict(client, admin, type_slug=D.COMPANY_FACTS, kind="field", key="operating_profit")
    figure = _open(client, member, study)["parties"][0]["margins"][0]["figure"]
    assert (figure["value"], figure["missing"]) == (None, D.HIDDEN)
    assert _open(client, admin, study)["parties"][0]["margins"][0]["figure"]["value"] == 8.0


def test_가려진_타입은_층이_비는_까닭으로_말한다(
    client: TestClient, admin: Signed, member: Signed, study: Study
) -> None:
    _restrict(client, admin, type_slug=D.COMPANY_FACTS, kind="type")
    body = _open(client, member, study)
    assert body["parties"][0]["margins"][0]["figure"]["value"] is None
    assert f"「기업 실적」 은 {D.HIDDEN}." in body["notices"]


def test_켜_둔_동안에는_타입의_이름을_못_바꾼다(
    client: TestClient, admin: Signed, study: Study
) -> None:
    """slug 가 코드에 박혀 있다 — 바꾸면 화면이 말없이 빈다."""

    def tried() -> list[str]:
        got = client.post(
            f"/api/ontology/types/{D.PLANT}/rename",
            json={"to": f"x_{uuid.uuid4().hex[:8]}"},
            headers=admin.headers,
        )
        assert got.status_code == 200, got.text
        return [str(one) for one in got.json()["errors"]]

    assert any("mfgcompare" in one for one in tried())
    _toggle(client, admin, False)
    assert not any("mfgcompare" in one for one in tried())


# --- 법인 지도 ----------------------------------------------------------------


@pytest.fixture
def abroad(study: Study) -> Study:
    """국내전자의 하노이 생산법인 하나 — 매출 2조원, 문서 하나."""
    ids = study.ids
    study.put(D.COUNTRY, "VN", "베트남", region="동남아")
    study.put(
        D.CITY, "hanoi", "하노이", country=ids["VN"], latitude=21.0278, longitude=105.8342
    )
    study.put(
        D.DISCLOSURE,
        "filing",
        "국내전자 사업보고서",
        company=ids["local"],
        doc_kind="사업보고서",
        fiscal_year=2025,
        source_url="https://example.com/filing",
    )
    study.put(
        D.ENTITY,
        "plant",
        "국내전자 베트남",
        group_company=ids["local"],
        country=ids["VN"],
        place=ids["hanoi"],
        place_basis="주소",
        entity_role=[D.MAKING, "판매"],
        products=[ids["refrigerator"]],
        unit_kind=D.LEGAL,
        consolidation="종속기업",
        established_on="2008-03-25",
    )
    study.put(
        D.ENTITY_FACTS,
        "plant-2025",
        entity=ids["plant"],
        fiscal_year=2025,
        period_kind=D.ANNUAL,
        period_end="2025-12-31",
        currency="KRW",
        revenue=2_000_000.0,
        total_assets=900_000.0,
        value_basis="공시 원문",
        source=ids["filing"],
        source_page="p.12",
    )
    return study


def _entities(client: TestClient, who: Signed, study: Study, *keys: str) -> dict[str, Any]:
    asked = "&".join(f"company={study.ids[key]}" for key in keys)
    got = client.get(f"{NETWORK}/entities?{asked}", headers=who.headers)
    assert got.status_code == 200, got.text
    return dict(got.json())


def test_법인_지도도_켜고_로그인해야_보인다(client: TestClient, admin: Signed) -> None:
    assert client.get(NETWORK).status_code == 401
    _toggle(client, admin, False)
    assert client.get(NETWORK, headers=admin.headers).status_code == 404


def test_법인_지도는_없는_타입의_이름을_말한다(client: TestClient, member: Signed) -> None:
    body = client.get(NETWORK, headers=member.headers).json()
    assert (body["ready"], body["missing_types"]) == (False, ["기업", "법인", "국가"])
    assert body["companies"] == []


def test_법인이_있는_기업만_개요에_선다(
    client: TestClient, member: Signed, abroad: Study
) -> None:
    body = client.get(NETWORK, headers=member.headers).json()
    (one,) = body["companies"]
    assert (one["short"], one["home"], one["entities"]) == ("국내전자", "KR", 1)
    assert one["top"] == [{"code": "VN", "count": 1}]
    assert [at["code"] for at in body["countries"]] == ["VN"]
    assert {at["label"] for at in body["products"]} == {"생활가전", "냉장고"}
    assert body["notes"]


def test_법인마다_위치와_금액과_근거(
    client: TestClient, member: Signed, abroad: Study
) -> None:
    body = _entities(client, member, abroad, "local", "rival")
    (one,) = body["entities"]
    assert (one["label"], one["country"], one["since"]) == ("국내전자 베트남", "VN", 2008)
    assert (one["year"], one["revenue"], one["assets"], one["net"]) == (
        2025,
        20_000.0,
        9_000.0,
        None,
    )
    assert body["cities"][one["city"]]["label"] == "하노이"
    assert (body["papers"][one["paper"]]["url"], one["page"]) == (
        "https://example.com/filing",
        "p.12",
    )
    assert body["hidden"] == []


def test_가려진_금액은_미공시와_구별해_말한다(
    client: TestClient, admin: Signed, member: Signed, abroad: Study
) -> None:
    _restrict(client, admin, type_slug=D.ENTITY_FACTS, kind="field", key="revenue")
    body = _entities(client, member, abroad, "local")
    assert (body["entities"][0]["revenue"], body["hidden"]) == (None, ["revenue"])
    assert body["entities"][0]["assets"] == 9_000.0
    seen = _entities(client, admin, abroad, "local")
    assert (seen["entities"][0]["revenue"], seen["hidden"]) == (20_000.0, [])


def test_볼_수_없는_기업의_법인은_주지_않는다(
    client: TestClient, admin: Signed, member: Signed, abroad: Study
) -> None:
    _restrict(
        client,
        admin,
        type_slug=D.COMPANY,
        kind="row",
        key="reporting_currency",
        values=["KRW"],
    )
    assert client.get(NETWORK, headers=member.headers).json()["companies"] == []
    got = client.get(
        f"{NETWORK}/entities?company={abroad.ids['local']}", headers=member.headers
    )
    assert got.status_code == 404
    assert got.json()["error"]["code"] == code("MFGCOMPARE", 4)
    # 어느 기업을 볼지 말하지 않으면 거절한다 — 말없이 전부를 주지 않는다.
    assert client.get(f"{NETWORK}/entities", headers=admin.headers).status_code == 422
