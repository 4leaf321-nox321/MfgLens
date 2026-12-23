"""읽기 — 비교 하나에 드는 객체를 타입마다 모아 읽는다.

**볼 수 있는 것만 담는다.** 부서 가시성과 열람 제한(ADR 0112)을 여기서 한 번 거르므로,
값을 셈하는 자리(`layers.py`)는 그 규칙을 몰라도 된다. 못 보는 칸은 값이 없는 것이 아니라
**가려진 것**이라 `Row.hidden` 에 남긴다 — 둘을 같은 말(미공시)로 적으면 회사가 공개하지
않은 것으로 읽힌다.
"""

from __future__ import annotations

import re
import uuid
from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any

from sqlalchemy import ColumnElement, select
from sqlalchemy.orm import Session

from app.extensions.mfgcompare import definitions as D
from app.modules.accounts.models import User
from app.modules.objects import edges
from app.modules.objects.models import ObjectInstance, ObjectRelation
from app.modules.ontology.models import ObjectType
from app.shared import viewlimits
from app.shared.permissions import visible_owner_clause


def plain(label: str) -> str:
    """이름에서 괄호 뒤를 뗀 것 — 「VD 사업부 (영상디스플레이)」 → 「VD 사업부」."""
    return re.split(r"\s*[(\uFF08]", label, maxsplit=1)[0].strip() or label


def aside(label: str) -> str | None:
    """`plain` 이 떼는 괄호 안 — 「홍하이정밀(폭스콘)」 → 「폭스콘」."""
    if plain(label) == label:
        return None
    found = re.search(r"[(\uFF08]([^)\uFF09]+)[)\uFF09]", label)
    return found.group(1).strip() if found else None


@dataclass(frozen=True)
class Row:
    """읽은 객체 하나 — `values` 에는 그 사람이 볼 수 있는 칸만 있다."""

    id: str
    slug: str
    key: str
    label: str
    values: Mapping[str, Any]
    description: str = ""
    hidden: frozenset[str] = frozenset()

    def number(self, key: str) -> float | None:
        value = self.values.get(key)
        if isinstance(value, bool) or not isinstance(value, int | float):
            return None
        return float(value)

    def whole(self, key: str) -> int | None:
        value = self.number(key)
        return None if value is None else int(value)

    def text(self, key: str) -> str | None:
        value = self.values.get(key)
        return value.strip() or None if isinstance(value, str) else None

    def day(self, key: str) -> date | None:
        try:
            return date.fromisoformat((self.text(key) or "")[:10])
        except ValueError:
            return None

    def refs(self, key: str) -> tuple[str, ...]:
        value = self.values.get(key)
        if isinstance(value, str):
            return (value,) if value else ()
        return tuple(str(one) for one in value) if isinstance(value, list) else ()

    def ref(self, key: str) -> str | None:
        found = self.refs(key)
        return found[0] if found else None


