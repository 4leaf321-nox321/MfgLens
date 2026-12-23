/**
 * 손으로 적은 응답 모양이 서버와 같다 — 커밋된 `backend/openapi.json` 과 칸 이름 · 빈 값 여부를
 * 견준다. 생성 타입을 쓸 수 없는 자리(CI 의 빌드 단계)라 이 시험이 그 일을 대신한다.
 */

// 소스 파일을 글자로 읽는 시험 — Node 의 타입이 필요하다.
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

interface Schema {
  type?: string
  anyOf?: Schema[]
  properties?: Record<string, Schema>
}

/** 서버의 모양 이름 — 기록만 이름이 다르다(`Record` 는 TypeScript 의 것이다). */
function serverName(name: string): string {
  return name === 'SourceRecord' ? 'MfgRecordOut' : `Mfg${name}Out`
}

const FILES = ['src/extensions/mfgcompare/api.ts', 'src/extensions/mfgcompare/network/api.ts']

function interfaces(): Map<string, Map<string, boolean>> {
  const found = new Map<string, Map<string, boolean>>()
  for (const file of FILES) {
    const text = readFileSync(file, 'utf-8')
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
    source.forEachChild((node) => {
      if (!ts.isInterfaceDeclaration(node)) return
      const fields = new Map<string, boolean>()
      for (const one of node.members) {
        if (!ts.isPropertySignature(one) || !one.type) continue
        const nullable =
          ts.isUnionTypeNode(one.type) &&
          one.type.types.some((part) => part.getText(source) === 'null')
        fields.set(one.name.getText(source), nullable)
      }
      found.set(node.name.text, fields)
    })
  }
  return found
}

describe('제조 경쟁력 비교 — 응답 모양', () => {
  const schemas = (
    JSON.parse(readFileSync('../backend/openapi.json', 'utf-8')) as {
      components: { schemas: Record<string, Schema> }
    }
  ).components.schemas

  it('화면의 모양과 서버의 모양이 하나씩 짝이다', () => {
    const mine = [...interfaces().keys()].map(serverName).sort()
    const theirs = Object.keys(schemas)
      .filter((name) => /^Mfg.*Out$/.test(name))
      .sort()
    expect(mine).toEqual(theirs)
  })

  it('칸 이름과 빈 값 여부가 같다', () => {
    for (const [name, fields] of interfaces()) {
      const properties = schemas[serverName(name)].properties ?? {}
      const theirs = Object.fromEntries(
        Object.entries(properties).map(([key, one]) => [
          key,
          (one.anyOf ?? []).some((part) => part.type === 'null'),
        ]),
      )
      expect({ name, ...Object.fromEntries(fields) }).toEqual({ name, ...theirs })
    }
  })
})
