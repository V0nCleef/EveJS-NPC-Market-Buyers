# Wallet compatibility

Buyers identifies its own money legs by the unique `npc-market:` command ID,
owner, command type and payload fingerprint. Recovery uses the exact durable
owner receipt and successful result. A balance or similar-looking journal entry
is not proof of payment. Pending receipts stay protected until settlement ends.

Other mods can use the normal EveJS wallet-command APIs without being named in
Buyers or detected through Docker Compose. Buyers does not recover their money.
Current EveJS receipts do not reliably retain the original mod name; universal
attribution would need an agreed mod ID and unique command-ID convention.

The source compatibility guard permits comments, equivalent literal formatting,
additional inert helper declarations and their extra exports. Every existing
wallet syntax-tree statement, function, constant, import, handler registration
and export must match the selected reviewed EveJS host. New names cannot shadow
any identifier in that program. Extra startup execution, assignments inside new
helpers, dynamic/global bindings and changes to existing payments or receipt
logic are refused. Receipt/transport/worker patch points remain separately
checked. This applies to supported 261115.2+ hosts; older host guards remain.

This is additive compatibility, not acceptance of arbitrary wallet rewrites or
a security sandbox. Mods that replace wallet arithmetic, receipt formats,
authority routing or persistence need an explicitly reviewed adapter. Mods must
send balance changes through the authoritative wallet API, use stable unique
command IDs for retries, preserve payload fingerprints and receipts, and await
durability. Direct balance edits or runtime monkey-patching cannot be made safe
by checking whether a mod name appears in a configuration file.

Acorn 8.15.0 (MIT) is vendored with its license and checksum provenance to parse
source without executing it. `tools/build_wallet_contracts.cjs` regenerates only
syntax-tree hashes from independently verified stock source hashes. No stock
source is embedded in the generated contract manifest.
