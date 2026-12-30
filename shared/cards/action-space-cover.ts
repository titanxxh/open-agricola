import type { ActionDefinition, ActionSpace } from '../contract/types'

type SpaceRules = Pick<ActionDefinition, 'flow' | 'canBeExecutedByPlayer' | 'execute'>
  & Partial<Pick<ActionDefinition, 'originalActionCondition' | 'strictCanExecute'>>

export type ActionSpaceCover = {
  cardId: string
  spaceId: string
  descriptionKey: string
  gainPerRound?: ActionDefinition['gainPerRound']
  rules?: SpaceRules
}

const covers = new Map<string, ActionSpaceCover>()

export const registerActionSpaceCover = (cover: ActionSpaceCover): void => {
  covers.set(cover.cardId, cover)
}

export const coverActionSpace = (space: ActionSpace, cardId: string): void => {
  const cover = covers.get(cardId)
  if (cover?.spaceId !== space.id) throw new Error(`${cardId} does not cover the action space ${space.id}`)
  if (cover.rules) {
    delete space.originalActionCondition
    delete space.strictCanExecute
    Object.assign(space, cover.rules)
  }
  if (cover.gainPerRound) space.gainPerRound = { ...cover.gainPerRound }
  space.descriptionKey = cover.descriptionKey
  space.coveredBy = cardId
}
