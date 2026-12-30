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
