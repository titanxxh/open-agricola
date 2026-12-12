# Legacy Boar Spear exchange fixture

`legacy-boar-spear-exchange.json.gz` holds `{ producer, snapshot, interaction }`: a `serializeSessionSnapshot` result and the interaction it showed, written by the Session at commit `929f31e4b`, before #2230 added the basic grain and vegetable conversions to every anytime exchange catalog.

Setup: seed 42, four players, round 14, seat 0 with `E053_BoarSpear` played, 1 grain, 1 vegetable, no food, two workers at home and one boar on `pig-market`. Seat 0 takes `pig-market`, places the boar in the house and accepts the `E053_BoarSpear` offer. The snapshot rests on the card's exchange choice, whose stored option `trade:0:1` is boar → 4 food.

`server/__tests__/basic-conversion-anytime-session.test.ts` restores the snapshot and accepts the stored option. The card's `tradeIds` recipe must keep index 0 after the basic conversions join the catalog.

To regenerate, check out the producer, run `pnpm run build:cards-manifest`, drive the commands above through `createWorkSession` and public `GameSession` commands, and gzip the JSON.