class Reader:
    """한 요청의 읽기 — 누가 묻는지를 쥐고, 그 사람이 볼 수 있는 것만 돌려준다."""

    def __init__(
        self,
        db: Session,
        user: User,
        required: tuple[str, ...] = D.REQUIRED,
        facts: tuple[str, ...] = D.FACTS,
    ) -> None:
        self._db = db
        self._user = user
        self._required = required
        self._kinds = (*required, *facts)
        self._limits = viewlimits.limits_of(user)
        found = db.scalars(select(ObjectType).where(ObjectType.slug.in_(self._kinds)))
        self._types = {one.slug: one for one in found}

    def label_of(self, slug: str) -> str:
        kind = self._types.get(slug)
        return kind.label if kind is not None else D.TYPE_LABELS[slug]

    def missing(self) -> list[str]:
        """없으면 화면이 서지 않는 타입 중 이 설치에 없는 것의 이름."""
        return [D.TYPE_LABELS[slug] for slug in self._required if slug not in self._types]

    def notices(self) -> list[str]:
        """어느 층이 통째로 비는 까닭 — 타입이 없거나, 그 사람에게 가려졌다."""
        told: list[str] = []
        for slug in self._kinds:
            kind = self._types.get(slug)
            if kind is None:
                told.append(f"「{D.TYPE_LABELS[slug]}」 타입이 정의에 없습니다.")
            elif self._limits.hides_type(kind.id):
                told.append(f"「{kind.label}」 은 {D.HIDDEN}.")
            elif self._limits.touches(kind.id):
                # 가려진 기록은 화면에서 「기록 없음」 으로 읽힌다 — 그 까닭일 수 있다.
                told.append(f"「{kind.label}」 의 일부는 {D.HIDDEN}.")
        return told

    def rows(self, slug: str, **among: Iterable[str]) -> list[Row]:
        """그 타입의 객체 — `among` 은 「그 칸의 값이 이 중 하나」. 식별자 차례다."""
        kind = self._types.get(slug)
        if kind is None or self._limits.masked_keys(kind.id) & among.keys():
            # 가려진 칸으로 거르면 거른 결과가 그 값을 말해 버린다 — 아무것도 주지 않는다.
            return []
        narrowed = []
        for key, values in among.items():
            wanted = sorted(set(values))
            if not wanted:
                return []
            narrowed.append(ObjectInstance.properties[key].astext.in_(wanted))
        return self._read(kind, narrowed)

    def by_id(self, slug: str, ids: Iterable[str]) -> dict[str, Row]:
        """id 로 고른 객체 — 볼 수 없는 것은 빠진다."""
        kind = self._types.get(slug)
        wanted = [uuid.UUID(one) for one in set(ids)]
        if kind is None or not wanted:
            return {}
        return {one.id: one for one in self._read(kind, [ObjectInstance.id.in_(wanted)])}

    def _read(self, kind: ObjectType, narrowed: list[ColumnElement[bool]]) -> list[Row]:
        query = (
            select(ObjectInstance)
            .where(
                ObjectInstance.type_id == kind.id,
                ObjectInstance.deleted_at.is_(None),
                visible_owner_clause(self._user, ObjectInstance.owner_workspace_id),
                *narrowed,
            )
            .order_by(ObjectInstance.key, ObjectInstance.id)
        )
        return [
            Row(
                id=str(one.id),
                slug=kind.slug,
                key=one.key or "",
                label=one.label,
                values=self._limits.mask(kind.id, one.properties),
                description=one.description,
                hidden=self._limits.masked_keys(kind.id),
            )
            for one in self._db.scalars(query)
        ]

    def links(
        self, relation: str, sources: Iterable[str]
    ) -> list[tuple[str, str, dict[str, Any]]]:
        """그 관계의 선 중 오늘 유효한 것 — (출발, 도착, 관계의 속성)."""
        starts = [uuid.UUID(one) for one in set(sources)]
        if not starts:
            return []
        found = self._db.execute(
            select(
                ObjectRelation.src_object_id,
                ObjectRelation.dst_object_id,
                ObjectRelation.properties,
            )
            .where(
                ObjectRelation.relation == relation,
                ObjectRelation.src_object_id.in_(starts),
                edges.alive(ObjectRelation, edges.today()),
            )
            .order_by(ObjectRelation.created_at, ObjectRelation.id)
        )
        return [(str(src), str(dst), dict(props or {})) for src, dst, props in found]


@dataclass(frozen=True)
class Scope:
    """견줄 제품군 — 과제에 적힌 것과 그 아래(생활가전 → 냉장고 · 세탁기), 그리고 그 위."""

    inside: frozenset[str]
    above: frozenset[str]

    def holds(self, products: Iterable[str]) -> bool:
        """제품이 **모두** 범위에 드나 — 하나라도 밖이면 다른 제품이 섞인 값이다."""
        made = set(products)
        return bool(made) and made <= self.inside

    def touches(self, products: Iterable[str]) -> bool:
        return not self.inside.isdisjoint(products)


def scope_of(reader: Reader, asked: Iterable[str], products: Iterable[str]) -> Scope:
    """과제의 제품군을 나무(`part_of`)를 따라 아래 · 위로 펼친다."""
    below: dict[str, set[str]] = defaultdict(set)
    parents: dict[str, set[str]] = defaultdict(set)
    for child, parent, _ in reader.links(D.PARENT_RELATION, products):
        below[parent].add(child)
        parents[child].add(parent)
    start = frozenset(asked)
    return Scope(inside=_spread(start, below), above=_spread(start, parents) - start)


def _spread(start: frozenset[str], step: Mapping[str, set[str]]) -> frozenset[str]:
    seen = set(start)
    waiting = list(start)
    while waiting:
        for one in step.get(waiting.pop(), set()):
            if one not in seen:
                seen.add(one)
                waiting.append(one)
    return frozenset(seen)
