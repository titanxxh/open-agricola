import { defineOccupationCard } from '../../card-source'
import { villageFoolImpl } from '../../helpers/village-fool'

export const CWM053_VillageFool = defineOccupationCard({
  meta: {
    id: 'CWM053_VillageFool',
    name: "Village Fool",
    deck: 'CWM',
    number: 53,
    desc: ["At the start of each round, you may place one hand card face down under this card; it cannot be used again. At the end of the game, each card under this one scores 1 bonus <SCORE>, except the third, fifth, seventh, and ninth cards."],
    cost: {},
    vp: 0,
    prerequisite: "",
    players: '4+',
    passing: false,
    extraVp: true,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM053.png',
  },
  impl: villageFoolImpl('CWM053_VillageFool'),
})

export const CWM053_VillageFool_impl = CWM053_VillageFool.impl
