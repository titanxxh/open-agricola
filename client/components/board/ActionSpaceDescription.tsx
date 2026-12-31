import { Fragment, type ReactNode } from 'react'
import { t, type Locale } from '../../../shared/i18n'
import type { ChoiceDescriptionPreview, ChoiceEffectPreview, RuleCondition } from '../../../shared/contract/types'
import { ResourceLine } from '../common/ResourceLine'
import { renderDescriptionPreview, renderEffectPreview } from '../interaction/ActionDescription'

const ACTION_SYMBOLS: Readonly<Partial<Record<string, string>>> = {
  'actions.plow.name': 'field',
  'actions.sow.name': 'sow',
  'actions.bake-bread.name': 'bread',
  'actions.set-first-player.name': 'first',
  'actions.renovate-house.name': 'upgrade',
  'actions.stables.name': 'barn',
  'actions.fencing.name': 'fence-icon',
  'actions.build-canals.name': 'canal',
  'actions.plant-fruit-trees.name': 'fruit-tree',
  'actions.lessons.occupationFood': 'food',
}

const occupationPortrait = (
  <svg aria-hidden="true" focusable="false" viewBox="0 0 16 20" width="100%" height="100%">
    <rect x=".7" y=".7" width="14.6" height="18.6" rx="2.2" fill="#ffcf21" stroke="#56320e" strokeWidth="1.4" />
    <rect x="2" y="2" width="12" height="16" rx="1" fill="#ffe55a" stroke="#fff5b1" />
    <path fill="#502711" d="M3 16.5v-1.3c0-1.6 1.8-2.6 3.8-3.1a3.2 3.2 0 0 1-2-3.2V8h6.4v.9a3.2 3.2 0 0 1-2 3.2c2 .5 3.8 1.5 3.8 3.1v1.3Z" />
    <path fill="#502711" d="M2.5 6.7 5 6l.6-2.7h4.8L11 6l2.5.7v1H2.5Z" />
    <path fill="#ffd646" d="m6.3 12.1 1.7.6 1.7-.6-1.7 3Z" />
  </svg>
)

type HouseType = Extract<RuleCondition, { kind: 'house-type' }>['houseType']

