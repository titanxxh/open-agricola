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
- Breeding records how many of its own animals each litter needs as parents (`harvestBreedParents` for the harvest, `NonHarvestBreedPlacement.parentAnimals` for other births): the breeding threshold, less the breeders that cards add (Ram) and the hosted animals of other players (Night Pasture). Card threshold changes (Dolly's Mother's single sheep) apply. Animals that cards exclude from breeding (Gift Table, Bog Pony) are never parents, even when another card adds a breeder at the same time. Cards that enlarge the litter (Shepherd, Livestock Keeper) protect every newborn.
- Animal-to-food recipes may never leave a species below its parents plus newborns while that protection applies: during the harvest breeding phase, and while births outside the harvest are unsettled. A species whose newborns were not housed has no protected parents. Other animals, including species that did not breed, stay cookable.
- The newborn placement minimum starts at the same number, parents plus litter. It no longer counts animals excluded from breeding, so a player may release or cook such an animal and still house the newborn with its parents. The minimum still follows later changes: an animal acquired during the placement raises it, and a payment that is not cooking, or a newborn moved to the Animal Nursery, lowers it.
- While the placement is open, the cooking floor is the smaller of parents plus litter and the current placement minimum. A newborn that left the farm for the Animal Nursery is therefore no longer counted, and an animal acquired during the placement is surplus. Cooking lowers the minimum only down to that floor: a player who cooks the surplus and then releases the parents has not housed the newborn, and a player who buys an animal and cooks it still has.
- Animals carry no identity, so a card that marks some of them as not breeding decides which one a payment spent. A reserve payment reports the animals it removed to the same card hook as a released animal (`onAnimalRemoved`), so Bog Pony's lying horses go first, as in every other payment. Gift Table keeps its sheep until the remaining sheep could not otherwise cover the parents plus newborns; then the Gift Table sheep is the one that was cooked or released, and the newborn stays.
- A retained game paused in breeding before parents were recorded keeps the previous rule: no animal cooking for that player until the protection ends.
- The acquisition origin no longer gates anything and is no longer tracked.

## Acceptance

- Session tests cover keeping a newly acquired cattle and cooking the housed sheep from a work action and from a round-start delivery, lost-capacity reorganization, a restored resource-change reorganization, breeding with sheep beyond the protected count, a non-bred species during breeding, Dolly's Mother, Shepherd and Livestock Keeper litters, Ram together with Gift Table, releasing or cooking the Gift Table sheep from the panel and from the Exchange Center, cooking a horse with a lying Bog Pony horse, releasing every sheep with a Gift Table sheep, cooking a sheep bought with Peat Boat during the placement, a newborn moved to the Animal Nursery, cooking the surplus and then releasing the parents, spring births in Through the Seasons, and a retained breeding state without recorded parents.
