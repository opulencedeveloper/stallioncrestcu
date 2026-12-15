# Speed, 2026-12-15T08:55:18.962Z

Production build on this machine (darwin arm64, Node v22.16.0), server on localhost. Lighthouse 12.8.2: Lighthouse default mobile profile (slow 4G, 4× CPU slowdown), values {"rttMs":150,"throughputKbps":1638.4,"requestLatencyMs":562.5,"downloadThroughputKbps":1474.5600000000002,"uploadThroughputKbps":675,"cpuSlowdownMultiplier":4}, screen 390×844 at 3×. First visit (storage reset), median of 3 runs.

| Throttling | Page | LCP (ms) | Target < 2500 | FCP (ms) | TBT (ms) | CLS | Server response (ms) | Transfer (KB) | Score | LCP per run |
|---|---|---|---|---|---|---|---|---|---|---|
| simulated (Lighthouse default) | / | 2900 | **missed** | 918 | 26 | 0 | 40 | 289 | 95 | 3031, 2886, 2900 |
| simulated (Lighthouse default) | /sign-in | 3229 | **missed** | 940 | 51 | 0 | 36 | 341 | 93 | 3202, 3411, 3229 |
| applied (devtools) | / | 1445 | met | 1445 | 2 | 0 | 563 | 289 | 100 | 1370, 1498, 1445 |
| applied (devtools) | /sign-in | 1455 | met | 1455 | 5 | 0 | 563 | 341 | 100 | 1455, 1512, 1355 |

API: GET /api/v1/members/me (signed in: JWT check + session lookup + member read): 400 requests, 10 connections, 0 non-2xx. p50 33.3 ms, p95 85.7 ms, p99 114.4 ms, max 163.9 ms.
