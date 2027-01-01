import { afterEach, describe, expect, it } from 'vitest'
import { catalogCardDefinitions } from '../../shared/cards/catalog.generated'
import { classicCardDefinitions } from '../../shared/cards/classic-catalog.generated'
import { majorCardDefinitionsList } from '../../shared/cards/major/generated'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { choose, playImprovement, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, graze, playMinor } from './_helpers/single-card-session'

const id = 'G047_CrystalBall'
afterEach(disposeCardSessions)

const PLACES_FUTURE_ROUND_GOODS = [
  'A043_FarmyardManure', 'A044_PondHut', 'A045_FireProtectionPond', 'A046_ClawKnife', 'A047_Trellises',
  'A069_LargeGreenhouse', 'A074_StableTree', 'A111_WallBuilder', 'A120_ClayHutBuilder',
  'B041_Hauberg', 'B043_Chophouse', 'B044_ChickStable', 'B045_StrawberryPatch', 'B046_ClubHouse', 'B047_HerringPot',
  'B060_BrewingWater', 'B065_GrainDepot', 'B066_SackCart', 'B069_PottersMarket', 'B074_ThickForest', 'B076_Ceilings',
  'B078_ReedBelt', 'B084_AcornsBasket', 'B093_Confidant', 'B096_TreeFarmJoiner', 'B107_Manservant', 'B119_Lumberjack',
  'B125_EstateWorker', 'B157_Salter', 'B164_SheepWhisperer',
  'C043_FarmBuilding', 'C044_ChickenCoop', 'C045_Stew', 'C046_Mandoline', 'C047_GardenClaw',
  'C064_CornSchnappsDistillery', 'C065_Granary', 'C074_PrivateForest', 'C077_ClaySupply', 'C078_ReedHattedToad',
  'C079_StoneCart', 'C118_WoodCollector', 'C166_CattleWhisperer',
  'D040_Cesspit', 'D041_HorseDrawnBoat', 'D043_Hutch', 'D044_ForestWell', 'D045_SheepWell', 'D046_PelletPress',
  'D047_Churchyard', 'D057_WholesaleMarket', 'D067_ReapHook', 'D069_SmallGreenhouse', 'D078_ReedPond',
  'D106_WhiskyDistiller', 'D111_InteriorDecorator', 'D120_ClayDeliveryman', 'D147_TrapBuilder',
  'E041_MuddyWaters', 'E042_WaterGully', 'E043_BarnCats', 'E044_FodderBeets', 'E045_FruitLadder', 'E046_WaterlilyPond',
  'E047_SyrupTap', 'E104_SpiceTrader', 'E108_BlackberryFarmer', 'E119_LandHeir', 'E120_ScrapCollector',
  'E139_BunnyBreeder',
  'F043_StarClassificationMeal', 'F044_Haystack', 'F045_UndisturbedPond', 'F046_Orchard', 'F065_Cornrick',
  'F070_FlowerPots', 'F084_ParForceHunting', 'F109_BreadCarrier', 'F111_DrinkerOfAbsinthe', 'F112_GrainSpeculator',
  'F142_SiloGirl', 'F143_StoneDeliveryman',
  'G043_FoodStorehouse', 'G044_Potatoes', 'G045_OvergrownPond', 'G046_BeanHole', 'G052_BananaTree', 'G054_TideMill',
  'G072_MyCabbage', 'G074_Sapling', 'G108_RentKeeper', 'G114_Synergizer', 'G138_EmployeeOfTheMonth', 'G140_Acater',
  'H043_CarpPond', 'H044_Dovecote', 'H045_GoosePond', 'H046_MarketWell', 'H047_AnimalPen', 'H078_ReedKnife',
  'H104_KitchenMaid', 'H117_WoodDeliveryman', 'H144_ReedCollector', 'H164_MasterShepherd',
  'M056_PeatCuttingRights', 'M075_FuelStorage', 'M076_Flatboat', 'M077_DryingField', 'M078_Barge', 'M079_PeatSled',
  'M094_PeatBath', 'M131_CattleStall',
  'W029_SeasonalFruit', 'W041_RiverPebbles', 'W042_PrototypeSower', 'W045_RiversideGranary',
  'CFL004_EducationalBuilding',
  'CWM008_BreadCarrier', 'CWM043_ResourceLender', 'CWM044_SiloGirl', 'CWM062_BackyardWell', 'CWM073_DiamondMine',
  'CWM082_FlowerPots', 'CWM089_HomeGarden', 'CWM100_PlumPatch', 'CWM111_UndisturbedPond', 'CWM114_WineCloset',
  'Major_Moor_RidingStables', 'Major_Well', 'Major_Well2',
]

