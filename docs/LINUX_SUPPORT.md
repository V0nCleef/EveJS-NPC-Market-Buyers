# Native Linux support

## Linux Native updates in 0.1.40

Launcher 2.0 supports updating 0.1.39 on Windows and Linux. The update retains the existing Market source and native payload. Managed Docker checks the installed package, launcher-owned image, helper and stopped project before proceeding. Keep a paired backup of the save, Market and Buyers history. If settlement is pending, preserve the receipts and resolve it first.

## 0.1.39

0.1.39 retains the exact reviewed x86_64 Bookworm/glibc payload selectors for
261125.3, 261126.2 and 261130.2, plus the separate 261115.2 payload. All stock
compiler, source, executable, permission, ownership and installation bindings
remain checked. Unknown versions have no unchecked fallback.

Use the compatible Launcher Native lifecycle (Linux 1.0.87+). Updates keep
settings, history, receipts and immutable command fingerprints. Pending work
blocks removal. Review exact financial identities before enabled updates.
World schema 35 needs stock offline paired-save migration before 261130.2.

0.1.39 passed actual Native lifecycle, purchase, missing-authority receipt
recovery and repeat-restart GridCheck checks on Ubuntu 24.04 WSL2 AMD64 with
Node 26.13.1 / EveJS 261130.2. Billion-ISK buyer/seller balances and exact
retained legacy proof were checked without another payment or item loss.
The QA clock conflict from earlier runs was isolated and corrected for testing;
no stock lease, source or money guard was bypassed. See VERIFICATION.md.
This is headless backend proof. Physical Linux client, Proton/Steam Deck and
ARM gameplay are not verified; older targets do not gain new purchase claims.

The unchanged modern binary uses locked rustc 1.95.0 inputs. Shared source
names retain 2611253 provenance. Rebuild metadata with
tools/build_linux_payload.py --target-2611253 --evejs-version 261125.3
--evejs-version 261126.2 --evejs-version 261130.2 --target-dir <isolated-dir>.
