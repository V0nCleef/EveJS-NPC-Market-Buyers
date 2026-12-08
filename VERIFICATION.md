# NPC Market Buyers 0.1.33 verification

## Dashboard and cancellation pass (2026-12-08)

Windows Native, EveJS 261130.2, Node 26.13.1 and the unchanged released market
payload were tested in a separate headless GridCheck world. No physical client,
played installation was used.

- 400 synthetic active sell orders across two characters; all 200 displayed
  contexts for the 300-order character resolved in both price modes, including
  all 180 contexts beyond the old preview limit. Waiting/failed lookups remain
  separate from genuinely unavailable prices. HTTP work stays bounded.
- An injected conditional-fill transport failure kept the exact pending key,
  custody and balances through a three-day simulated retry. A healthy market
  worker no longer hides the blocked recovery state. Normal recovery settled or
  compensated the original operation without a new draw or journal clearing.
- Native cancellation from Amarr returned unsold Jita goods to Jita. Another
  character was refused. Repeating cancellation duplicated neither goods nor
  ISK. A partial fill sold 2 units and returned 98 of 100 units on cancellation.
- Cancellation during an unknown fill stopped the order but retained escrow
  behind the existing terminal-return guard. The native RPC can report a
  deferred return; the dashboard refreshes even after that uncertain response.
- Remaining scale orders were cancelled through the same stock RPC. This pass
  tests 400-order previews and cancellation/conservation; it does not claim a
  second complete 400-order purchasing soak. The prior full purchasing evidence
  applies to the byte-identical financial engine and payload.
- 85 client contract tests, 14 dashboard/local-pricing tests and all 31 public
  history-recovery regressions with both SQLite paths passed. Eight-language
  catalogue, Python 2 grammar and payload/source checks passed.

The engine, settlement, adapter, statistics, store, batching, policy and quote
provider retain their 0.1.32 bytes. There is no force-clear, fallback payment or
custom cancellation refund path. The guarded updater adds only the exact
reviewed public 0.1.32 financial identity. Linux/Docker purchase coverage and
visible in-client acceptance are not extended by this headless Windows pass.

## Upgrade with 300 existing open orders and a blocked purchase

The real launcher enabled-update path upgraded public 0.1.32 to 0.1.33 on a
stopped synthetic Windows Native / EveJS 261130.2 installation. The setup had
300 open orders (301 units) and one pending partial fill whose Native market
commit succeeded but acknowledgement was deliberately lost. Three simulated
days of retries kept the same key, custody and balances.

All three paired databases and existing WAL/SHM files were byte-identical across
the offline update. Restarting with the transport fault still present retained
the 300 order IDs, prices, issued times, buy settings, balances and original
draw. The dashboard state correctly reported blocked recovery despite a healthy
worker. The update does not clear an unresolved settlement or manufacture proof.

Removing only the simulated transport fault let the ordinary scheduler recover
and resume buying automatically. All 300 original orders filled in 24.7 real
minutes without relisting, manual recovery, reset draws or settings changes.
The original Native fill receipt remained unchanged and settled once. Native
fill units, settled units and acquired goods all matched the 301 entered units;
the seller retained all pre-existing assets, and wallet growth equalled gross
minus tax to the cent. No pending financial work, escrow or institutional cash
remained. SQLite integrity passed for all three databases.

Only one initial chance sample was fixed to select the partial-fill setup; it
was persisted and not repeated after restart. Subsequent buying used ordinary
randomness. Only the Buyers clock and marked QA grouped-save scheduling delay
were accelerated; native wallet/inventory/receipt and lease semantics remained
intact, including the stock heartbeat/retry constant. The release keeps the
qualified runtime and native payload bytes; release documentation is updated.

This is headless Windows Native evidence. It does not extend physical-client,
Linux/Docker purchase or live TQ API coverage. Prices use a deterministic
captured public average feed. No played installation was changed.

## Retained 0.1.32 verification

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
