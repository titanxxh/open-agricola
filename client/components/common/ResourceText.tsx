import { Fragment, type Key, type ReactNode } from 'react'
import type { CardTextIconToken } from '../../../shared/projections/card-text-icons'
import { parseActionReference, type ActionReference } from '../../../shared/contract/action-reference'

const RESOURCE_TAGS: Readonly<Record<string, string>> = {
  WOOD: 'wood',
  CLAY: 'clay',
  REED: 'reed',
  STONE: 'stone',
  FOOD: 'food',
  GRAIN: 'grain',
  VEGETABLE: 'vegetable',
  SHEEP: 'sheep',
  BOAR: 'boar',
  PIG: 'boar',
  CATTLE: 'cattle',
  HORSE: 'horse',
  FUEL: 'fuel',
  FRUIT: 'fruit',
  CIDER: 'cider',
  STABLE: 'barn',
  BEGGING: 'begging',
  SCORE: 'score',

  ARROW: 'arrow',
  'ARROW-1X': 'arrow-1x',
  'ARROW-2X': 'arrow-2x',

  BAKE: 'bake',
  FIELD: 'field',
  FOREST: 'forest',
  MOOR: 'moor',
  FENCE: 'fence-icon',
  GRAIN_VEG_STACK: 'grain-veg-stack',
} satisfies Record<CardTextIconToken, string>

const makeTokenRegex = () => /<([A-Z0-9_-]+)>|\[([^\]]+)\]|__([^_]+)__/g

type Part =
  | { type: 'text'; text: string }
  | { type: 'icon'; resource: string; tag: string }
  | { type: 'label'; children: Part[] }
  | { type: 'em'; children: Part[] }
  | { type: 'reference'; reference: ActionReference | { kind: 'invalid'; label: string } }

function parseDescription(text: string): Part[] {
  const re = makeTokenRegex()
  const parts: Part[] = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      parts.push({ type: 'text', text: text.slice(last, match.index) })
    }
    if (match[1]) {
      const tag = match[1]
      const resource = RESOURCE_TAGS[tag]
      if (resource) parts.push({ type: 'icon', resource, tag })
      else parts.push({ type: 'text', text: match[0] })
    } else if (match[2]) {
      parts.push({ type: 'label', children: parseDescription(match[2]) })
    } else if (match[3]) {
      const reference = parseActionReference(match[3])
      if (reference) parts.push({ type: 'reference', reference })
      else if (/^(space|moor):/.test(match[3])) {
        const separator = match[3].indexOf('|')
        parts.push({ type: 'reference', reference: { kind: 'invalid', label: separator < 0 ? '' : match[3].slice(separator + 1) } })
      } else parts.push({ type: 'em', children: parseDescription(match[3]) })
    }
    last = re.lastIndex
  }
  if (last < text.length) {
    parts.push({ type: 'text', text: text.slice(last) })
  }
  return parts
}

type RenderReference = (reference: ActionReference | { kind: 'invalid'; label: string }) => ReactNode

function renderParts(parts: Part[], keyPrefix: Key, renderReference?: RenderReference): ReactNode {
  return parts.map((p, i) => {
    const key = `${keyPrefix}-${i}`
    switch (p.type) {
      case 'text':
        return <span key={key}>{p.text}</span>
      case 'icon':
        return (
          <span
            key={key}
            className={`res-icon res-icon-${p.resource}`}
            title={p.resource}
          />
        )
      case 'label':
        return (
          <span key={key} className="card-desc-label">
            {renderParts(p.children, key, renderReference)}
          </span>
        )
      case 'reference':
        return <Fragment key={key}>{renderReference ? renderReference(p.reference) : p.reference.label}</Fragment>
      case 'em':
        return (
          <em key={key} className="card-desc-em">
            {renderParts(p.children, key, renderReference)}
          </em>
        )
    }
  })
}

export function ResourceText({ text, className, renderReference }: { text: string; className?: string; renderReference?: RenderReference }) {
  const lines = text.split('\n')
  return (
    <span className={className}>
      {lines.map((line, lineIdx) => (
        <Fragment key={lineIdx}>
          {lineIdx > 0 && <br />}
          {renderParts(parseDescription(line), `l${lineIdx}`, renderReference)}
        </Fragment>
      ))}
    </span>
  )
}
