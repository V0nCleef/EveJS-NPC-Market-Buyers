# NPC Market Buyers 0.1.32 verification

## EveJS 261130.2 compatibility

The market module no longer exposes its old local GameStore binding. The
bridge resolves the owning stock store explicitly. World transitions await
the supported grouped-save API. Wallet replies can precede their durable
save, so a grouped host's intent is acknowledged only after the exact owner,
command ID, type, fingerprint and success receipt appear in typed SQLite.
Missing, changed, duplicate or unreviewed receipt schemas remain blocked.
Stock leases and source/receipt guards are unchanged.

The durable history reconciliation shipped in 0.1.30 is retained: saturated
or evicted command receipts are resolved only through authoritative persisted
history with matching parties, wallet accounts and transaction identity.
Absent history is usable only inside conservative retention/capacity bounds;
ambiguous or unavailable evidence remains blocked. Money legs retain their
eviction safeguard. After a successful append, the grouped receipt barrier is
awaited outside SQLite, then intent acknowledgement and outbox completion are
committed together. An outbox failure rolls both bookkeeping changes back.

## Evidence and limits

All 31 existing public history-recovery regressions pass with Node SQLite
and the production better-sqlite3 driver. Focused grouped-save checks cover
uncommitted owner receipts, changed/duplicate proofs, unsupported schemas,
atomic outbox failure/retry and corporation ownership.

Windows Native synthetic runs exercise real personal/corporation placement,
inventory custody, funding, wallets, escrow/tax, corporation history accounts,
lost history and money/daemon acknowledgements, cold restart and idempotent
replay. Enabled update commit/rollback preserves copied database/WAL bytes,
settings, budgets, figures, command keys, history and pending journals. See
the release notes for the final counts and exact public artifact digests.

Windows Native 261130.2 is the tested new target. Older reviewed stock routes
remain; the focused legacy controls are reported with the release. A user
also confirmed ordinary Windows Native play. This is not a full scale soak,
an exhaustive abrupt-power-loss test, or a claim that every client UI path
was exercised.

Linux x86_64 Native and Linux amd64 Docker retain their reviewed source,
payload and lifecycle routes. Linux/Docker purchase/restart and image/peer
runtime qualification remain incomplete because the isolated QA environment
exhibited clock discontinuities and stock owner-lease failures. No leases,
clocks or financial guards were relaxed. Proton and Steam Deck gameplay are
not verified. Do not treat metadata support as completed runtime coverage.

## Updates and saved state

0.1.32 is newer than the locally used 0.1.31 compatibility package. Exact
reviewed public 0.1.30 and 0.1.31 financial identities are retained; edited
or unknown same-version sources cannot pass by their version number alone.
Enabled updates preserve in-flight records for normal recovery with identical
keys and payloads. Updating does not itself execute wallet recovery.

For a distinct source identity requiring a staged offline replacement,
require exact source review, coherent backups and no pending operation,
saga, wallet intent, funding, history outbox, orphan recovery, unfinished
wallet batch, world fill/hold, active owner or unapplied save/event backlog.
Use the Launcher's guarded disable/quarantine/import/enable and fingerprint-
checked rollback paths. Never erase rows, edit identity hashes or rename
loader files manually to bypass a refusal. Existing terminal history and
open orders must remain intact.

World schema 35 requires the stock offline paired-save migration to 36 before
starting 261130.2. The mod does not migrate worlds. Preserve GameStore, Market
and Buyers state plus required WAL/SHM together. Starting an enabled mod may
recover pending operations even when buying is paused; saved enabled buying
can also enqueue purchases on the next server start.

## Native source provenance

All 18 pristine Market compiler inputs match between reviewed 261126.2 and
261130.2. Windows, modern Linux and legacy Linux binaries are reused exactly;
no Rust rebuild is claimed. Corresponding open source is included. Shared
source-directory names retain their 2611253 provenance. No private worlds,
financial databases, client archives, credentials or runtime reports are
distributed with the release.
