# 74. Fence legality follows enclosed spaces and shared sides

- Status: Accepted
- Date: 2026-12-31

## Context

[Issue #2462](https://github.com/titanxxh/open-agricola/issues/2462) exposed two gaps. One closed pasture could make a loose fence legal, and two pastures meeting at a corner could count as adjacent. Checking fence endpoints also rejected a complete divider ending at two natural borders. The [revised rules, page 8](https://www.lookout-spiele.de/upload/en_agricolare.html_Rules_Agricola-RE_EN.pdf#page=8) require enclosure and adjacency and permit dividing a pasture.

## Decision

- Every new segment must border a final enclosed region. A divider qualifies only if the spaces on opposite sides end up in different regions. This applies to ordinary fences, borrowed fences and palisades.
- Each newly enclosed space must reach an old enclosure through shared sides. With no eligible old enclosure, all new spaces must form one group. Existing groups can remain separate. An old loose segment cannot anchor a new group.
- A Nature Reserve enclosure can anchor an extension before it becomes a pasture. Special Pasture waives adjacency for its own build. Later builds may extend either group.
- An Eel Farm marker closes a side without occupying a pasture space. A pasture enclosed solely by markers has no accessible neighbor, so it leaves the first physical group free to start elsewhere. A player can build on a natural side immediately or later, paying and consuming a piece normally. This alone creates no new pasture. A build restricted to one area cannot use that permission to add fences elsewhere.
- Overhaul and Mini Pasture ask for a cancellable layout before purchase. Overhaul projects removal of the player's own ordinary fences, retains borrowed fences and palisades, and requires room for all animals ([ADR 0057](0057-fencing-never-removes-animals.md)). Only surviving enclosures anchor rebuilding. The server checks the submitted layout and reserves its cost before charging or passing the card. The ordinary fence action revalidates and builds that layout after purchase.

## Consequences

A player can retry a rejected purchase layout without changing the farm. There is no search for alternative partitions on the purchase menu. Actions that require a legal continuation still search until they find one. When the player can build at most two segments, each new endpoint must meet another segment or a natural border. This filters candidates before the full enclosure and payment checks.

Existing segments stay in place. Every new submission uses these rules, including a pending payment after an upgrade. There is no fallback for an old layout that no longer admits a legal completion.
