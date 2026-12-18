# NPC Market Buyers qualification

## Release checks in 0.1.40

Launcher 2.0 supports updating 0.1.39 on Windows and Linux. The update retains the existing Market source and native payload. Managed Docker checks the installed package, launcher-owned image, helper and stopped project before proceeding. Keep a paired backup of the save, Market and Buyers history. If settlement is pending, preserve the receipts and resolve it first.

Isolated upgrade rehearsals covered enabled and disabled installations, interruption recovery and restart. The final client revision allows manual Lyra samples when automatic alerts are off. No new financial operation is required for a preview.

## 0.1.39

The decimal regression reproduces valid 9/10/20-billion-ISK balances being
rejected by .38. The fix adds exact canonical-decimal validation only after the
old fixed precision check fails. Previously accepted cent values and persisted
snapshot hashes remain unchanged. A 2,000-case signed cent-fraction sweep covers
billion balances through the stock ten-trillion wallet limit. Legacy credits,
debits and repeated proof restoration pass; malformed amounts, one-cent receipt
contradictions, capped results and mismatched parties remain refused.

Focused financial/recovery/anchor/compensation/update suites pass with both
SQLite paths, including all 31 published history recovery regressions. The exact
public .38 pending-update and rollback path preserves journals and owner anchors.
Native payloads, wallet-owner source contracts and other monetary guards remain
unchanged. The live installation was not changed by qualification.

Windows Native GridCheck first ran exact public .38 against a synthetic
9,000,000,000.03 ISK seller balance. Two attempts were rejected with the precision
error before moving money; the original sell order remained open. After the
stopped candidate swap and next check, .39 bought that same order without
relisting or rewriting the rejected history.

A second purchase used a 20,000,000,000.01 buyer and 10,000,000,000.04 seller.
The fixture lost the acknowledgement only after the seller credit was proven
durable, then stopped. One exact authority receipt was removed only from this
synthetic stopped database, with matching legacy proof and wallet rows retained.
Ordinary restart restored that exact receipt as a duplicate, kept its original
journal transaction ID and finished settlement. Seller gross/tax and buyer debit
matched exact cents; the buyer was not debited again. A further restart preserved
operation, funding, intent, sale, wallet, inventory, order and fill snapshots.
Each seller's pre-existing inventory remained intact and the institutional buyer
received exactly one granted/sold unit per case.

## Linux Native and Docker

The same immutable runtime passed headless GridCheck on Ubuntu 24.04 WSL2
Native AMD64 and Debian 12 Docker AMD64, both with Node 26.13.1 / EveJS 261130.2.
Native used the normal guarded install/verify and exact-input ELF Market daemon.
Docker used persistent data, a separate private Market peer and real
source/financial/image/peer/physical-database attestation. Recovery and repeat
ran in fresh server containers, with Market restarts. No published ports were
used. Each lane's 93 package members matched the qualified archive; this release
changes only publication documentation from that archive.

Both lanes settled the billion-ISK balances above. The seller's existing
inventory stayed intact and each buyer received one unit per sale. Following
a lost acknowledgement and the stopped removal of one exact authority receipt,
normal startup restored the matching legacy proof with its original journal ID
and no second payment. A repeat restart changed no wallet, item, order, fill or
financial-journal snapshot. Each payment leg retained one authority and one
legacy receipt. All intents were acknowledged, native saga cleared, World
escrow fills/terminal holds empty, and all paired databases passed quick_check.

Linux focused checks passed 113/113 with Node SQLite and 113/113 with production
better-sqlite3, including all 31 public history regressions each. Native lifecycle
checks passed 9/9. Windows focused financial/update checks passed with both
SQLite paths, plus exact public .38 pending-update/rollback and older-stack
regressions. Source, payload and release-package checks remain required.

Fixtures used captured quotes, winning draws and Buyers-only due-time jumps;
World/wallet timers and money/source guards remained real. Early QA attempts
hit an NTP/VM clock conflict; the isolated QA time service was temporarily
stopped for a stable clock, then restored. Fixture setup/scheduling and process
reaping were corrected without changing product code or relaxing guards.

