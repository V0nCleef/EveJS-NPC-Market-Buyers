# Docker compatibility

## Managed Docker updates in 0.1.40

Launcher 2.0 supports updating 0.1.39 on Windows and Linux. The update retains the existing Market source and native payload. Managed Docker checks the installed package, launcher-owned image, helper and stopped project before proceeding. Keep a paired backup of the save, Market and Buyers history. If settlement is pending, preserve the receipts and resolve it first.

## 0.1.39

0.1.39 retains the reviewed Linux amd64 captured-image contribution and exact
source/image/peer/physical-database guards for 261130.2 and older reviewed
targets. The Market source is unchanged; the Node service retains durable
history reconciliation and grouped wallet/world receipt fences.

The contribution uses native/market-server-2611253 with locked Cargo and
rust:1.95-bookworm. Exact reviewed compiler files match and the existing ELF
is reused. Pending settlement blocks removal; settings/history and immutable
commands are retained. The Launcher owns image selection and Compose changes.

0.1.39 passed Debian 12 amd64 Docker GridCheck purchasing, exact receipt
recovery and repeated fresh-container restarts on EveJS 261130.2 / Node 26.13.1.
A separate private Market peer, persistent data and real image/peer/database
attestation were used, including Market restarts. Billion-ISK balances settled
correctly, with one payment and one item transfer per sale and no repeat mutation.
The QA clock conflict from earlier runs was corrected for testing; stock
leases and money/source guards remained active. See VERIFICATION.md.

This is headless Linux-container backend proof, not Docker Desktop launcher GUI
or physical-client acceptance. Older targets retain their reviewed source and
packaging support without a new full purchase/restart claim for every target.
