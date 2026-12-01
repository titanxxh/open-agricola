import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import type { CardListenerRegistration } from '../card-listeners'

export const CARD_ID = 'Stub_ComputeArgs_ExtraOption'

export const listener: CardListenerRegistration = {
  id: 'stub-computeargs-extra-option',
  cardIds: [CARD_ID],
  phases: ['computeArgs'],
  actions: ['place-farmer'],
  handler: ({ state }) => ({
    extraOptions: state.actionSpaces
      .filter(space => space.takenBy.length > 0)
      .map(space => ({
        value: OCCUPIED_SPACE_CHOICE_PREFIX + space.id,
        labelKey: space.nameKey,
        sourceCard: CARD_ID,
      })),
  }),
}
