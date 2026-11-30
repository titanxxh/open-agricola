# 56. Pastures retain counts per species

- Status: Accepted
- Date: 2026-11-29

## Context

Issue [#1998](https://github.com/titanxxh/open-agricola/issues/1998). `CWM084_FriendlyPastures` lets a pasture with a stable hold two species within its unchanged capacity. A pasture stored one `animalType` and one `animalCount`, so reorganization wrote a two-species assignment back as an empty pasture while resource totals kept the animals, and the Session asked for the same reorganization again. Nothing could cap a zone at two of three or four species: `allowedAnimalTypes` is a fixed list and `getInvalidAnimals` runs only for card zones. Fencing rebuilt every pasture from totals with one species each, and the pending-animal check compared counts with capacity only, so a pasture that lost its permission to mix kept an illegal assignment without a prompt.

## Decision

- A pasture keeps `animalType` and `animalCount` and adds `animalCounts` only while several species share it; then `animalType` is null and `animalCount` is the total. A one-species pasture is stored as before. `getPastureAnimalCounts()`, `withPastureAnimalCounts()` and `setPastureAnimalCounts()` in `shared/domain/pasture.ts` are the only readers and writers of species counts.
- A source lets a pasture zone mix species by setting `allowedAnimalType: null` in `onComputeAnimalZones`, as card zones already do. The zone field `maxAnimalTypes` caps the number of species; normalization, the accommodation search, prefill and reorganization validation all apply it. Capacity is shared by all species.
- Fence validation keeps the assignment of every pasture whose tiles did not change, fills new or reshaped pastures one species each and tops up pastures with spare room for a species they already hold. When refilling every pasture from scratch would house more animals, that layout wins, so keeping assignments never loses animals the previous rule housed.
- The pending-animal check counts what each zone may legally keep, after normalization, instead of raw counts clamped to capacity. Losing a stable or the source keeps resource totals and prompts a reorganization, where the player chooses which animals to keep (the rule of [ADR 0029](0029-loose-stables-retain-animal-species-and-count.md)).

## Consequences

- Statistics, payment, occupied-space scoring, horse detection and the cards that count one species in pastures read species through the pasture helpers.
- Retained games need no migration: no deployed build has offered mixed pastures, and a save without `animalCounts` reads as before. A game that has stored a mixed pasture and is restored by an older backend loses the second species from that pasture, keeps the resource totals and is asked to reorganize.
- A reshaped pasture is still refilled one species at a time; animals that do not fit stay for a reorganization ([ADR 0057](0057-fencing-never-removes-animals.md)).

## Alternatives considered

- A per-tile pasture assignment map like `stableAnimals`: it would replace the pasture's existing fields and need a migration for every retained game.
- A card zone stacked on each stabled pasture for the second species: zones cannot share capacity, and storing animals in card state loses the physical holder (ADR 0029).
