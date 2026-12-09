# NPC Market Buyers

**0.1.38 private candidate — clearer adjustment state and a pricing shortcut.**

Recommended price dims and disables the entire Adjustment (%) row. Below and
Above restore it and retain the saved percentage. Left-clicking the Sell Items
pricing icon fills prices; right-clicking opens Automatic pricing directly.
Normal navigation still protects unsaved server-policy drafts. Payment code and
native payloads remain unchanged from 0.1.37.

**0.1.37 private candidate — price-fill mouse target fix.**

The price-fill icon is placed ahead of the native Sell Items drop area so clicks
and hover hints can reach it. Its progress/result strip sits below the drop
header rather than moving that header over the icon. Native import, export and
drag/drop controls retain their targets. The action only fills prices; placing
orders still requires the player's normal Sell click. Payment code and native
payloads are unchanged from 0.1.36, whose exact enabled-update identity is retained.

**0.1.36 private candidate — clearer price filling and native initialization fix.**

The Sell Items price-fill action uses a neutral native icon control rather than
a framed button that resembles an enabled toggle. Clicking it shows progress and
a visible result, including prices already matching and rows skipped for manual
edits, immediate sales, missing quotes, read-only state, changes or errors.
Native SetPrice and duration/tick initialization no longer count as manual edits.
Typed prices and explicit clipboard price imports retain protection. The three
pricing-rule captions are translated once. The normal sale still requires the
player's final click. Financial source files and native payloads are unchanged
from 0.1.35; the exact private 0.1.35 enabled-update identity is included.

**0.1.35 private candidate — additive wallet compatibility and optional sale pricing.**

The wallet guard accepts additive helpers and exports while checking the complete
original wallet program and its financial wiring against the reviewed host.
It does not detect mod names or require Docker Compose. Latest PlayerBots Native
0.2.152.19 is covered by a pinned combined Windows Native GridCheck proof.
Actual payment, receipt, routing and persistence changes remain guarded; arbitrary
wallet rewrites require review. See [the wallet contract](WALLET-COMPATIBILITY.md).

**Automatic pricing** is a new personal, per-character tab. Automatic filling is
**off by default**. Choose Recommended price, Below by X%, or Above by X%.
The percentage control activates for Below or Above, with a live example.
The icon button in the normal **Sell Items** window applies the same rule on demand.
**Keep manually edited prices** is on by default. Missing quotes, immediate sales,
read-only rows and changed/closed rows are skipped. The normal native price control
handles the filled value; the player still reviews and places the order.
These personal preferences do not change the server's buying policy or budgets.

The guarded enabled 0.1.34 update retains existing orders, settings, pending
settlements and dispatch anchors. No financial tables are reset. This candidate
is staged for local acceptance; it has not been published.

**0.1.34 — automatic settlement recovery and protected payment receipts.**

On the reviewed 261115.2, 261125.3, 261126.2 and 261130.2 wallet hosts, unfinished Buyers payment receipts are
retained in the wallet owner's existing saved receipt ledger until settlement
and history bookkeeping finish. Replays are checked by the actual wallet owner,
including after restart when the game-process mirror is incomplete. Exact saved
authority receipts deduplicate; a strictly matching personal legacy ISK receipt
can restore a missing authority receipt without moving money again. A pending
command can execute when the owner's unsaturated ledger proves it was never
issued. Fresh payment intents also retain an immutable pre-dispatch fingerprint
of the durable wallet owner. After a stop before dispatch, an exact unchanged
owner fingerprint permits the original request; old intents are never given a
retroactive fingerprint. At capacity, an additional strict proof is supported: the original zero-to-full
funding for that exact untouched purchase remains newest in BOTH owner ledgers,
predates its saga and is wholly unspent. Conflicting or ambiguous evidence and
unknown schemas stay blocked. A bookkeeping acknowledgement or current balance
alone is not payment proof.

The normal buying scheduler recovers pending work automatically after startup
and before new purchases. Owners and GMs can also use **Check recovery** in the Buyers window. It retries
existing settlement work, keeps settings and the buying schedule, and creates
no new purchase draws. Ordinary players cannot invoke the global recovery action.
The offline caption now says **Paused** while recovery is blocked.

NPC fill and compensation retries retain their original numeric item label in
wallet descriptions. A stock recovery job must not change the payment payload
from a type ID to a display name and collide with its own receipt fingerprint.
Completed stock compensation is handed back to Buyers before its last escrow
anchor is cleared, so fully returned goods do not leave buying stuck behind an
unfinished journal. New purchases exclude registered player-bot sell offers;
existing bot purchase journals still finish through the same recovery guards.