No physical Linux client, Proton, Steam Deck, ARM or Docker Desktop launcher GUI
acceptance is claimed. Older reviewed targets retain their source/payload
support; this is not new end-to-end Linux purchase proof for every older target.
Missing or contradictory payment proof still blocks unsafe recovery.

## Preserved 0.1.38 qualification

The release code is identical to the accepted private 0.1.38 candidate. Only
README/verification text changes for publication. The user confirmed the local
Windows client behavior and provided screenshots of five filled prices and a
repeat click reporting five already matching prices. Earlier local checks also
confirmed the Above-by-5% action. Physical acceptance is user-reported; the
automated UI evidence below uses CarbonUI contracts and CPU picking.

## Current UI and compatibility evidence

- 104 client checks and six native-pointer checks pass. They cover default-off
  pricing, Recommended/Below/Above, manual protection, native initialization,
  stale replies, row/window cleanup, left/right separation and unsaved drafts.
- The final isolated GridCheck proof switches Recommended/Below/Above twice with
  a saved 5%, checks dimmed/enabled states, and fills from 15 real quote RPCs.
  The current client's native right-button release dispatcher opens the pricing
  page without a fill or another quote. Financial snapshots stay unchanged.
- The preceding combined PlayerBots GridCheck proof pins upstream commit
  e0091d9ee4800eb5815107acabf8f86ee00790b8 (Native 0.2.152.19). An ordinary purchase
  and restart after a durable buyer debit recover the original operation once;
  a repeat restart changes no money, inventory, order or journal snapshots.
  The roster seed/autowork were off; this is not a bot-population scale claim.
- Generic additive wallet helpers/exports preserve the original AST and wiring.
  Changed arithmetic, receipt limits, exports, routing and startup execution are
  refused. Acorn 8.15.0 is vendored with its MIT license and verified provenance.
- The enabled .34 update/rollback preserves pending settlements and owner anchors.
  Private .35/.36 update identities and .36 rollback are covered by focused
  checks; actual stopped .37 -> .38 Launcher update preserved all persistent
  paired DB/WAL bytes and the client package before relaunch. Its only SHM change
  was exactly reproduced by a read-only SQLite open on a disposable copy.
- The pricing purchase proof placed and settled three synthetic orders through
  the normal native market service, preserved an unlisted/manual unit, and
  retained snapshots through restart. A separate proof tested five client
  controls over same-type units which native inventory merged into one stack;
  one explicit sale settled and the five unlisted units remained.

## Preserved 0.1.38 release limits

New end-to-end coverage is Windows Native on EveJS 261130.2 / client 3724492.
Reviewed 261115.2, 261125.3 and 261126.2 source contracts and older native payloads
remain supported. Existing Linux Native/Docker packaging routes are retained;
there is no new .38 Linux or Docker purchase test or GUI claim. The installed
private .38 has the same runtime code as this release and needs no reset.
The earlier distinct private .30 still requires its exact guarded offline
migration preflight; no predecessor or empty-settlement guard is relaxed.

Original supplied player data and the live installation were not used by the
release checks. Their copied/synthetic qualification and the explicitly requested
stopped local installation were separate work. The release includes authored
source, public stock-derived changes, licensed dependencies and generic fixtures;
it excludes private saves, market databases, logs and retail client source.

## Preserved 0.1.34 qualification

The played installation, original supplied data and physical client were
not modified. Existing financial rows and original operation keys are preserved;
fresh intents gain an additive immutable owner-fingerprint table.

## Recovery rules

- Every existing money intent on the protected host route reaches the actual
  wallet owner, regardless of an empty, stale or positive game-process mirror.
- The owner verifies the original command type and payload fingerprint. A
  retained authority receipt returns its recorded success/failure, never a new
  payment. A personal legacy ISK receipt must match the exact command, wallet,
  amount, reference, parties, description, result and balance arithmetic before
  its authority receipt is restored. Capped, failed, conflicting or duplicate
  legacy evidence cannot authorize that restoration.
