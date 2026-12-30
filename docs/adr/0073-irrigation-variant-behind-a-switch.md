# 73. Irrigation is a Game Variant behind a build-time switch

- Status: Accepted
- Date: 2026-12-30

## Context

*Irrigation* is an expansion of the 2026 *Agricola: Special Edition*. It adds canals, water on fields and pastures, fruit, fruit trees, cider, twelve mills, two major improvements and its own minor improvements (the W deck). It changes sowing, harvest, breeding and scoring of the base game, and the owner wants it to be playable together with Farmers of the Moor.

The rules arrive in several pull requests. A game that has canals but no water rules for sowing or breeding is not Irrigation, so players on main must not start one before the series is complete. The W deck waits for the printed cards.

## Decision

- **Explicit runtime path.** `enableIrrigation` is a Game Variant option like Farmers of the Moor (ADR 0007). It is present on `GameState` only when true, so a retained game reads as a game without Irrigation and needs no migration. State that takes part in base rules lives on `PlayerState`.
- **Canals are edges.** `PlayerState.canals` lists edge IDs of the shared farm geometry, the IDs fences use. A canal is not a fence: both may lie on one edge, a canal closes no pasture, and a pasture may be crossed by one. `undefined` means the player has no water rules; `[]` means no canal has been built.
- **The river is geometry, not state.** It is the right border of the printed farm (`riverEdgeIds`). It counts as one canal for each space that touches it.
- **One owner for water.** `shared/domain/canals.ts` answers how much water a space has, which edges can be built next and whether a selection is legal. Later rules ask it; none counts edges itself. The client uses the same query to offer edges, and the server validates the committed selection.
- **Supply is limited.** 60 canals exist for all players together, and none can be built once they are used up.
- **Canals and rooms.** No canal runs between two adjacent rooms: a selection that would do so is rejected, and a room is not offered next to a room across a canal.
- **Building canals is one leaf.** `build-canals` takes its price and its limit from `actionContext.exactCost`, so an action space, a card or a mill can grant canals at any price, including free. It pays through the ordinary internal payment child.
- **Food on fields is its own number.** Sowing grain or vegetables on a field puts 1 food on it for each of its water sides, in `Field.food`. It is not a crop stack: the top crop, the empty-field test and cards that read harvested crops see the same field as before. The player takes 1 food per field in each field phase, and all of it when the last crop leaves the field in any way. A field that gives only its food, because `E112_GrainThief` leaves the grain there, still counts as harvested. Food is a Good, so cards that count the goods on a field (`C008_PlantFertilizer`, `D032_WoodRake`, `D071_Changeover`) or in a harvest (`G167_BargainingHarvester`, `CWM078_FarmSchool`) count it, and a card that discards all goods from a field discards it as well (`C018_RollOverPlow`, `H002_HouseExtension`).
- **Water decides what can be sown.** A field needs water at the moment of sowing: a field tile, and a pasture that a card turns into a field (`B072_LoveforAgriculture`), which is one field with the water of all its spaces for every card that sows there. Card fields, and spaces that a card opens for planting without making them fields (`M111_NoTillFarming`, `H118_LandscapeArchitect`), need none and hold no food; the owner decided this for the latter, because the rulebook limits field tiles only. A field that is already sown stays harvestable.
- **Breeding is counted per pasture.** `breed` keeps one litter per animal type, whose size is the sum over the pastures: one birth for each pair, up to the number of canals next to the pasture. A canal between or through the spaces of one pasture counts once, the river once for each space. Animals in the house, in unfenced stables and on cards do not breed, and a card animal that counts for breeding (`F083_Ram`) adds nothing because it is in no pasture. Every breeding goes through this leaf, so cards that breed outside the harvest follow the same rule. A card that lowers the number of parents (`E084_DollysMother`) lowers it in each pasture.
- **Moving animals becomes a decision.** In the base game the position of animals does not matter until they lack room, so players have no command for it. Here it decides the births. The anytime action `rearrange-animals` and one prompt before harvest breeding open the ordinary reorganize step. The anytime action is there while an animal stands away from water or the player has two watered pastures, because a later action may breed as well; it never holds up a turn. The prompt appears only while another arrangement would give more newborns, and it respects pastures that a card keeps empty (`E033_BeaverColony`, `E036_HerbalGarden`).
- **With Farmers of the Moor.** Both variants add their action spaces, their major improvements and their player state independently. A Farmyard Extension placed beyond the right border lies across the river: the river stays where it is and gives water to the spaces on both sides. The Classic Card Edition rejects Irrigation, as it rejects every other expansion.
- **One switch.** `IRRIGATION_ENABLED` in `shared/contract/irrigation.ts` is `false` on main, and a guard test asserts it. It gates only new rooms and the lobby and solo options. Loading, continuing, reconnecting to and replaying an Irrigation game never ask it. The fixed development rooms open Irrigation with `./restart-local.sh --irrigation`, alone or with `--moor`.

## Consequences

- Session tests run Irrigation games on main, alone and with Farmers of the Moor, while players cannot create one.
- Turning the switch on needs the complete rules: water for sowing, harvest and breeding, fruit, trees and cider, scoring, mills and the two majors.
- The Workshop sandbox, the opening-facts analytics and their dashboards do not know Irrigation yet. They follow with the change that turns the switch on.

## Alternatives

- **A canal type of `FenceSegment`.** Fence limits, enclosure, borrowed fences and every card that counts fences would need an exception, and an edge could not hold both.
- **Storing the river as three canals.** Scoring counts built canals only, and the supply and the canal limit would need an exception.
- **A long-lived branch until the expansion is complete.** The series touches sowing, breeding, harvest and scoring, which change often on main.
