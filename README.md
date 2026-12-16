# CS-Grenade

## Local performance checks

Run `vp run ready` for the default regression suite. It includes a disposable PostgreSQL 17 database (Docker required), browser accessibility checks, and a Zero client test that measures local materialization, incremental updates and offline recovery from IndexedDB.

For larger or environment-sensitive measurements, run from the repository root:

```sh
(cd apps/web && vp test run tests/browser/sync-profile.browser.ts --silent=false --reporter=verbose)
(cd apps/server && MAP_SCALE=large vp test run tests/map-scale.test.ts --silent=false --reporter=verbose)
```

The large database fixture contains 100,000 Grenade Lineups and 32 concurrent Member read workflows sharing a connection pool. Read time covers fresh access and grouped counts, not full synchronization. Compare statement counts and result sizes before comparing timings.

## Production measurements

With browser telemetry configured, `browser.zero.connect.duration` separates initial connections from reconnects. It measures time to the connected state, not query completion. `browser.media.resource.duration` samples 5% of same-origin media resource entries and groups by initiator and delivery. Durations are in seconds. Zero transfer with a decoded body indicates likely cache reuse; memory hits without a resource entry are invisible. Neither metric records URLs or Member IDs.

Before rollout, verify remote Zero reconciliation, R2 delivery and Worker latency in staging. Permission changes affect subsequent authorized requests; they cannot retract files already downloaded or cached by a browser.
