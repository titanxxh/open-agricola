import type { Resource, ComplexCost } from '../../contract/types'
import type { CardEffect, CardEffectHook } from '../card-effects'
import type { CardDefinition } from '../../contract/cards'

export type MajorEffectHook = Exclude<CardEffectHook, 'onBeforePlayerTurn'>

export type MajorCardDisplay = CardDefinition & {
  cost: Partial<Resource> | ComplexCost
  vp: number
  extraVp: boolean
  desc: string[]
}

export type MajorHooks = Pick<
  CardEffect,
  MajorEffectHook | 'computeBonusScore' | 'computeCostedBonus'
>

export type MajorCardData = MajorCardDisplay & MajorHooks
