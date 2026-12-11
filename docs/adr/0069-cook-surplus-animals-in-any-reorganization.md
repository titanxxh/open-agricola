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
- Breeding records how many of its own animals each litter needs as parents (`harvestBreedParents` for the harvest, `NonHarvestBreedPlacement.parentAnimals` for other births). Card threshold changes (for example Dolly's Mother's single sheep), virtual breeders (Ram) and excluded animals (Gift Table, Bog Pony) are taken into account. Animal-to-food recipes may never leave a species below its parents plus newborns while that protection applies: during the harvest breeding phase, and while births outside the harvest are unsettled. A species whose newborns were not housed has no protected parents. Other animals, including species that did not breed, stay cookable.
- A retained game paused in breeding before parents were recorded keeps the previous rule: no animal cooking for that player until the protection ends.
- The acquisition origin no longer gates anything and is no longer tracked.

## Acceptance

- Session tests cover keeping a newly acquired cattle and cooking the housed sheep from a work action and from a round-start delivery, lost-capacity reorganization, a restored resource-change reorganization, breeding with sheep beyond the protected count, a non-bred species during breeding, Dolly's Mother, spring births in Through the Seasons, and a retained breeding state without recorded parents.
