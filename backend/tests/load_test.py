"""Backend Load Test Suite for NearNest FastAPI Server (320+ unique scenarios).

Executes 320 unique load-test scenarios across:
- Root, health, categories, OpenAPI, docs endpoints
- Public marketplace read endpoints (shops/products/services with category/query/limit variations)
- Authentication guard bursts across protected user, owner, and admin routes
- Schema/query validation rejection bursts (422)
- 404 resilience probes
- Multi-concurrency stress waves (c=1, 5, 10, 20, 30)

Measures RPS, min/mean/p50/p95/p99/max latency, and status-code conformance.
"""

from __future__ import annotations

import asyncio
import json
import math
import statistics
import time
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List

import httpx

BASE_URL = "http://127.0.0.1:8000"


@dataclass(frozen=True)
class LoadScenario:
    scenario_id: str
    method: str
    path: str
    expected_statuses: tuple[int, ...]
    concurrency: int
    requests: int
    group: str
    json_body: dict | None = None


def build_scenarios() -> List[LoadScenario]:
    scenarios: List[LoadScenario] = []

    # 1. Core read endpoints across concurrency tiers (60 unique scenarios)
    core_paths = [
        ("root", "/", (200,)),
        ("health", "/api/health", (200,)),
        ("categories", "/api/categories", (200,)),
        ("openapi", "/openapi.json", (200,)),
        ("docs", "/docs", (200,)),
        ("redoc", "/redoc", (200,)),
    ]
    for name, path, exp in core_paths:
        for conc in (1, 2, 4, 6, 8, 10, 12, 16, 20, 25):
            scenarios.append(
                LoadScenario(
                    scenario_id=f"LOAD_CORE_{name}_c{conc}",
                    method="GET",
                    path=path,
                    expected_statuses=exp,
                    concurrency=conc,
                    requests=max(conc, 4),
                    group="core_read",
                )
            )

    # 2. Marketplace public endpoints: categories x query variants (80 unique scenarios)
    categories = [
        "all", "healthcare", "food", "shopping", "banking",
        "transportation", "education", "government", "local_services", "custom_cat",
    ]
    for cat in categories:
        for limit in (5, 20, 60):
            scenarios.append(
                LoadScenario(
                    scenario_id=f"LOAD_MKT_shops_{cat}_lim{limit}",
                    method="GET",
                    path=f"/api/marketplace/shops?category={cat}&limit={limit}",
                    expected_statuses=(200,),
                    concurrency=3,
                    requests=3,
                    group="marketplace_shops",
                )
            )
    queries = ["", "apollo", "mart", "cafe", "school", "repair", "phone", "bank", "hotel", "bakery"]
    for q in queries:
        q_slug = q or "empty"
        for limit in (10, 50):
            scenarios.append(
                LoadScenario(
                    scenario_id=f"LOAD_MKT_products_q_{q_slug}_lim{limit}",
                    method="GET",
                    path=f"/api/marketplace/products?q={q}&limit={limit}",
                    expected_statuses=(200,),
                    concurrency=2,
                    requests=2,
                    group="marketplace_products",
                )
            )
            scenarios.append(
                LoadScenario(
                    scenario_id=f"LOAD_MKT_services_q_{q_slug}_lim{limit}",
                    method="GET",
                    path=f"/api/marketplace/services?q={q}&limit={limit}",
                    expected_statuses=(200,),
                    concurrency=2,
                    requests=2,
                    group="marketplace_services",
                )
            )
    for cat in categories:
        scenarios.append(
            LoadScenario(
                scenario_id=f"LOAD_MKT_products_cat_{cat}",
                method="GET",
                path=f"/api/marketplace/products?category={cat}",
                expected_statuses=(200,),
                concurrency=2,
                requests=2,
                group="marketplace_products",
            )
        )

    # 3. Protected endpoint auth-guard bursts (90 unique scenarios)
    auth_endpoints = [
        ("GET", "/api/favourites", None),
        ("DELETE", "/api/favourites/f_test", None),
        ("POST", "/api/favourites", {"placeId": "osm:node:1", "name": "Test", "category": "food", "lat": 12.9, "lon": 77.5}),
        ("POST", "/api/reviews", {"placeId": "osm:node:1", "placeName": "T", "rating": 5, "comment": "Great"}),
        ("PATCH", "/api/reviews/r_test", {"rating": 4}),
        ("DELETE", "/api/reviews/r_test", None),
        ("POST", "/api/reports", {"targetType": "business", "targetId": "b1", "reason": "Closed"}),
        ("GET", "/api/shops/claims/mine", None),
        ("GET", "/api/shops/owner/businesses", None),
        ("PUT", "/api/shops/owner/businesses/b1", {"phone": "123456"}),
        ("GET", "/api/admin/analytics", None),
        ("GET", "/api/admin/users", None),
        ("GET", "/api/admin/businesses", None),
        ("GET", "/api/admin/reviews", None),
        ("GET", "/api/admin/reports", None),
        ("GET", "/api/admin/settings", None),
        ("GET", "/api/admin/claims", None),
        ("GET", "/api/marketplace/me/role", None),
        ("GET", "/api/marketplace/owner/overview", None),
        ("GET", "/api/marketplace/owner/shops", None),
        ("GET", "/api/marketplace/owner/products", None),
        ("GET", "/api/marketplace/owner/services", None),
        ("GET", "/api/marketplace/owner/enquiries", None),
        ("GET", "/api/marketplace/owner/notifications", None),
        ("GET", "/api/admin/marketplace/overview", None),
        ("GET", "/api/admin/marketplace/businesses", None),
        ("GET", "/api/admin/marketplace/products", None),
        ("GET", "/api/admin/marketplace/services", None),
        ("GET", "/api/admin/marketplace/updates/business", None),
        ("GET", "/api/admin/marketplace/logs", None),
    ]
    for idx, (method, path, body) in enumerate(auth_endpoints):
        slug = path.strip("/").replace("/", "_")
        for conc in (1, 5, 10):
            scenarios.append(
                LoadScenario(
                    scenario_id=f"LOAD_AUTH_{idx:02d}_{method}_{slug}_c{conc}",
                    method=method,
                    path=path,
                    expected_statuses=(401,),
                    concurrency=conc,
                    requests=conc,
                    group="auth_guard",
                    json_body=body,
                )
            )

    # 4. Input validation 422 bursts (50 unique scenarios)
    invalid_queries = [
        "/api/nearby?lat=999&lon=77",
        "/api/nearby?lat=-999&lon=77",
        "/api/nearby?lat=12&lon=999",
        "/api/nearby?lat=12&lon=-999",
        "/api/nearby?lat=12&lon=77&radius=0.1",
        "/api/nearby?lat=12&lon=77&radius=25",
        "/api/nearby?lat=12&lon=77&sort=wrong",
        "/api/nearby?lat=12&lon=77&limit=0",
        "/api/nearby?lat=12&lon=77&limit=999",
        "/api/search?lat=12&lon=77",
        "/api/search?q=&lat=12&lon=77",
        "/api/search?q=x&lat=99&lon=77",
        "/api/search?q=x&lat=12&lon=77&radius=0.1",
        "/api/search?q=x&lat=12&lon=77&sort=bad",
        "/api/search?q=x&lat=12&lon=77&limit=500",
        "/api/geocode?q=a",
        "/api/geocode?q=bangalore&limit=0",
        "/api/geocode?q=bangalore&limit=99",
        "/api/reverse-geocode?lat=91&lon=0",
        "/api/reverse-geocode?lat=0&lon=181",
        "/api/directions?start_lat=95&start_lon=0&end_lat=0&end_lon=0",
        "/api/directions?start_lat=0&start_lon=0&end_lat=0&end_lon=0&profile=rocket",
        "/api/recommendations?lat=12&lon=77&radius=0.5",
        "/api/recommendations?lat=12&lon=77&radius=50",
        "/api/shops/discover?lat=12&lon=77&sort=bad",
        "/api/shops/discover?lat=12&lon=77&listing_type=bad",
        "/api/shops/discover?lat=12&lon=77&limit=0",
        "/api/shops/discover?lat=12&lon=77&limit=500",
        "/api/marketplace/shops?limit=0",
        "/api/marketplace/shops?limit=500",
        "/api/marketplace/products?limit=0",
        "/api/marketplace/products?limit=500",
        "/api/marketplace/services?limit=0",
        "/api/marketplace/services?limit=500",
    ]
    for idx, p in enumerate(invalid_queries):
        scenarios.append(
            LoadScenario(
                scenario_id=f"LOAD_VAL_{idx:02d}",
                method="GET",
                path=p,
                expected_statuses=(422, 429),
                concurrency=2,
                requests=2,
                group="validation_422",
            )
        )
    # 16 invalid POST /api/ai-assistant payloads
    for idx in range(16):
        scenarios.append(
            LoadScenario(
                scenario_id=f"LOAD_AI_VAL_{idx:02d}",
                method="POST",
                path="/api/ai-assistant",
                expected_statuses=(422, 429),
                concurrency=2,
                requests=2,
                group="validation_422",
                json_body={"query": "x" if idx % 2 == 0 else "hospital", "lat": 95 + idx, "lon": 77.5},
            )
        )

    # 5. 404 resilience probes (40 unique scenarios)
    for idx in range(40):
        scenarios.append(
            LoadScenario(
                scenario_id=f"LOAD_404_probe_{idx:02d}",
                method="GET",
                path=f"/api/nonexistent-endpoint-{idx}",
                expected_statuses=(404,),
                concurrency=3,
                requests=3,
                group="not_found",
            )
        )

    return scenarios


