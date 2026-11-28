# NPC Market Buyers 0.1.30 recovery validation

Implements PR #1 with additional recovery guards. The focused history suite
covers character and corporation divisions, stale projections, failed durable
reads, owner/party/account mismatches, the acknowledged/outbox restart window,
lost replies after commit, failed local writes, duplicate-looking fills, and
unchanged ISK receipt-eviction refusal. It runs with Node SQLite in portable CI
and with the host's better-sqlite3 during local qualification.

An isolated engine contract confirms the interrupted history leg completes
once and offline checks advance until catch-up finishes. Native source, wallet,
installer, enabled-update and statistics contracts use retained stock host
references; they do not run the player's server. Exact 0.1.29 financial sources
are retained for guarded enabled updates. Linux executables and compiler inputs
are unchanged; the missing modern ELF is restored with its frozen digest.

Local qualification passed 149 checks on retained stock EveJS 261126.2, 85
focused checks on 261125.3 and 86 on 261115.2. The portable suite passed 54
checks, including 31 recovery cases; all six package/update-metadata checks
passed. GitHub Linux CI passed on the reviewed implementation commit.

Live gameplay, a real process shutdown during history append, and Linux/Docker
runtime acceptance of this recovery change remain untested. Ambiguous history
stays blocked for inspection. No player installation or save was changed.

## Prior 0.1.29 compatibility evidence

Targets EveJS 261126.2 and 261125.3, retaining prior 261115.2 support. This
candidate derives from public base 4502e0841d27ed4e58d4498aad52cf64a809dcad and
the preceding private 0.1.28 stock candidate. No publication or user-save change.

A real 0.1.28 sale on 261126.2 settled money but recorded corporation history
using the corporation as the issuing pilot and legacy wallet account fields.
0.1.29 uses the new stock wallet-account helper for newly created corporation
history, after validating its exact reviewed source seam. Existing durable
outbox payloads retain their bytes, command keys and owner fingerprints. Prior
history is not rewritten. The exact 0.1.28 financial predecessor is retained for
enabled updates. Unknown sources and pending-settlement disable remain blocked.

Windows Native proofs cover personal/corporation placement, custody, money,
escrow/tax and exactly-once cold replay at buyer-debit, seller-credit, tax-debit
and daemon-fill lost acknowledgements. Persisted corporation rows identify the
issuing pilot and both wallet accounts. Five real synthetic runs cover the new
target and preserved .3/261115.2 controls. Focused suites pass 117 checks on each
of .2 and .3, including exact predecessor/pending-payload preservation.

All 18 pristine stock Market compiler files are byte-identical between .3 and
.2; dependencies are also unchanged. The Windows EXE, modern Linux ELF and
legacy Linux ELF are reused byte-for-byte. The modern ELF metadata now binds
both exact reviewed versions. All compiler, source, executable, permission,
image and archive guards remain. Linux lifecycle checks cover both selectors,
unknown-input refusal, interruption, restoration and pending enabled updates.
The prior locked Rust tests apply to the unchanged compiler inputs and binary;
no rebuild was necessary. Shared-source folder names retain 2611253 provenance.

The accompanying immutable private receipt records final Linux Native/Docker
runtime results, owner-lease failures and enabled-update adoption status. The
approved isolated QA environment still exhibits >102-second wall-clock jumps
and reversals within approximately 250 ms monotonic intervals. Owner leases
remain at their stock values; no clock or financial guard is bypassed. Passing
focused runs do not establish a soak or prove environment-wide stability.

World schema is 35 on .2/.3 and 0 on the older control. Market manifest schema
is 1, with unchanged reviewed Market table definitions. Fixtures use invented
actors and small selected references. No retail client/GUI/GPU, personal world,
Docker Desktop, public repository, release or Discord changes occur here.
Retail 3724492 gameplay, Proton/Steam Deck, full scale and production GUI/Compose
adoption still require separate acceptance. Historical orphan recovery on the
new hosts is deliberately excluded from its exact-hash allowlist.
