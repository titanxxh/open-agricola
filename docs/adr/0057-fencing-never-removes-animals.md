# 57. Fencing never removes animals

- Status: Accepted
- Date: 2026-11-30

## Context

Fence validation rebuilds the pasture assignment after every fence change. Until now it then set each animal total to what the new pastures and the other holders kept, so animals that did not fit left the game without a discard event or a reorganization prompt. A fence that divides a pasture can lower capacity, and the refill places one species per pasture, so a mixed pasture with `CWM084_FriendlyPastures` could lose animals that a legal layout still holds ([ADR 0056](0056-pastures-retain-counts-per-species.md)). The rules let the player choose which animals to release.

## Decision

- Fence validation assigns pasture animals and never changes animal totals. Animals it cannot place stay in the player's inventory.
- The Session's pending-animal check then asks the player to reorganize. The player places, cooks ([ADR 0069](0069-cook-surplus-animals-in-any-reorganization.md)) or explicitly discards them; a discard is recorded as `farm.animalDiscarded` with reason `noRoom`.
- `fencePolicy.preserveAnimalTotals` (`C001_Overhaul`) keeps its meaning: the farm with the new fences must house every animal, otherwise the fence is rejected with `ANIMAL_CAPACITY_INSUFFICIENT`. Every place counts: pastures with card capacity, stables, the house and cards. When the automatic assignment leaves an animal over but the farm has a place for it, the reorganization above follows.

## Consequences

- Every fence change that lowers capacity, with or without a card, now ends in a reorganization instead of a silent loss.
- No saved format changes. A retained game resumes under the new rule at its next fence action.

## Alternatives considered

- A fence settlement aware of card permissions to mix species: it would house more animals automatically but still removed animals without the player's choice.
