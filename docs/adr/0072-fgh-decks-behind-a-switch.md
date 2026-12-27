# 72. F/G/H decks behind a build-time switch

- Status: Accepted
- Date: 2026-12-20

## Context

The owner has the printed F, G and H decks: 252 minor improvements (F001–F084, G001–G084, H001–H084) and 252 occupations (F085–F168, G085–G168, H085–H168). They are revised-edition cards. Their faces were transcribed and checked against the scans, and the owner wants all of them in the game now with full metadata, while their behaviour is implemented card by card later. They must not reach players on main before their behaviour exists. Until 2026-12-27 only pre exposed them, as it does the classic edition (ADR 0049).

## Decision

- **Revised decks, not an edition.** F, G and H are revised decks next to A–E. Card IDs follow the printed number, for example `F001_ChangingPlans`; the Card Source lives in `shared/cards/F|G|H/`. They are not a Card Edition: a revised game may deal them together with A–E, and ADR 0050 still applies.
- **Definitions first.** Each card has its full printed metadata: name, category, text, cost or alternative costs, VP, bonus-point marker, prerequisite, player count, passing, and the baking and cookery badges. Implementations are added card by card; until then a card has `implemented: false` and no impl, so the deal pool never contains it.
- **One switch.** `FGH_DECKS_ENABLED` in `shared/contract/fgh-decks.ts` gates exposure only, and a guard test asserts its value. It was `false` on main until 2026-12-27; the owner then opened the decks for formal releases with 484 of the 504 cards implemented:
  - the revised deck list used to deal rooms, the browser sandbox and the Workshop sandbox (`exposedRevisedDeckIds`);
  - the F, G and H groups in the encyclopedia.

  Lookups by ID, the generated catalog and the client manifest always include F/G/H, so tests and the debug sandbox can reach them with the switch off.
- **Revised ID ranges include F–H.** Display numbers, dev input (`F001`), card-field coordinates (F=6, G=7, H=8 after A–E) and the card-source checks accept decks A–H.
- **Art in the asset repository.** The 504 card faces are generated for this project, not scans, and live at `assets/revised/deckF|deckG|deckH/<number>.png` like the A–E faces.

## Consequences

- The manifest and the language packs grow by 504 cards on main.
- A new revised game that names no decks deals A–H. The encyclopedia lists all 504 cards, including those not implemented yet; they are never dealt.
- An implemented F/G/H card enters the revised deal pool only where the switch is on.
- `officialCardPool: 'default-implemented-A-E'` keeps its name. With the switch on, the default pool also holds implemented F/G/H cards.

## Alternatives

- **A separate edition like classic.** Games would deal only F/G/H. The owner chose revised decks that mix with A–E.
- **Adding the cards only once implemented.** Metadata, translations and the encyclopedia would arrive piecemeal, and the transcription would live outside the repository.
