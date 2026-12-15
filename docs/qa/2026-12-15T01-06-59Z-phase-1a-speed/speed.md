# Speed, 2026-12-15T01:07:01.499Z

Production build on this machine (darwin arm64, Node v22.16.0), server on localhost. Lighthouse 12.8.2: Lighthouse default mobile profile (slow 4G, 4× CPU slowdown), values {"rttMs":150,"throughputKbps":1638.4,"requestLatencyMs":562.5,"downloadThroughputKbps":1474.5600000000002,"uploadThroughputKbps":675,"cpuSlowdownMultiplier":4}, screen 390×844 at 3×. First visit (storage reset), median of 3 runs.

| Throttling | Page | LCP (ms) | Target < 2500 | FCP (ms) | TBT (ms) | CLS | Server response (ms) | Transfer (KB) | Score | LCP per run |
|---|---|---|---|---|---|---|---|---|---|---|
| simulated (Lighthouse default) | / | 2919 | **missed** | 914 | 5 | 0 | 30 | 289 | 95 | 2840, 2919, 2923 |
| simulated (Lighthouse default) | /sign-in | 3071 | **missed** | 913 | 4 | 0 | 17 | 323 | 94 | 3072, 3071, 3069 |
| applied (devtools) | / | 1397 | met | 1397 | 0 | 0 | 563 | 289 | 100 | 1397, 1387, 1411 |
| applied (devtools) | /sign-in | 1357 | met | 1357 | 0 | 0 | 563 | 323 | 100 | 1359, 1357, 1342 |

API: GET /api/v1/members/me (signed in: JWT check + session lookup + member read): 400 requests, 10 connections, 0 non-2xx. p50 26.9 ms, p95 38 ms, p99 46 ms, max 58.6 ms.