- A pending intent can retry an unissued command only when the owner's actual
  record exists, its authority ledger has never reached the eviction cap, and
  no contradictory legacy proof exists. An acknowledged bookkeeping row alone
  cannot authorize this path. Saturated absence stays blocked unless the exact
  original zero-to-full funding is still newest in BOTH owner ledgers, predates
  the untouched purchase saga, and matches the entire unspent owner balance.
  This narrow personal-buyer proof also verifies the immutable engine/native
  purchase, original debit payload, funding fingerprint, result and journal
  identity. Restored/replayed funding cannot use it. It permits the ORIGINAL
  debit through ordinary settlement, never a fabricated receipt or forced ACK.
- Fresh protected payment intents atomically save a fingerprint of their
  durable pre-dispatch owner record. If a stop happens before the request, an
  exact unchanged owner fingerprint can authorize the original command even
  at capacity. Changed balance, rolled or conflicting ledgers, a different
  owner, acknowledged intent, or malformed fingerprint refuses that path.
  An old intent is never given a retroactive snapshot. A preserved historical
  unanchored funding failure remains blocked in the negative regression.
- Receipts remain in the SAME wallet owner record as the balance. Existing
  GameStore persistence/durability barriers still apply; a second bookkeeping
  database does not assert that money committed. Keep the latest ordinary 1024
  receipts plus unfinished Buyers receipts. A bounded unfinished-receipt limit
  refuses new NPC commands before money execution. Unavailable or unknown
  bookkeeping cannot authorize eviction.
- A receipt can leave protection only after matching engine and native terminal
  states, a cleared native saga, acknowledged wallet intents, committed funding
  and sent history outbox rows. Unknown operation namespaces remain protected.
- The in-game owner/GM action shares the existing single flight, rate limits
  repeated requests, and performs only recovery. It does not change policy,
  advance due times, relist goods or create new purchase draws.
  It is optional: the normal scheduler automatically recovers pending work
  after startup and before fresh purchases.

## Disposable GridCheck evidence

Windows Native, EveJS 261130.2, Node 26.13.1, real stock wallet child and Native
market daemon. Dedicated loopback slot 762; no GUI, GPU, Docker daemon or played
save. Static inputs/dependencies are shared read-only. Deterministic captured
average prices, a Buyers-only test clock and fixed chance samples make fixtures
repeatable. Native financial, custody, persistence and lease logic stay real.

1. A real NPC debit committed, then its reply was deliberately dropped before
   the Native saga acknowledged it. Its authority receipt survived 1100 later
   wallet commands and a full server restart. Removing the transport fault let
   ordinary recovery settle the original order once, with no second buyer debit.
2. With the authority receipt deliberately absent at capacity but the exact
   personal legacy receipt retained, restart recovery restored the original
   authority fingerprint and finished once. Seller net, tax, fill count and the
   original transferred item matched. The owner recovery action then made no
   new purchases/draws and preserved configuration.
3. With BOTH exact receipts absent at capacity, automatic retries and the owner
   recovery action retained the pending operation without changing balances,
   inventory, original order state or fills. This is intentionally not an
   automatic repair of an unknowable historical outcome.
4. With both ledgers full (1024 authority / 512 legacy), a fault BEFORE debit
   dispatch left the original full funding newest in both. After restart the
   real owner verified that proof, issued the original debit once and settled
   the original order: 395 cents gross, 382 cents seller net, 13 cents tax.
5. The same never-dispatched fault followed by stock order cancellation rejected
   and compensated the purchase. Both wallets had zero net change; the original
   item returned through the stock terminal-event path at its original station.
   Financial recovery and terminal goods return are separate stock steps;
   ordinary market refresh/startup retries the deferred terminal event. Repeated
   owner recovery checks changed neither money nor goods.
