# SilverFix Ticket & Mandate Ledger

This directory applies the **Router / Worker + Ticket & Mandate + Hard Gate** engineering workflow inspired by DeepSeek Super-Agent (`dsh-superagent`).

## Principles

1. **Router / Orchestrator Ownership**: Root configuration, shared type contracts (`packages/core/src/types/`), CI workflows, and integration branches are managed centrally by the Orchestrator.
2. **Exclusive Worker Mandates**: Each worker sub-agent owns an explicit, non-overlapping directory scope so concurrent execution cannot produce file conflicts.
3. **Hard Verification Gates**: A ticket cannot be marked `Done` until automated typechecks, unit tests, production builds, and independent visual verification pass cleanly.
