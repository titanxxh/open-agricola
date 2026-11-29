import { defineMinorCard } from '../../card-source'
import { getPastureStableCount } from '../../../domain/pasture'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM084_FriendlyPastures'

const cardImpl = {
  effect: {
    id: CARD_ID,
    // Pasture species are read per species (ADR 0056); capacity stays the pasture's own.
    onComputeAnimalZones: (player, zones) => {
      for (const zone of zones) {
        if (zone.zoneType !== 'pasture' || zone.pastureIndex === undefined) continue
        const pasture = player.pastures[zone.pastureIndex]
        if (!pasture || getPastureStableCount(player, pasture) === 0) continue
        zone.allowedAnimalType = null
        zone.maxAnimalTypes = Math.min(zone.maxAnimalTypes ?? 2, 2)
      }
    },
  },
} satisfies CardImpl

export const CWM084_FriendlyPastures = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Friendly Pastures',
    deck: 'CWM',
    number: 84,
    desc: ['Your pastures with a <STABLE> may hold 2 different animal types. (This card does not change the capacity of your pastures.)'],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: '',
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM084.png',
  },
  impl: cardImpl,
})

export const CWM084_FriendlyPastures_impl = CWM084_FriendlyPastures.impl
