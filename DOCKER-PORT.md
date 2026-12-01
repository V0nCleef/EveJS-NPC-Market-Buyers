# Docker compatibility

0.1.32 retains the reviewed Linux amd64 captured-image contribution and exact
source/image/peer/physical-database guards for 261130.2 and older reviewed
targets. The Market source is unchanged; the Node service retains durable
history reconciliation and grouped wallet/world receipt fences.

The contribution uses native/market-server-2611253 with locked Cargo and
rust:1.95-bookworm. Exact reviewed compiler files match and the existing ELF
is reused. Pending settlement blocks removal; settings/history and immutable
commands are retained. The Launcher owns image selection and Compose changes.

Linux/Docker purchase/restart and live image/peer runtime coverage remain
incomplete because of QA clock/owner-lease/engine faults. No production Docker
or full-platform acceptance is claimed. Stock leases and money/source guards
were not bypassed. See VERIFICATION.md and release notes for supported scope.
