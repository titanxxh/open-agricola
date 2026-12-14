import { defineMajorCard } from '../card-source'
import type { CardSourceMetaInput } from '../card-source'

const cookingHearth1: CardSourceMetaInput = {
  id: 'Major_CookingHearth1',
  name: 'Cooking Hearth',
  deck: 'major',
  number: 3,
  cost: {
    fee: { clay: 4 },
    cards: { type: 'Major', list: ['Major_Fireplace1', 'Major_Fireplace2'] },
  },
  vp: 1,
  extraVp: false,
  isCookery: true,
  isBaking: true,
  standardCookery: 'cooking-hearth',
  cookingHearthIdentity: true,
  returnCards: ['Major_Fireplace1', 'Major_Fireplace2', 'Major_Fireplace3'],
  desc: [
    '[Anytime]',
    '<VEGETABLE> <ARROW> 3<FOOD>      <PIG> <ARROW> 3<FOOD>',
    '<SHEEP> <ARROW> 2<FOOD>      <CATTLE> <ARROW> 4<FOOD>',
    '[__Bake Bread__ action:]',
    '<GRAIN> <ARROW> 3<FOOD>',
  ],
  exchanges: [
    { from: { sheep: 1 }, to: { food: 2 }, sourceId: 'Major_CookingHearth1', triggers: ['anytime'] },
    { from: { boar: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth1', triggers: ['anytime'] },
    { from: { cattle: 1 }, to: { food: 4 }, sourceId: 'Major_CookingHearth1', triggers: ['anytime'] },
    { from: { vegetable: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth1', triggers: ['anytime'] },
    { from: { grain: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth1', triggers: ['bake-bread'] },
  ],
}

export const Major_CookingHearth1 = defineMajorCard({
  meta: cookingHearth1,
})

export const Major_CookingHearth2 = defineMajorCard({
  meta: {
  ...cookingHearth1,
  id: 'Major_CookingHearth2',
  number: 4,
  cost: {
    fee: { clay: 5 },
    cards: { type: 'Major', list: ['Major_Fireplace1', 'Major_Fireplace2', 'Major_Fireplace3'] },
  },
  exchanges: [
    { from: { sheep: 1 }, to: { food: 2 }, sourceId: 'Major_CookingHearth2', triggers: ['anytime'] },
    { from: { boar: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth2', triggers: ['anytime'] },
    { from: { cattle: 1 }, to: { food: 4 }, sourceId: 'Major_CookingHearth2', triggers: ['anytime'] },
    { from: { vegetable: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth2', triggers: ['anytime'] },
    { from: { grain: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth2', triggers: ['bake-bread'] },
  ],
} satisfies CardSourceMetaInput,
})

export const Major_CookingHearth3 = defineMajorCard({
  meta: {
  ...cookingHearth1,
  id: 'Major_CookingHearth3',
  number: 12,
  cost: {
    fee: { clay: 6 },
    cards: { type: 'Major', list: ['Major_Fireplace1', 'Major_Fireplace2', 'Major_Fireplace3'] },
  },
  exchanges: [
    { from: { sheep: 1 }, to: { food: 2 }, sourceId: 'Major_CookingHearth3', triggers: ['anytime'] },
    { from: { boar: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth3', triggers: ['anytime'] },
    { from: { cattle: 1 }, to: { food: 4 }, sourceId: 'Major_CookingHearth3', triggers: ['anytime'] },
    { from: { vegetable: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth3', triggers: ['anytime'] },
    { from: { grain: 1 }, to: { food: 3 }, sourceId: 'Major_CookingHearth3', triggers: ['bake-bread'] },
  ],
} satisfies CardSourceMetaInput,
})
