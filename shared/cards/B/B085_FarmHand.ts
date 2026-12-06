import { defineOccupationCard } from '../card-source'
import type { FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import { FARM_ROWS, FARM_COLS, positionKey } from '../../domain/farm'
import {
  isCardFlagged,
  readCardExtraData,
  setCardFlag,
  writeCardExtraData,
} from '../helpers/card-state'
import type { CardImpl } from '../registry'
import { getAvailableStableSupplyCount } from '../../domain/supply-tokens'
import { getFarmyardFields } from '../helpers/card-field'

const CARD_ID = 'B085_FarmHand'

const POSITION_KEY = 'position'

export const readFarmHandPosition = (player: PlayerState) =>
  readCardExtraData<FarmTilePosition>(player, CARD_ID, POSITION_KEY)

const isFarmHandUsed = (player: PlayerState) => isCardFlagged(player, CARD_ID)

const playerHasCard = (player: PlayerState) =>
  player.occupationPlayed.includes(CARD_ID)

export const getFarmHandCandidates = (player: PlayerState): FarmTilePosition[] => {
  const fieldKeys = new Set(
    getFarmyardFields(player).map((field) => positionKey(field)),
  )
  const candidates: FarmTilePosition[] = []
  for (let r = 0; r < FARM_ROWS - 1; r++) {
    for (let c = 0; c < FARM_COLS - 1; c++) {
      if (
        fieldKeys.has(positionKey({ row: r, col: c })) &&
        fieldKeys.has(positionKey({ row: r, col: c + 1 })) &&
        fieldKeys.has(positionKey({ row: r + 1, col: c })) &&
        fieldKeys.has(positionKey({ row: r + 1, col: c + 1 }))
      ) {
        candidates.push({ row: r, col: c })
      }
    }
  }
  return candidates
}

export const getFarmHandStablePositions = (
  state: GameState,
  player: PlayerState,
): FarmTilePosition[] => {
  if (!playerHasCard(player)) return []
  if (isFarmHandUsed(player)) return []
  if (getAvailableStableSupplyCount(state, player) <= 0) return []
  return getFarmHandCandidates(player)
}

const isFarmHandPositionLegal = (
  state: GameState,
  player: PlayerState,
  position: FarmTilePosition,
): boolean =>
  getFarmHandStablePositions(state, player).some(
    (candidate) => candidate.row === position.row && candidate.col === position.col,
  )

export const applyFarmHandStable = (
  state: GameState,
  player: PlayerState,
  position: FarmTilePosition,
): boolean => {
  if (!isFarmHandPositionLegal(state, player, position)) return false
  setCardFlag(player, CARD_ID, true)
  writeCardExtraData(player, CARD_ID, POSITION_KEY, { row: position.row, col: position.col })
  return true
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeExtraRoomCapacity: (player: PlayerState) =>
      readFarmHandPosition(player) ? 1 : 0,
    getSpecialStablePositions: getFarmHandStablePositions,
    applySpecialStable: applyFarmHandStable,
    getBuiltSpecialStables: (player: PlayerState) => {
      const position = readFarmHandPosition(player)
      return position ? [position] : []
    },
    returnSpecialStable: (player, position) => {
      const standing = readFarmHandPosition(player)
      if (!standing || positionKey(standing) !== positionKey(position)) return false
      writeCardExtraData(player, CARD_ID, POSITION_KEY, undefined)
      return true
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B085_FarmHand = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Farm Hand',
    deck: 'B',
    number: 85,
    category: 'FARM_PLANNER',
    desc: [
        'Once this game, if you have 4 <FIELD> tiles in a 2x2, you can build a <STABLE> in the center of the 2x2 during a __Build Stables__ action. This <STABLE> provides room for a person but not animals.',
      ],
    players: '1+',
    implemented: true,
  },
  impl: cardImpl,
})

export const B085_FarmHand_impl = B085_FarmHand.impl
