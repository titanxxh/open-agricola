import { defineOccupationCard } from '../../card-source'
import { cowboyImpl } from '../../helpers/cowboy'

export const CWM013_Cowboy = defineOccupationCard({
  meta: {
    id: 'CWM013_Cowboy',
    name: "Cowboy",
    deck: 'CWM',
    number: 13,
    desc: ["You may use an occupied __Sheep Market__, __Pig Market__, or __Cattle Market__ accumulation space to get 1 animal of that type. You may keep up to 2 animals of one type on one unused farmyard space; that space still counts as unused."],
    cost: {},
    vp: 0,
    prerequisite: "",
    players: '1+',
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM013.png',
  },
  impl: cowboyImpl('CWM013_Cowboy'),
})

export const CWM013_Cowboy_impl = CWM013_Cowboy.impl