6. A separate copy of a supplied paired World, Buyers and Market checkpoint
   recovered its original blocked purchase through ordinary stock compensation.
   Every original unit returned, including a legitimate split stack; both
   wallets had zero net change. The original completed journals and saved
   policy remained unchanged. A new sale used an existing returned item with
   genuine network price data, without item or wallet grants. Buying resumed
   and a second boot repeated neither money nor goods. Its first boot used
   labelled QA-only scheduler backpressure to isolate a separate stock startup
   queue-overload problem; its final restart used the stock scheduler queue.
7. New order scanning excludes registered player-bots before daemon/quote work,
   including a copied generic identity table whose owning mod is absent. The
   selected database is read-only, strict schema/identity checks fail closed,
   and already-started bot journals remain recoverable.
8. A 300-order positive-control run accepted three native batches of 100 in
   39.667 seconds. A full server stop landed after a durable buyer debit while
   its purchase was still pending. Restart recovered the same operation, then
   all 300 ORIGINAL order IDs filled without relisting. Exactly 300 units moved;
   seller net equalled gross less tax and listing fees, and the institutional
   wallet equalled committed funding less purchases. All 813 earlier completed
   journals remained unchanged. A final clean restart repeated no items, fills,
   sales or money. All pending settlements and wallet intents were clear.
   The full run took 80 minutes 58 seconds, including a controlled 60-second
   restart gap; 79 minutes 58 seconds excluding that gap. Fresh checkouts had a
   15.998-second median. Captured prices and winning chance samples were
   controlled; wallet and World save timers were real. Bot exclusion reduces
   unrelated work, not the serial durability cost of normal player checkout.
9. After that run, one extra synthetic funding intent was saved and its request
   deliberately dropped BEFORE reaching the wallet owner. Both owner ledgers
   were saturated, neither held the command, and the immutable pre-dispatch
   snapshot matched. A full reboot with ordinary engine.start recovered and
   settled the ORIGINAL operation automatically, before client login and
   without a recovery action. The subsequent authenticated in-game action
   changed no money, items, fills or history. The old unanchored historical
   funding negative fixture still refuses recovery; no proof is backfilled.

The source regression also reproduces 0.1.33's named-item recovery description
and verifies the candidate retains the original numeric label. The public
history recovery contract remains covered with both SQLite drivers. Focused
tests cover wrong amount/owner/party/reference/fingerprint, failed or capped
proof, stale mirrors, capacity limits, schema refusal, completion gating,
permissions, concurrency, settings and due-time preservation.

Final source checks: portable Node SQLite 141/141; Native suite 264 passed,
9 platform skips and no failures (including all 31 public history regressions);
older 261115.2 focused checks 3/3; native UI contracts 87/87. The Python 2 grammar,
276 strings in eight languages, JavaScript and native payload integrity checks
also pass. Package rebuild checks bind every archive member to its frozen hash.
Postflight verified all nine protected input database/WAL/SHM files and both
original archives unchanged. Both QA runtimes matched the final financial/UI
source and all five Native payload files; all six working databases passed
quick_check, and the owned services were stopped.

## Platform and adoption limits

Protected hooks bind exact matching receipt/worker/transport/personal-wallet
source tuples for 261115.2, 261125.3, 261126.2 and 261130.2; individual known files
cannot be mixed across releases. New end-to-end purchase evidence is Windows
Native / 261130.2. Linux Native and Docker source/lifecycle checks do not claim
a new container or Linux purchase test. Native binaries and Rust inputs are
unchanged from 0.1.33. The reviewed 261028.1/261108.1 route retains its original
receipt guard; the new owner-process protection is not enabled there.

The native client button and blocked/paused caption have native UI-contract and
Python 2 grammar coverage. No physical EVE client was launched. The earlier
lost-market-ack upgrade proof retained wallet receipts; it is distinct from a
missing money-command receipt. A candidate update preserves existing orders and
journals but cannot safely clear an outcome for which exact evidence is gone.
No forced acknowledgement, balance guess, database reset or receipt deletion
is a product recovery action. Synthetic receipt removal is test fault injection
only and is never applied to a player's supplied backup.

# Retained 0.1.33 verification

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
