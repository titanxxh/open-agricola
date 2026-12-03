# 60. An ended game gets one static public Replay package

- Status: Accepted
- Date: 2026-12-02
- Builds on: [ADR 0011](0011-bounded-authoritative-state-delta-replays.md) (archive format, unchanged) and [ADR 0053](0053-replays-are-retained-for-seven-days.md) (seven-day retention, unchanged)

## Context

Public Replay reads decompress, rebuild, verify and serialize archive rows for every request. In #2110, players scrubbing a 933-step Replay filled the event loops of both instances. v0.13.1 added limits, cancellation and lease protection, but each request still repeats work whose result never changes after the game ends.

An offline benchmark used a local four-player game with about 1 MB per Frame. Reading 64 consecutive steps downloaded 393 KB of gzip with 16-step segments, 202 KB with 32 and 107 KB with 64. A cold jump downloaded 103–107 KB in all three cases. Real phones, PostgreSQL and generation during live play were not measured.

## Decision

After a game ends, the server builds one immutable Public Replay Package. It then serves stored bytes, and the browser decodes and plays them.

### Scope and versions

- Only games opened after the release get a package. Both normal completion and consensual termination qualify. Older games, including those in progress at the release, keep the v1 interface.
- The archive version does not change. A separate public package version is locked with the Viewer Build when the game opens. A game without that version uses v1.
- ADR 0011 still defines what is recorded and how. The authoritative archive's write format does not change.

### Generation

- A job is stored in the database and runs in the background in its own child process, which exits when the job ends. The app streams compressed rows to it and does all database work. It continues after a restart. Until it finishes, the Viewer says the Replay is being prepared.
- A database lock allows one generating instance at a time. Games are processed one by one.
- A failed job is retried three times. If it still fails, the Viewer says the Replay is unavailable and an alert fires. The server does not fall back to per-request decoding.

### Package contents

- Each Public Package Segment starts with one full state, including history up to that step. The rest are changes between neighboring states.
- Segments are independent of archive checkpoints. The starting limit is 64 steps. A segment ends early when its uncompressed size would pass 4 MiB.
- A single Frame over 4 MiB gets its own segment, up to 20 MiB. A larger Frame is marked unavailable and playback skips it.
- Names are replaced by seat placeholders. The manifest holds the name table, so renaming or deleting an account never requires a rebuild.

### Integrity and share links

- Generation verifies every original archive hash once. The manifest records each step's original archive hash and the damaged segments. Playback skips to the next intact segment. The client does not recompute hashes.
- The client checks a share link's `roomId + stepNo + frameHash` against the manifest. New games do not request the Anchor endpoint; v1 keeps it. Bug Report evidence still reads the original archive.

### Storage and delivery

- Gzip bytes are stored in a new PostgreSQL table by `roomId` and segment number. They are sent unchanged with `Content-Encoding: gzip`.
- Each playback fetches the manifest first. It is not cached, or cached very briefly. Segment URLs contain a content hash and have a long cache lifetime.
- The manifest and segment endpoints both check takedown and expiry. Content already saved in a browser cannot be recalled.
- Packages are removed with the seven-day Replay retention of ADR 0053.
- Daily backups exclude packages. After a database restore, packages are regenerated for games within the seven days.

### Playback

- The Viewer fetches the next segment near the end of the current one. At most one such request is in flight, and scrubbing cancels it.
- The Viewer keeps only the current Frame and patches.

### Release

- The feature ships in one release, not as a dormant capability enabled later.
- If the server returns to the previous version, games in progress must still be playable. Replays of new games cannot open until it is upgraded again. They still expire after seven days.

### Acceptance budgets

These are starting values to be measured.

| Area | Budget |
|---|---|
| Generation of one game | 5 minutes from the start of its generation, at most 300 MiB extra memory |
| Queue time | Recorded separately; alert above 15 minutes |
| Live play during generation | 95% of plays delayed by at most 50 ms; no lease heartbeat failures (30-second lease, 8-second heartbeat timeout) |
| Mid-range phone on 4G | First picture within 3 seconds, jump within 1.5 seconds, at most 200 MiB memory |

If the phone budget is missed, segments become 32 steps.

## Consequences

- Reading a new game's Replay does no archive decoding on the server.
- A Replay is not available at once after the game. A failed generation makes it unavailable instead of slow.
- PostgreSQL temporarily stores a second, derived copy that can be rebuilt from the archive.
- v1 reading remains for older games.

## Alternatives considered

- **Computing 16- or 32-step windows per request, even as a first release:** the server repeats the same work, and larger windows make cold jumps cost more CPU.
- **A worker thread instead of a child process:** built and measured first. With eight busy rooms, the two app processes used 366–415 MiB more, over the 300 MiB budget. After the thread ended, the app kept part of that memory. A thread also shares the app's fate: when it reached its memory limit or was stopped while creating a zlib stream, Node 24 aborted the whole app. A child process returns all memory on exit, and its crash is only a failed attempt.
- **A child process that reads and writes the database itself:** it would need credentials, its own connections and a second copy of the claim checks. Streaming one row at a time adds little memory to the app.
- **Falling back to per-request decoding when generation fails:** returns the load that caused #2110.
- **Aligning segments with the 16-step archive checkpoints:** downloaded about 3.7 times as much in the 64-step benchmark.
- **Putting names in segments:** renames and account deletion would require rebuilding packages.
- **Client hash verification:** generation already verifies the archive hashes once.
- **Backing up packages:** they can be regenerated from the archive.
- **Shipping the capability first and enabling it in a later release:** the owner rejected two releases and accepted that new Replays cannot open on the previous version.

Converting older games' segments over 20 MiB and changing the archive write format are out of scope. The decisions were confirmed in [#2127](https://github.com/titanxxh/open-agricola/issues/2127), following #2110.

## Prerelease amendment

Prerelease serves the same packages privately ([ADR 0042](0042-experimental-feature-availability.md)). The routes require current access, nothing is cached, and the Viewer reads only through the authenticated parent bridge. A Viewer Build must declare which package versions it reads over that bridge before a prerelease room can lock one.