Existing orders and journals are retained. The reviewed 0.1.33 enabled-update
path is included; an update cannot invent proof for an already unprovable debit.
See [qualification and limits](VERIFICATION.md). The played installation and
original supplied data were not modified during qualification.


**Version 0.1.33 fixes previews beyond the first 20 orders, exposes blocked settlement recovery and adds native sell-order cancellation.**

Existing sell orders, buy settings and financial journals survive the reviewed
0.1.32 update. A GridCheck upgrade test retained 300 open orders and a blocked
purchase; after its simulated transport fault cleared, all 300 original orders
filled without relisting, missing goods or duplicate ISK. See [verification](VERIFICATION.md).

The dashboard displays up to 200 orders and prices every displayed order through
a bounded queue. Buying continues to use the full active-order list. Cancellation
uses the game's market service and its ownership/access checks. Unsold goods
return at the original station after pending settlement clears; broker fees are
not refunded.

**Give your single-player EveJS market someone to sell to.**

[![Checks](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/actions/workflows/checks.yml/badge.svg)](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/actions/workflows/checks.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![Backend: Native](https://img.shields.io/badge/backend-Native-42d9d1)](#requirements)

NPC institutions buy your sell orders in sensible, randomised batches. Prices are checked against Tranquility trade hubs, with EVE average and local NPC buy offers available as fallbacks. Advice appears directly in the normal Sell Items window.

[Releases](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/releases) Â· [Feature guide](docs/FEATURES.md) Â· [Changelog](CHANGELOG.md) Â· [Report an issue](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/issues)

**Reviewed upgrades preserve receipted purchases, settings and sales history.** Unknown financial sources remain blocked. Keep the game and Market stopped during updates; do not clear pending receipts or relabel packages to force an upgrade.

![Statistics in the EVE client](docs/media/statistics-0.1.16.png)

*Actual in-game screenshot using invented test history. Your own sales appear after updating.*

[![Watch the NPC Market Buyers showcase](docs/media/showcase-thumbnail.jpg)](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/releases/download/v0.1.15/NPC-Market-Buyers-Showcase-0.1.15.mp4)

[Watch the original 2-minute showcase](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/releases/download/v0.1.15/NPC-Market-Buyers-Showcase-0.1.15.mp4) Â· [Download the latest release](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/releases/latest)

## What it does

- **Sell advice where you need it.** See the reference price, fairness warnings, buying chance and possible batch size while placing an order.
- **Randomised purchases.** Small batches are more common, with occasional larger purchases. A successful buying check does not automatically clear a huge order.
- **A native in-game dashboard.** My Orders and Activity offer Icons, Details and List views. Original and remaining quantities stay visible. Bars start full and drain as stock sells.
- **Active-order totals.** See actual NPC sales, remaining stock value and their combined total beside My Sell Orders.
- **Sales statistics.** Graphs, sales tax, net earnings and top selling items cover all history or a custom number of days. Archived sales still count.
- **Manageable history.** Recent Activity keeps up to 500 entries from the last 30 days; older entries stay in the Archive. Both load 100 entries per page.
- **Wallet-style amounts.** Exact ISK values have readable thousand, million, billion and trillion descriptions using the client's language.
- **Clear configuration.** Context-sensitive settings, help popups, hub/region dropdowns and a small reset button beside each field.
- **Optional offline buying.** Resume missed checks after restarting the stack, with individual sales in Activity and bundled income in the Wallet.
- **Readable Wallet descriptions.** New online sales identify the item, quantity, unit price, gross income, tax and net income.
- **Eight languages.** English, German, French, Spanish, Russian, Chinese, Japanese and Korean follow the active client language.

## Requirements

| Component | Tested setup |
|---|---|
| EveJS | **261125.3**, with **261115.2** regression controls |
| Launcher | **1.0.80 candidate or newer**, including enabled-mod update transactions |
| EVE client | Build **3724492 acceptance pending**; prior screenshots are historical |
| Backend | **Native Windows**, **Linux amd64 Docker candidate** |

On Native, the installer backs up your actual native market files and installs the included executable and matching source. A precompiled market executable is not required. Active installation changes are checked against the receipt and supported upstream source identities before any replacement. On Docker, the Launcher builds the declared Linux source contribution and owns the captured image transaction; persistent mod data lives in the selected data mount.

After the official EveJS updater replaces native sources, start the Native stack normally in Launcher **1.0.79 or newer**. The Launcher calls the mod's declared `prepare_server_start` capability before spawning either native service. Healthy support is checked without writes, even when the market is already running. A recognized complete upstream replacement is repaired only while both services are stopped. Disabled or absent support is never automatically installed, and interrupted disable/removal requires manual recovery.

Repair saves the new upstream originals so later disable/removal cannot restore the previous EveJS version. A preserved executable from the old version is removed on disable; normal Native startup rebuilds it from the restored current source. Purchase settings and history remain under `_local/npc-market-buyers/state.sqlite`. Explicit **Actions â†’ Install / Update** and **Recover** remain available; Verify and client launch preparation stay read-only.

## Install

1. Download the **NPC-Market-Buyers-{version}.zip** attached to the [latest release](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/releases/latest).
2. Stop EveJS and the native market in the Launcher, and close EVE.
3. Open **Launcher â†’ Mods â†’ Add ZIP**, select the package and install/enable it.
4. Start the stack and reconnect EVE.
5. Open **Mods â†’ NPC Market Buyers** in game. Use the ordinary **Sell Items** window for price advice.

Use the attached Launcher ZIP. GitHub's automatic **Source code** downloads are development archives and cannot be imported as this mod.

**Updating from 0.1.16 or earlier:** these versions did not declare a Launcher update source, so one manual update is required. Disable/remove the old package, import the latest ZIP, and enable it. Keep only one version enabled. Settings and purchase history live outside the replaceable mod folder and are retained.

**From 0.1.17 onward:** use **Launcher â†’ Mods â†’ Check mod updates**, then the offered **Update** button for a newer compatible release. Checking does not install anything. Stop the stack and close EVE before applying an update. The attached `.update.json` file is for the Launcher; import only the mod ZIP. Back up your server data before installing or updating mods.

**Updating an enabled 0.1.20, 0.1.21 or 0.1.22:** update the Launcher to **1.0.79+** first, leave NPC Market Buyers enabled, stop the Native stack and close EVE, then use its normal **Update** button. An interrupted purchase no longer requires disabling the mod before the update. Recognized official EveJS source replacements are supported too. Pending work resumes on the next server start using its existing payment, goods and fill keys. Disabling or removing the mod still requires pending settlements to finish; do not delete their receipts.

The new historical recovery covers personal purchases with one intact delivered stack, exact Native payment and custody receipts, and a permanent terminal **zero-fill** receipt. It returns the goods to the seller's station hangar, refunds the tax and reverses the failed purchase once, retaining legitimate institutional funding. It records compensation in Activity without adding a sale to Statistics. Ambiguous receipts, modified goods and unsupported cases stay blocked for inspection. Pending Native expiry returns wait for settlement recovery and retry on a later poll or restart.

On the first start after updating, existing completed purchase receipts are added to Statistics once. This does not make new payments or change your orders. Archived sales remain included in totals.

## Pick your buying mode

| Mode | What it means |
|---|---|
| **Unlimited** â€” default | NPCs can consider any eligible item at a fair price. No daily budgets or item-volume quotas. |
| **Limited** | The same price checks and buying chances, with configurable spending caps and TQ volume quotas. Only relevant settings appear. |

Unlimited does not guarantee a purchase. By default, an order at the reference price has a **35% chance per fixed 15-minute check**. Successful checks buy a random **0.01%â€“10% of the remaining grouped stock**, rounded to whole units, with at least one unit when eligible. Above the default **125% price ceiling**, NPCs do not buy.

## Price references

The default is **TQ trade hub**, starting with Jita / The Forge. Region and station dropdowns select the other curated hubs. The reference uses the cheapest 5% of available station sell depth; one valid order is enough.

If a hub price is missing or rejected as unrealistic, the mod tries CCP's EVE average price, then an eligible local seeded NPC buy offer using the native immediate-sell rules. EVE average can also be selected directly: it is EVE Online's overall average, rather than your local EveJS market. The UI names the source actually used. If all sources fail, the item pauses with a clear explanation rather than inventing a fair price.

Public ESI requests need no account login or API key. See the [feature guide](docs/FEATURES.md#tq-connection) for the endpoints, caching and fallback details.

## Offline purchases

Offline buying is **off by default**. Enable it in Configure, or click its status indicator to jump to that setting. Missed checks resume gradually against current prices and currently valid orders.

Wallet income is bundled per wallet/division instead of producing dozens of catch-up popups. Activity retains each item sale. Activity times are simulated within the missed intervals; actual settlement timestamps and native financial receipts remain authoritative. Historical market prices are not reconstructed.

## Development and validation

```sh
npm test
python tools/check_source.py
```

Use Node.js 22+ and Python 3.12. These portable checks need no server or npm dependencies. Native and client contracts require your own local installation/reference files; see [Development](docs/DEVELOPMENT.md).

[VERIFICATION.md](VERIFICATION.md) records the latest checks and their limits. Isolated checks are separate from live rendering and gameplay approval. The native market source and packaged executable are included; see [Attribution](NOTICE.md) and [LICENSE](LICENSE).