const session = (seat: number, configure: (actor: PlayerState, state: GameState) => void) =>
  cardSession({ reveal: ['major-improvement'] }, (player, state) => {
    state.currentPlayerIndex = seat
    player.minorPlayed = [id]
    for (const each of state.players) each.resources.food = 5
    configure(state.players[seat]!, state)
  })

describe('G047 Crystal Ball', () => {
  it('gives 1 food when another player plays a card that places goods on future round spaces', () => {
    const r = playOccupation(session(1, actor => { actor.occupationHand = ['C118_WoodCollector'] }), 'C118_WoodCollector', 1)
    expect(r.state.players[1]!.occupationPlayed).toContain('C118_WoodCollector')
    expect([goodsOf(r, 0).food, goodsOf(r, 1).food]).toEqual([6, 5])
  })

  it('counts its owner\'s card that places goods only later, while it places nothing yet', () => {
    const s = session(0, actor => {
      actor.minorHand = ['A043_FarmyardManure']
      graze(actor, 'sheep', 1)
    })
    const r = playMinor(s, 'A043_FarmyardManure')
    expect(r.state.players[0]!.minorPlayed).toContain('A043_FarmyardManure')
    expect(r.state.futureMeeples.filter(entry => entry.cardId === 'A043_FarmyardManure')).toEqual([])
    expect(goodsOf(r).food).toBe(6)
  })

  it('counts a built Well', () => {
    const r = playImprovement(session(1, actor => { Object.assign(actor.resources, { wood: 1, stone: 3 }) }), 'Major_Well', 'major-improvement', 1)
    expect(r.state.players[1]!.improvements).toContain('Major_Well')
    expect(goodsOf(r).food).toBe(6)
  })

  it('counts a card played during another card\'s action once', () => {
    const s = session(1, actor => {
      actor.occupationHand = ['A096_TaskArtisan']
      actor.minorHand = ['A043_FarmyardManure']
      graze(actor, 'sheep', 1)
    })
    let r = playOccupation(s, 'A096_TaskArtisan', 1)
    const accept = r.interaction.stateId === 'wait' ? r.interaction.request.options?.find(option => option.value !== '__skip__') : undefined
    r = choose(s, r, accept!.value)
    if (!r.state.players[1]!.minorPlayed.includes('A043_FarmyardManure')) r = choose(s, r, 'A043_FarmyardManure')
    expect(r.state.players[1]!.minorPlayed).toContain('A043_FarmyardManure')
    expect(goodsOf(r).food).toBe(6)
  })

  it('ignores cards that place no goods on future round spaces', () => {
    const stables = playOccupation(session(1, actor => { actor.occupationHand = ['A089_StablePlanner'] }), 'A089_StablePlanner', 1)
    expect(stables.state.players[1]!.occupationPlayed).toContain('A089_StablePlanner')
    expect(goodsOf(stables).food).toBe(5)
    const fireplace = playImprovement(session(1, actor => { actor.resources.clay = 2 }), 'Major_Fireplace1', 'major-improvement', 1)
    expect(fireplace.state.players[1]!.improvements).toContain('Major_Fireplace1')
    expect(goodsOf(fireplace).food).toBe(5)
  })

  it('marks exactly the cards whose text places goods on future round spaces', () => {
    const marked = [...catalogCardDefinitions, ...classicCardDefinitions, ...majorCardDefinitionsList]
      .filter(card => card.placesFutureRoundGoods === true)
      .map(card => card.id)
    expect(marked.sort()).toEqual([...PLACES_FUTURE_ROUND_GOODS].sort())
  })
})