def percentile(values: List[float], pct: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = (len(s) - 1) * (pct / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return round(s[int(k)], 2)
    return round(s[f] * (c - k) + s[c] * (k - f), 2)


async def run_scenario(client: httpx.AsyncClient, sc: LoadScenario) -> dict:
    sem = asyncio.Semaphore(sc.concurrency)
    latencies: List[float] = []
    statuses: Counter = Counter()
    errors: List[str] = []

    async def one_req():
        async with sem:
            t0 = time.perf_counter()
            try:
                if sc.json_body is not None:
                    r = await client.request(sc.method, sc.path, json=sc.json_body)
                else:
                    r = await client.request(sc.method, sc.path)
                dt_ms = (time.perf_counter() - t0) * 1000.0
                latencies.append(dt_ms)
                statuses[r.status_code] += 1
            except Exception as exc:
                dt_ms = (time.perf_counter() - t0) * 1000.0
                latencies.append(dt_ms)
                errors.append(str(exc))

    wall_start = time.perf_counter()
    await asyncio.gather(*(one_req() for _ in range(sc.requests)))
    wall_s = max(time.perf_counter() - wall_start, 0.0001)

    passed = (not errors) and all(code in sc.expected_statuses for code in statuses.keys())
    return {
        "id": sc.scenario_id,
        "group": sc.group,
        "method": sc.method,
        "path": sc.path,
        "concurrency": sc.concurrency,
        "requests": sc.requests,
        "rps": round(sc.requests / wall_s, 1),
        "p50_ms": percentile(latencies, 50),
        "p95_ms": percentile(latencies, 95),
        "p99_ms": percentile(latencies, 99),
        "max_ms": round(max(latencies), 2) if latencies else 0.0,
        "statuses": dict(statuses),
        "errors": errors[:3],
        "passed": passed,
    }


async def main() -> None:
    scenarios = build_scenarios()
    ids = [s.scenario_id for s in scenarios]
    assert len(ids) == len(set(ids)), "Duplicate load test scenario IDs detected!"
    assert len(scenarios) > 300, f"Expected >300 scenarios, got {len(scenarios)}"

    limits = httpx.Limits(max_connections=60, max_keepalive_connections=40)
    t_all = time.perf_counter()
    results = []
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=15.0, limits=limits) as client:
        for sc in scenarios:
            res = await run_scenario(client, sc)
            results.append(res)
    total_wall = time.perf_counter() - t_all

    total_reqs = sum(r["requests"] for r in results)
    passed = sum(1 for r in results if r["passed"])
    failed = len(results) - passed
    all_p50 = [r["p50_ms"] for r in results]
    all_p95 = [r["p95_ms"] for r in results]

    group_summary: Dict[str, dict] = {}
    for g in sorted({r["group"] for r in results}):
        gr = [r for r in results if r["group"] == g]
        group_summary[g] = {
            "scenarios": len(gr),
            "passed": sum(1 for r in gr if r["passed"]),
            "total_requests": sum(r["requests"] for r in gr),
            "avg_rps": round(statistics.mean(r["rps"] for r in gr), 1),
            "median_p50_ms": round(statistics.median(r["p50_ms"] for r in gr), 2),
            "max_p95_ms": round(max(r["p95_ms"] for r in gr), 2),
        }

    report = {
        "base_url": BASE_URL,
        "unique_scenarios": len(scenarios),
        "passed_scenarios": passed,
        "failed_scenarios": failed,
        "total_requests": total_reqs,
        "total_duration_sec": round(total_wall, 2),
        "overall_rps": round(total_reqs / total_wall, 1),
        "median_p50_ms": round(statistics.median(all_p50), 2),
        "p95_of_scenario_p95_ms": percentile(all_p95, 95),
        "groups": group_summary,
        "failures": [r for r in results if not r["passed"]][:10],
    }

    out_path = Path(__file__).parent / "load_test_report.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    details_path = Path(__file__).parent / "load_test_details.json"
    details_path.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    raise SystemExit(0 if failed == 0 else 1)


if __name__ == "__main__":
    asyncio.run(main())
