# 69. Cook surplus animals in any reorganization

- Status: Accepted
- Date: 2026-12-11
- Supersedes: [ADR 0048](0048-cook-reserve-animals-during-reorganization.md)

## Context

ADR 0048 let the animal reorganization panel cook only unassigned Pending Reserve Animals, and only when the reorganization came from an acquisition. A player who received a cattle with a sheep already in the house's pet slot could not keep the cattle and cook the sheep from that panel; the Exchange Center path was the only way. Reorganizations caused by lost capacity, a manual reorganization, or a retained game without the acquisition origin showed no panel at all.

The owner ruled on 2026-12-11 that every animal a reorganization leaves over may be cooked, except newborns from breeding. The revised rulebook (p. 9) also forbids cooking the parent animals during the breeding phase: "You are explicitly forbidden to turn the parent animals or the newborn into food during the breeding phase." The project previously applied that sentence as "no animal cooking during breeding" (#1158). BGA lets players cook parents as well; the owner chose the rulebook wording instead.

## Decision

- Every animal reorganization with the Exchange anytime action open offers **Convert to food**. The cookable count per species is the player's animals that the submitted draft leaves unassigned, so a player can move a placed animal out of the draft and cook it while housing a newly acquired one.
- Reorganization cooking pays from the reserve first and takes the rest from the farm, so housed animals are kept whenever the reserve covers the payment. The draft stays a client proposal; the player confirms placement separately after cooking.
- Animals carry no identity, so each unsettled birth is one explicit record per player (`harvestBirths` for the harvest, `nonHarvestBirths` for other births): per species, the player's own parents, the newborns, and the newborns kept off the farm. The parents are the breeding threshold, less the breeders that cards add (Ram) and the hosted animals of other players (Night Pasture). Card threshold changes (Dolly's Mother's single sheep) apply. Animals that cards exclude from breeding (Gift Table, Bog Pony) are never parents, even when another card adds a breeder at the same time. Cards that enlarge the litter (Shepherd, Livestock Keeper) add newborns.
- The record replaces the placement minimum that followed every change of the animal total. It changes only for a stated reason:
  - Cooking never changes it. An animal-to-food recipe may not leave a species below parents plus newborns on the farm while the protection applies: during the harvest breeding phase, and while births outside the harvest are unsettled. Other animals, including species that did not breed, stay cookable.
  - A payment that is not cooking spends the other animals first and then the parents. Exchange Batch validation applies the same change between its entries, so one batch gives the same result as its exchanges submitted one by one.
  - A newborn moved to the Animal Nursery stays in the litter and leaves the farm count, so it no longer takes a place in the cooking floor. It cannot leave the card, so it stays housed whatever the player releases afterwards.
  - An animal acquired during the placement changes nothing: it is neither parent nor newborn, and it may be cooked or released without affecting the newborn.
  - Confirming the placement keeps the newborns that fit beside the parents and drops the rest; released animals count as other animals first, then newborns, then parents, so the recorded parents drop to the animals kept. A species that keeps no newborn has no protected parents. The harvest record stays settled until the harvest ends, so the protection lasts for the rest of the breeding phase.
- Card markers for animals that do not breed follow the same order. A reserve payment reports the animals it removed to the same card hook as a released animal (`onAnimalRemoved`), so Bog Pony's lying horses go first, as in every other payment. Gift Table keeps its sheep until the remaining sheep could not otherwise cover the protected count; then the Gift Table sheep is the one that was cooked or released, and the newborn stays.
- A retained game saved in the previous format is converted when it is restored, including the snapshots that undo returns to: the required animals other than newborns become the parents, and cooking stays closed for that birth, as it was when the game was saved.
- The acquisition origin no longer gates anything and is no longer tracked.

## Acceptance

- Session tests cover keeping a newly acquired cattle and cooking the housed sheep from a work action and from a round-start delivery, lost-capacity reorganization, a restored resource-change reorganization, breeding with sheep beyond the protected count, a non-bred species during breeding, Dolly's Mother, Shepherd and Livestock Keeper litters, Ram together with Gift Table, releasing or cooking the Gift Table sheep from the panel and from the Exchange Center, releasing every sheep with a Gift Table sheep, cooking a horse with a lying Bog Pony horse, cooking the surplus and then releasing the parents, a sheep bought with Peat Boat during the placement and then cooked or released, one or every newborn moved to the Animal Nursery, releasing a parent of a newborn on the Animal Nursery, one batch that pays a parent, buys a sheep and cooks a sheep, a sheep paid for stone with and without other sheep, spring births in Through the Seasons, and a game saved in the previous format that is restored, refuses cooking and settles its newborn.
- A unit test covers the conversion of the previous format: an open harvest placement, a settled one, a placement outside the harvest, and a state already in the current format.