export const ActionSpaceDescription = ({ locale, preview, collection }: { locale: Locale; preview: ChoiceDescriptionPreview; collection?: ReactNode }) => {
  const symbol = (icon: string, label: string) => (
    <span className={`res-icon res-icon-${icon}`} role="img" aria-label={label} title={label}>
      {icon === 'occupation' && occupationPortrait}
    </span>
  )
  const arrow = <span className="res-icon res-icon-arrow" aria-hidden="true" />
  const cardTypes = (types: Readonly<Extract<ChoiceEffectPreview, { kind: 'cardSelection' }>['types']>) => types.map((type, index) => <Fragment key={type}>
    {index > 0 ? ' / ' : null}{symbol(type, t(locale, type === 'occupation' ? 'actions.occupation.name' : `ui.improvementKinds.${type}`))}
  </Fragment>)

  const renderEffect = (effect: ChoiceEffectPreview, labelKey: string, houseType?: HouseType): ReactNode => {
    switch (effect.kind) {
      case 'rule':
        return labelKey === 'actions.renovate-house.name'
          ? symbol('upgrade', t(locale, labelKey))
          : renderNode(effect.description, houseType)
      case 'unitCost': {
        const icon = effect.unit === 'room' && houseType ? `room-${houseType}` : ACTION_SYMBOLS[effect.actionNameKey]
        if (!icon) return <span className="action-description">{renderEffectPreview(locale, effect)}</span>
        return <span className="icon-line">
          <ResourceLine locale={locale} resources={effect.resourcesPaid} mode="payment" />
          {effect.fixedFee ? <> + <ResourceLine locale={locale} resources={effect.fixedFee} mode="payment" /></> : null}
          {Object.values(effect.resourcesPaid).some(amount => (amount ?? 0) > 0) || effect.fixedFee ? arrow : null}
          {symbol(icon, t(locale, effect.actionNameKey))}
          {effect.max ? <span className="text" title={t(locale, 'ui.ruleQuantityLimit', { amount: effect.max })}>{`≤${effect.max}`}</span> : null}
        </span>
      }
      case 'occupationFees':
        return <span className="action-icon-group">
          <span className="icon-line action-icon-fees">{effect.food.map((food, index) => <Fragment key={index}>
            {index > 0 ? ' / ' : null}{food > 0 ? <ResourceLine locale={locale} resources={{ food }} mode="payment" /> : '0'}
          </Fragment>)}</span>
          {symbol('occupation', t(locale, 'actions.occupation.name'))}
        </span>
      case 'cardSelection':
        return <span className="icon-line">
          {effect.resourcesPaid ? <><ResourceLine locale={locale} resources={effect.resourcesPaid} mode="payment" />{arrow}</> : null}
          {cardTypes(effect.types)}
        </span>
      case 'roundCardSelection':
        return <span className="action-icon-stack">{effect.ranges.map(range => <span key={range.from} className="icon-line">
          <span className="text">{range.to === undefined ? `${range.from}+` : `${range.from}–${range.to}`}</span>
          {cardTypes(range.types)}
        </span>)}</span>
      case 'familyGrowth':
        return symbol(effect.roomRequired ? 'child' : 'child-free', t(locale, effect.roomRequired ? 'ui.ruleGrowthRoomRequired' : 'ui.ruleGrowthWithoutRoom'))
      case 'bakeRecipes':
        return symbol('bread', t(locale, 'actions.bake-bread.name'))
      case 'fencePlan':
        if (effect.fixedWood || effect.freeFences || effect.woodDiscounts?.length || effect.borrowed || effect.paymentBudget || effect.totalBounds || effect.segments.some(segment => segment.min !== undefined || segment.max !== undefined)) return <span className="action-description">{renderEffectPreview(locale, effect)}</span>
        return <span className="action-icon-stack">{effect.segments.map(segment => <span key={segment.kind} className="icon-line">
          {segment.woodCost > 0 ? <><ResourceLine locale={locale} resources={{ wood: segment.woodCost }} mode="payment" />{arrow}</> : null}
          {symbol(segment.kind === 'fence' ? 'fence-icon' : segment.kind, t(locale, `ui.fenceSegmentType.${segment.kind}`))}
        </span>)}</span>
      case 'firstMissingResource':
        return <span className="icon-line">{effect.resources.map((resource, index) => <Fragment key={resource}>
          {index > 0 ? arrow : null}<ResourceLine locale={locale} resources={{ [resource]: effect.amount }} />
        </Fragment>)}</span>
      case 'collection':
        return collection ?? <span className="action-description">{renderEffectPreview(locale, effect)}</span>
      case 'resourceBundle':
      case 'resourceExchange':
      case 'payment':
        return renderEffectPreview(locale, effect)
      default:
        return <span className="action-description">{renderEffectPreview(locale, effect)}</span>
    }
  }

  const renderNode = (node: ChoiceDescriptionPreview, houseType?: HouseType): ReactNode => {
    let content: ReactNode
    switch (node.kind) {
      case 'conditional':
        return node.condition.kind === 'house-type'
          ? renderNode(node.body, node.condition.houseType)
          : renderDescriptionPreview(locale, node)
      case 'action': {
        const icon = ACTION_SYMBOLS[node.labelKey]
        content = node.effectPreview ? renderEffect(node.effectPreview, node.labelKey, houseType)
          : icon ? symbol(icon, t(locale, node.labelKey))
            : renderDescriptionPreview(locale, node)
        break
      }
      case 'group': {
        const stacked = (node.operator === 'sequence' && node.parts.length > 2)
          || node.parts.some(part => part.kind === 'conditional' || (part.kind === 'action' && part.effectPreview?.kind === 'rule'))
        content = <span className={`action-icon-group${stacked ? ' action-icon-stack' : ''}`} data-flow-operator={node.operator}>
          {node.parts.map((part, index) => <Fragment key={index}>
            {index > 0 && !part.optional && !(stacked && node.operator !== 'or') ? <span className="action-icon-operator" title={t(locale, `ui.actionPreview${node.operator === 'xor' ? 'Xor' : node.operator === 'or' ? 'Or' : node.operator === 'parallel' ? 'Parallel' : 'Sequence'}`)}>{node.operator === 'xor' ? '/' : '+'}</span> : null}
            {renderNode(part, houseType)}
          </Fragment>)}
        </span>
        break
      }
    }
    return node.optional ? <span className="action-icon-group"><span className="action-icon-operator" title={t(locale, 'ui.actionPreviewOptional')}>▷</span>{content}</span> : content
  }

  return <span className="action-icon-description">{renderNode(preview)}
    {preview.workerPlacement === 'sick-preferred' ? <span className="text">{t(locale, 'ui.ruleSickWorkerDestination')}</span> : null}
  </span>
}
