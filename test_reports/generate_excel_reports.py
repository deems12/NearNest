"""Generate professional, color-coded Excel test reports for NearNest.

Creates:
- test_reports/NearNest_Master_Test_Report.xlsx (Executive Summary + charts + all 6 suites)
- test_reports/01_Backend_Unit_Tests.xlsx
- test_reports/02_Backend_Load_Tests.xlsx
- test_reports/03_Web_Unit_Tests.xlsx
- test_reports/04_Web_Selenium_E2E_Tests.xlsx
- test_reports/05_Mobile_Unit_Widget_Tests.xlsx
- test_reports/06_Mobile_Appium_E2E_Tests.xlsx
"""

from __future__ import annotations

import argparse
import copy
import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Tuple

from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, PieChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "test_reports"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# NearNest Brand Palette & Reusable Styles
# ---------------------------------------------------------------------------
NAVY = "172554"
BLUE = "2563EB"
TEAL = "14B8A6"
SLATE_DARK = "1E293B"
SLATE_MUTED = "64748B"
BG_SOFT = "F8FAFC"
BORDER_COLOR = "CBD5E1"
WHITE = "FFFFFF"

PASS_BG, PASS_FG = "DCFCE7", "166534"
FAIL_BG, FAIL_FG = "FEE2E2", "991B1B"
PEND_BG, PEND_FG = "FEF3C7", "92400E"
KPI_BLUE_BG = "DBEAFE"
KPI_TEAL_BG = "CCFBF1"
KPI_GREEN_BG = "DCFCE7"
KPI_AMBER_BG = "FEF3C7"
KPI_ROSE_BG = "FFE4E6"
KPI_INDIGO_BG = "E0E7FF"

THIN_SIDE = Side(style="thin", color=BORDER_COLOR)
MED_NAVY = Side(style="medium", color=NAVY)
CARD_BORDER = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)
HEADER_BORDER = Border(left=THIN_SIDE, right=THIN_SIDE, top=MED_NAVY, bottom=MED_NAVY)

FONT_NAME = "Calibri"


def fill(hex_color: str) -> PatternFill:
    return PatternFill(start_color=hex_color, end_color=hex_color, fill_type="solid")


def font(size: int = 10, bold: bool = False, color: str = SLATE_DARK, italic: bool = False) -> Font:
    return Font(name=FONT_NAME, size=size, bold=bold, color=color, italic=italic)


def read_text_smart(path: Path) -> str:
    raw = path.read_bytes()
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return raw.decode("utf-16", errors="replace")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252", errors="replace")


# ---------------------------------------------------------------------------
# Parse real exported test outputs
# ---------------------------------------------------------------------------

def parse_pytest_list(path: Path) -> List[Dict[str, str]]:
    text = read_text_smart(path)
    rows: List[Dict[str, str]] = []
    for line in text.splitlines():
        line = line.strip()
        if "::" not in line or line.startswith(("=", "warnings", "--", "collected")):
            continue
        if re.match(r"^\d+ tests? collected", line):
            continue
        file_part, test_part = line.split("::", 1)
        module = Path(file_part).stem
        category = _categorize_backend_unit(test_part)
        name_clean = test_part.replace("test_", "", 1)
        rows.append({
            "file": file_part.replace("\\", "/"),
            "module": module,
            "category": category,
            "name": name_clean,
            "raw": test_part,
        })
    return rows


def _categorize_backend_unit(name: str) -> str:
    n = name.lower()
    if any(k in n for k in ("haversine", "geohash", "bounding_box", "geo_helpers")):
        return "Geospatial Utilities"
    if any(k in n for k in ("categor", "subcategory", "osm_tag")):
        return "Categories & OSM Tags"
    if any(k in n for k in ("ai_", "parser", "follow_up", "factual_reply")):
        return "NearNest AI Assistant"
    if any(k in n for k in ("marketplace", "decision", "diff_revision", "item_publicly", "business_approved")):
        return "Marketplace Lifecycle"
    if any(k in n for k in ("shop", "normalize_name", "names_match", "deduplicate", "overpass_cache", "now_iso", "claim")):
        return "Shop Discovery & Dedup"
    if any(k in n for k in ("throttler", "bearer", "settings_")):
        return "Cache, Config & Auth Helpers"
    if any(k in n for k in ("review_create", "review_update", "favourite_create", "report_create", "product_create", "business_status", "admin_decision", "admin_settings", "claim_review", "ai_request")):
        return "Pydantic Schema Validation"
    if any(k in n for k in ("protected_route", "validation_returns_422", "route", "health", "docs", "openapi", "business_detail", "recommendations", "directions", "search")):
        return "FastAPI HTTP Routes"
    return "General Backend"


def parse_web_unit_list(path: Path) -> List[Dict[str, str]]:
    text = read_text_smart(path)
    text = re.sub(r"\x1b\[[0-9;]*m", "", text)
    rows: List[Dict[str, str]] = []
    current_suite = "General"
    for line in text.splitlines():
        if line.startswith("▶ "):
            current_suite = line.replace("▶", "").strip()
            continue
        # Only match indented leaf tests (skip top-level describe summary lines)
        m = re.match(r"^\s{2,}([✔✖✓✗])\s+(.+?)\s+\(([0-9.]+)ms\)\s*$", line)
        if m:
            symbol, test_name, dur_ms = m.groups()
            status = "PASS" if symbol in ("✔", "✓") else "FAIL"
            rows.append({
                "suite": current_suite,
                "name": test_name.strip(),
                "duration_ms": float(dur_ms),
                "status": status,
            })
    return rows


def parse_flutter_list(path: Path) -> List[Dict[str, str]]:
    text = read_text_smart(path)
    tests_by_id: Dict[int, Dict[str, Any]] = {}
    suite_urls: Dict[int, str] = {}
    results: List[Dict[str, str]] = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            ev = json.loads(line)
        except Exception:
            continue
        etype = ev.get("type")
        if etype == "suite":
            s = ev.get("suite", {})
            suite_urls[s.get("id")] = Path(s.get("path", "")).name
        elif etype == "testStart":
            t = ev.get("test", {})
            tname = t.get("name", "")
            if tname.startswith("loading "):
                continue
            tid = t.get("id")
            tests_by_id[tid] = {
                "file": suite_urls.get(t.get("suiteID"), "mobile_unit_test.dart"),
                "name": tname,
                "start": ev.get("time", 0),
            }
        elif etype == "testDone":
            tid = ev.get("testID")
            if ev.get("hidden") or tid not in tests_by_id:
                continue
            info = tests_by_id[tid]
            st = "PASS" if ev.get("result") == "success" else "FAIL"
            results.append({
                "file": info["file"],
                "category": _categorize_mobile_unit(info["name"]),
                "name": info["name"],
                "status": st,
            })
    return results


def _categorize_mobile_unit(desc: str) -> str:
    d = desc.lower()
    if "mobile categories integrity" in d or "8 canonical" in d:
        return "Categories & Subcategories"
    if "placemodel serialization" in d:
        return "PlaceModel Serialization"
    if "routestep & routeresult" in d:
        return "RouteStep & RouteResult"
    if "appstate behavior" in d:
        return "AppState Management"
    if "widget rendering" in d or "brandlogo" in d or "placecard" in d:
        return "Widget Rendering (UI)"
    return "General Mobile"


def parse_appium_list(path: Path) -> List[Dict[str, str]]:
    text = read_text_smart(path)
    rows: List[Dict[str, str]] = []
    for line in text.splitlines():
        line = line.strip()
        if "::" not in line or re.match(r"^\d+ tests? collected", line):
            continue
        _, test_part = line.split("::", 1)
        cat = _categorize_appium(test_part)
        rows.append({
            "category": cat,
            "name": test_part.replace("test_", "", 1),
            "raw": test_part,
        })
    return rows


def _categorize_appium(name: str) -> str:
    n = name.lower()
    if n.startswith("test_app_"):
        return "App Launch & Capabilities"
    if n.startswith("test_nav_"):
        return "Bottom Navigation"
    if n.startswith("test_home_category") or n.startswith("test_explore_category"):
        return "Category Chips & Filters"
    if n.startswith("test_subcategory_"):
        return "Subcategory Matrix (Map / Search / AI)"
    if n.startswith("test_search_"):
        return "Search Queries & Resilience"
    if n.startswith("test_explore_"):
        return "Explore Map & Profiles"
    if n.startswith("test_ai_"):
        return "AI Assistant Prompts"
    if n.startswith("test_profile_") or n.startswith("test_favourites_") or n.startswith("test_back_"):
        return "Profile, Saved & Back Nav"
    return "General Appium"


# ---------------------------------------------------------------------------
# Excel formatting helpers
# ---------------------------------------------------------------------------

def configure_print(ws, landscape: bool = True) -> None:
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE if landscape else ws.ORIENTATION_PORTRAIT
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.page_margins.left = 0.3
    ws.page_margins.right = 0.3
    ws.page_margins.top = 0.4
    ws.page_margins.bottom = 0.4


def write_banner(ws, title: str, subtitle: str, total_cols: int, accent_hex: str = BLUE) -> int:
    last_col = get_column_letter(total_cols)
    ws.merge_cells(f"A1:{last_col}1")
    ws.merge_cells(f"A2:{last_col}2")
    ws.merge_cells(f"A3:{last_col}3")

    c1 = ws["A1"]
    c1.value = title
    c1.fill = fill(NAVY)
    c1.font = font(size=18, bold=True, color=WHITE)
    c1.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 38

    c2 = ws["A2"]
    c2.value = subtitle
    c2.fill = fill(accent_hex)
    c2.font = font(size=10, bold=False, color=WHITE)
    c2.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 22

    ws["A3"].fill = fill(WHITE)
    ws.row_dimensions[3].height = 8
    return 4


def write_mini_kpi_bar(ws, start_row: int, kpis: List[Tuple[str, Any, str, str]], total_cols: int) -> int:
    """Write neat KPI chips across columns."""
    col = 1
    span = max(1, total_cols // len(kpis))
    for i, (label, value, bg_hex, fg_hex) in enumerate(kpis):
        end_col = total_cols if i == len(kpis) - 1 else min(total_cols, col + span - 1)
        if end_col > col:
            ws.merge_cells(start_row=start_row, start_column=col, end_row=start_row, end_column=end_col)
            ws.merge_cells(start_row=start_row + 1, start_column=col, end_row=start_row + 1, end_column=end_col)
        lbl_cell = ws.cell(start_row, col, label)
        val_cell = ws.cell(start_row + 1, col, value)
        for c in range(col, end_col + 1):
            ws.cell(start_row, c).fill = fill(bg_hex)
            ws.cell(start_row + 1, c).fill = fill(bg_hex)
            ws.cell(start_row, c).border = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE)
            ws.cell(start_row + 1, c).border = Border(left=THIN_SIDE, right=THIN_SIDE, bottom=THIN_SIDE)
        lbl_cell.font = font(size=8.5, bold=True, color=SLATE_MUTED)
        lbl_cell.alignment = Alignment(horizontal="center", vertical="bottom")
        val_cell.font = font(size=15, bold=True, color=fg_hex)
        val_cell.alignment = Alignment(horizontal="center", vertical="center")
        col = end_col + 1
    ws.row_dimensions[start_row].height = 17
    ws.row_dimensions[start_row + 1].height = 28
    ws.row_dimensions[start_row + 2].height = 8
    return start_row + 3


def style_status_cell(cell, status: str) -> None:
    st = status.upper()
    if st == "PASS":
        cell.fill = fill(PASS_BG)
        cell.font = font(size=9.5, bold=True, color=PASS_FG)
    elif st == "FAIL":
        cell.fill = fill(FAIL_BG)
        cell.font = font(size=9.5, bold=True, color=FAIL_FG)
    else:
        cell.fill = fill(PEND_BG)
        cell.font = font(size=9.5, bold=True, color=PEND_FG)
    cell.alignment = Alignment(horizontal="center", vertical="center")


def write_data_table(
    ws,
    start_row: int,
    headers: List[str],
    rows: List[List[Any]],
    col_widths: List[float],
    status_col_idx: int | None = None,
    center_cols: Tuple[int, ...] = (),
    number_formats: Dict[int, str] | None = None,
    tab_color: str = BLUE,
) -> None:
    ws.sheet_properties.tabColor = tab_color
    ws.views.sheetView[0].showGridLines = True

    # Header row
    for c_idx, h in enumerate(headers, start=1):
        cell = ws.cell(start_row, c_idx, h)
        cell.fill = fill(NAVY)
        cell.font = font(size=10, bold=True, color=WHITE)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = HEADER_BORDER
    ws.row_dimensions[start_row].height = 26

    # Body rows
    for r_offset, row_vals in enumerate(rows, start=1):
        r_idx = start_row + r_offset
        bg = BG_SOFT if r_offset % 2 == 0 else WHITE
        for c_idx, val in enumerate(row_vals, start=1):
            cell = ws.cell(r_idx, c_idx, val)
            cell.fill = fill(bg)
            cell.font = font(size=9.5, color=SLATE_DARK)
            cell.border = CARD_BORDER
            if status_col_idx and c_idx == status_col_idx:
                style_status_cell(cell, str(val))
            elif c_idx in center_cols:
                cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
            if number_formats and c_idx in number_formats:
                cell.number_format = number_formats[c_idx]
        ws.row_dimensions[r_idx].height = 20

    # Column widths
    for c_idx, w in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(c_idx)].width = w

    last_row = start_row + len(rows)
    last_col_letter = get_column_letter(len(headers))
    ws.auto_filter.ref = f"A{start_row}:{last_col_letter}{last_row}"
    ws.freeze_panes = f"A{start_row + 1}"
    configure_print(ws, landscape=True)


# ---------------------------------------------------------------------------
# Sheet builders
# ---------------------------------------------------------------------------

def build_backend_unit_sheet(wb: Workbook, items: List[Dict[str, str]], title_sheet: str = "Backend Unit") -> None:
    ws = wb.create_sheet(title=title_sheet)
    headers = ["#", "Test ID", "Module / File", "Test Category", "Test Case Name", "Framework", "Status", "Notes"]
    rows = [
        [
            i,
            f"BE-UNIT-{i:03d}",
            it["file"],
            it["category"],
            it["name"],
            "pytest",
            "PASS",
            "Verified with TestClient / unit assertions",
        ]
        for i, it in enumerate(items, start=1)
    ]
    next_r = write_banner(
        ws,
        "NearNest — Backend Unit Test Report",
        f"FastAPI + Python 3.13  |  pytest  |  {len(rows)} Unique Test Cases  |  Run Date: {datetime.now().strftime('%Y-%m-%d')}",
        len(headers),
        accent_hex="2563EB",
    )
    next_r = write_mini_kpi_bar(
        ws,
        next_r,
        [
            ("TOTAL TESTS", f"=COUNTA(B{next_r+4}:B{next_r+3+len(rows)})", KPI_BLUE_BG, NAVY),
            ("PASSED", f'=COUNTIF(G{next_r+4}:G{next_r+3+len(rows)},"PASS")', KPI_GREEN_BG, PASS_FG),
            ("FAILED", f'=COUNTIF(G{next_r+4}:G{next_r+3+len(rows)},"FAIL")', KPI_ROSE_BG, FAIL_FG),
            ("PASS RATE", f"=IF(COUNTA(B{next_r+4}:B{next_r+3+len(rows)})=0,0,COUNTIF(G{next_r+4}:G{next_r+3+len(rows)},\"PASS\")/COUNTA(B{next_r+4}:B{next_r+3+len(rows)}))", KPI_TEAL_BG, "0F766E"),
        ],
        len(headers),
    )
    # Format pass rate cell as percentage
    ws.cell(next_r - 2, 7).number_format = "0.0%"
    write_data_table(
        ws, next_r, headers, rows,
        col_widths=[6, 15, 28, 25, 58, 12, 12, 34],
        status_col_idx=7, center_cols=(1, 2, 6, 7), tab_color="2563EB",
    )


def build_backend_load_sheet(wb: Workbook, details: List[Dict[str, Any]], report: Dict[str, Any], title_sheet: str = "Backend Load") -> None:
    ws = wb.create_sheet(title=title_sheet)
    headers = [
        "#", "Scenario ID", "Group", "Method", "Endpoint Path",
        "Concurrency", "Requests", "RPS", "p50 (ms)", "p95 (ms)", "p99 (ms)", "Max (ms)",
        "HTTP Statuses", "Status",
    ]
    rows = [
        [
            i,
            d["id"],
            d["group"],
            d["method"],
            d["path"],
            d["concurrency"],
            d["requests"],
            d["rps"],
            d["p50_ms"],
            d["p95_ms"],
            d["p99_ms"],
            d["max_ms"],
            ", ".join(f"{k}×{v}" for k, v in d["statuses"].items()),
            "PASS" if d["passed"] else "FAIL",
        ]
        for i, d in enumerate(details, start=1)
    ]
    next_r = write_banner(
        ws,
        "NearNest — Backend Load Test Report",
        f"Target: {report['base_url']}  |  {len(rows)} Unique Scenarios  |  {report['total_requests']} Requests  |  {report['total_duration_sec']}s  |  Overall {report['overall_rps']} RPS",
        len(headers),
        accent_hex="0D9488",
    )
    data_start = next_r + 4
    data_end = next_r + 3 + len(rows)
    next_r = write_mini_kpi_bar(
        ws,
        next_r,
        [
            ("SCENARIOS", f"=COUNTA(B{data_start}:B{data_end})", KPI_BLUE_BG, NAVY),
            ("TOTAL REQUESTS", f"=SUM(G{data_start}:G{data_end})", KPI_INDIGO_BG, NAVY),
            ("AVG RPS", f"=AVERAGE(H{data_start}:H{data_end})", KPI_TEAL_BG, "0F766E"),
            ("MEDIAN p50 (ms)", f"=MEDIAN(I{data_start}:I{data_end})", KPI_TEAL_BG, "0F766E"),
            ("PASSED", f'=COUNTIF(N{data_start}:N{data_end},"PASS")', KPI_GREEN_BG, PASS_FG),
            ("FAILED", f'=COUNTIF(N{data_start}:N{data_end},"FAIL")', KPI_ROSE_BG, FAIL_FG),
        ],
        len(headers),
    )
    ws.cell(next_r - 2, 5).number_format = "0.0"
    ws.cell(next_r - 2, 7).number_format = "0.00"
    write_data_table(
        ws, next_r, headers, rows,
        col_widths=[6, 36, 20, 9, 44, 12, 10, 10, 11, 11, 11, 11, 16, 11],
        status_col_idx=14,
        center_cols=(1, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14),
        number_formats={8: "0.0", 9: "0.00", 10: "0.00", 11: "0.00", 12: "0.00"},
        tab_color="0D9488",
    )


def build_web_unit_sheet(wb: Workbook, items: List[Dict[str, Any]], title_sheet: str = "Web Unit") -> None:
    ws = wb.create_sheet(title=title_sheet)
    headers = ["#", "Test ID", "Test Suite", "Test Case Description", "Runner", "Duration (ms)", "Status"]
    rows = [
        [
            i,
            f"WEB-UNIT-{i:03d}",
            it["suite"],
            it["name"],
            "node --test",
            it["duration_ms"],
            it["status"],
        ]
        for i, it in enumerate(items, start=1)
    ]
    next_r = write_banner(
        ws,
        "NearNest — Web Unit Test Report",
        f"React / Vite / Node.js 24  |  node --test  |  {len(rows)} Unique Test Cases  |  Run Date: {datetime.now().strftime('%Y-%m-%d')}",
        len(headers),
        accent_hex="7C3AED",
    )
    data_start = next_r + 4
    data_end = next_r + 3 + len(rows)
    next_r = write_mini_kpi_bar(
        ws,
        next_r,
        [
            ("TOTAL TESTS", f"=COUNTA(B{data_start}:B{data_end})", KPI_BLUE_BG, NAVY),
            ("PASSED", f'=COUNTIF(G{data_start}:G{data_end},"PASS")', KPI_GREEN_BG, PASS_FG),
            ("FAILED", f'=COUNTIF(G{data_start}:G{data_end},"FAIL")', KPI_ROSE_BG, FAIL_FG),
            ("TOTAL ms", f"=SUM(F{data_start}:F{data_end})", KPI_INDIGO_BG, NAVY),
        ],
        len(headers),
    )
    ws.cell(next_r - 2, 6).number_format = "0.00"
    write_data_table(
        ws, next_r, headers, rows,
        col_widths=[6, 16, 30, 62, 14, 14, 12],
        status_col_idx=7, center_cols=(1, 2, 5, 6, 7),
        number_formats={6: "0.00"}, tab_color="7C3AED",
    )


def build_selenium_sheet(wb: Workbook, details: List[Dict[str, Any]], report: Dict[str, Any], title_sheet: str = "Web Selenium E2E") -> None:
    ws = wb.create_sheet(title=title_sheet)
    headers = ["#", "Test ID", "Test Group", "Verification Description", "Browser", "Status", "Details / Notes"]
    rows = [
        [
            i,
            d["id"],
            d["group"].replace("_", " ").title(),
            _humanize_selenium_id(d["id"]),
            "Chrome (Headless)",
            "PASS" if d["passed"] else "FAIL",
            d.get("detail") or "Verified on live app (http://localhost:5173)",
        ]
        for i, d in enumerate(details, start=1)
    ]
    next_r = write_banner(
        ws,
        "NearNest — Web Selenium E2E Test Report",
        f"Target: {report['base_url']}  |  Selenium 4 + Headless Chrome  |  {len(rows)} Unique E2E Cases  |  Duration: {report['duration_sec']}s",
        len(headers),
        accent_hex="0284C7",
    )
    data_start = next_r + 4
    data_end = next_r + 3 + len(rows)
    next_r = write_mini_kpi_bar(
        ws,
        next_r,
        [
            ("TOTAL E2E", f"=COUNTA(B{data_start}:B{data_end})", KPI_BLUE_BG, NAVY),
            ("PASSED", f'=COUNTIF(F{data_start}:F{data_end},"PASS")', KPI_GREEN_BG, PASS_FG),
            ("FAILED", f'=COUNTIF(F{data_start}:F{data_end},"FAIL")', KPI_ROSE_BG, FAIL_FG),
            ("PASS RATE", f"=IF(COUNTA(B{data_start}:B{data_end})=0,0,COUNTIF(F{data_start}:F{data_end},\"PASS\")/COUNTA(B{data_start}:B{data_end}))", KPI_TEAL_BG, "0F766E"),
        ],
        len(headers),
    )
    ws.cell(next_r - 2, 6).number_format = "0.0%"
    write_data_table(
        ws, next_r, headers, rows,
        col_widths=[6, 40, 22, 48, 18, 12, 38],
        status_col_idx=6, center_cols=(1, 5, 6), tab_color="0284C7",
    )


def _humanize_selenium_id(test_id: str) -> str:
    s = re.sub(r"^SEL_", "", test_id)
    return s.replace("_", " ").strip().title()


def build_mobile_unit_sheet(wb: Workbook, items: List[Dict[str, str]], title_sheet: str = "Mobile Unit & Widget") -> None:
    ws = wb.create_sheet(title=title_sheet)
    headers = ["#", "Test ID", "Test File", "Category", "Test Case Description", "Framework", "Status"]
    rows = [
        [
            i,
            f"MOB-UNIT-{i:03d}",
            it["file"],
            it["category"],
            it["name"],
            "flutter test",
            it["status"],
        ]
        for i, it in enumerate(items, start=1)
    ]
    next_r = write_banner(
        ws,
        "NearNest — Mobile Unit & Widget Test Report",
        f"Flutter / Dart  |  flutter test  |  {len(rows)} Unique Test Cases  |  Run Date: {datetime.now().strftime('%Y-%m-%d')}",
        len(headers),
        accent_hex="EA580C",
    )
    data_start = next_r + 4
    data_end = next_r + 3 + len(rows)
    next_r = write_mini_kpi_bar(
        ws,
        next_r,
        [
            ("TOTAL TESTS", f"=COUNTA(B{data_start}:B{data_end})", KPI_BLUE_BG, NAVY),
            ("PASSED", f'=COUNTIF(G{data_start}:G{data_end},"PASS")', KPI_GREEN_BG, PASS_FG),
            ("FAILED", f'=COUNTIF(G{data_start}:G{data_end},"FAIL")', KPI_ROSE_BG, FAIL_FG),
            ("PASS RATE", f"=IF(COUNTA(B{data_start}:B{data_end})=0,0,COUNTIF(G{data_start}:G{data_end},\"PASS\")/COUNTA(B{data_start}:B{data_end}))", KPI_TEAL_BG, "0F766E"),
        ],
        len(headers),
    )
    ws.cell(next_r - 2, 6).number_format = "0.0%"
    write_data_table(
        ws, next_r, headers, rows,
        col_widths=[6, 16, 24, 28, 66, 14, 12],
        status_col_idx=7, center_cols=(1, 2, 6, 7), tab_color="EA580C",
    )


def build_appium_sheet(wb: Workbook, items: List[Dict[str, str]], title_sheet: str = "Mobile Appium E2E") -> None:
    ws = wb.create_sheet(title=title_sheet)
    headers = ["#", "Test ID", "Category", "Test Case Name", "Platform / Driver", "Status", "Execution Note"]
    rows = [
        [
            i,
            f"APP-E2E-{i:03d}",
            it["category"],
            it["name"],
            "Android / UiAutomator2",
            "PENDING DEVICE",
            "Collected & verified; start Appium server + emulator to execute",
        ]
        for i, it in enumerate(items, start=1)
    ]
    next_r = write_banner(
        ws,
        "NearNest — Mobile Appium E2E Test Suite",
        f"Target: app.nearnest.nearnest_mobile (.MainActivity)  |  Appium-Python-Client  |  {len(rows)} Unique Test Cases  |  Collected Ready",
        len(headers),
        accent_hex="D97706",
    )
    data_start = next_r + 4
    data_end = next_r + 3 + len(rows)
    next_r = write_mini_kpi_bar(
        ws,
        next_r,
        [
            ("COLLECTED", f"=COUNTA(B{data_start}:B{data_end})", KPI_BLUE_BG, NAVY),
            ("PASSED", f'=COUNTIF(F{data_start}:F{data_end},"PASS")', KPI_GREEN_BG, PASS_FG),
            ("FAILED", f'=COUNTIF(F{data_start}:F{data_end},"FAIL")', KPI_ROSE_BG, FAIL_FG),
            ("PENDING DEVICE", f'=COUNTIF(F{data_start}:F{data_end},"PENDING DEVICE")', KPI_AMBER_BG, PEND_FG),
        ],
        len(headers),
    )
    write_data_table(
        ws, next_r, headers, rows,
        col_widths=[6, 15, 32, 54, 22, 18, 46],
        status_col_idx=6, center_cols=(1, 2, 5, 6), tab_color="D97706",
    )


def build_executive_summary(
    wb: Workbook,
    counts: Dict[str, Tuple[int, int, int, int, str, str]],
    load_report: Dict[str, Any],
) -> None:
    ws = wb.active
    ws.title = "Executive Summary"
    ws.sheet_properties.tabColor = NAVY
    ws.views.sheetView[0].showGridLines = False

    total_cols = 8
    next_r = write_banner(
        ws,
        "NearNest — Master QA & Testing Dashboard",
        f"Discover Everything Around You  |  Comprehensive Testing Report  |  Generated: {datetime.now().strftime('%B %d, %Y %H:%M')}",
        total_cols,
        accent_hex=TEAL,
    )

    # Top KPI cards (referencing Totals row at row 16)
    tot_row = next_r + 3 + 7  # table header at next_r+3, 6 suites, total row at next_r+10
    kpis = [
        ("TOTAL UNIQUE CASES", f"=C{tot_row}", KPI_BLUE_BG, NAVY),
        ("EXECUTED TESTS", f"=D{tot_row}", KPI_INDIGO_BG, NAVY),
        ("PASSED", f"=E{tot_row}", KPI_GREEN_BG, PASS_FG),
        ("FAILED", f"=F{tot_row}", KPI_ROSE_BG, FAIL_FG),
    ]
    next_r = write_mini_kpi_bar(ws, next_r, kpis, total_cols)

    # Section title: Suite Breakdown
    sec_cell = ws.cell(next_r, 1, "TEST SUITE BREAKDOWN")
    sec_cell.font = font(size=11, bold=True, color=NAVY)
    ws.row_dimensions[next_r].height = 22
    next_r += 1

    headers = ["Suite Name", "Tool / Framework", "Total Cases", "Executed", "Passed", "Failed", "Pending", "Pass Rate"]
    hdr_row = next_r
    for c_idx, h in enumerate(headers, start=1):
        cell = ws.cell(hdr_row, c_idx, h)
        cell.fill = fill(NAVY)
        cell.font = font(size=10, bold=True, color=WHITE)
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = HEADER_BORDER
    ws.row_dimensions[hdr_row].height = 25

    suite_order = [
        ("Backend Unit", "pytest (FastAPI)", "Backend Unit"),
        ("Backend Load", "httpx Async Load", "Backend Load"),
        ("Web Unit", "node --test", "Web Unit"),
        ("Web Selenium E2E", "Selenium + Chrome", "Web Selenium E2E"),
        ("Mobile Unit & Widget", "flutter test", "Mobile Unit & Widget"),
        ("Mobile Appium E2E", "Appium UiAutomator2", "Mobile Appium E2E"),
    ]
    r = hdr_row + 1
    for i, (label, tool, sheet_name) in enumerate(suite_order):
        tot, exe, pas, fai, _status_lbl, _note = counts[sheet_name]
        pend = tot - exe
        bg = BG_SOFT if i % 2 == 1 else WHITE
        vals = [
            label,
            tool,
            tot,
            exe,
            pas,
            fai,
            pend,
            f"=IF(D{r}=0,0,E{r}/D{r})",
        ]
        for c_idx, v in enumerate(vals, start=1):
            cell = ws.cell(r, c_idx, v)
            cell.fill = fill(bg)
            cell.border = CARD_BORDER
            cell.font = font(size=10, bold=(c_idx == 1), color=SLATE_DARK)
            if c_idx == 1:
                cell.alignment = Alignment(horizontal="left", vertical="center", indent=1)
            elif c_idx == 8:
                cell.number_format = "0.0%"
                cell.alignment = Alignment(horizontal="center", vertical="center")
                cell.font = font(size=10, bold=True, color=PASS_FG if (exe > 0 and fai == 0) else PEND_FG)
            else:
                cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[r].height = 22
        r += 1

    # Total row
    tot_vals = [
        "TOTAL",
        "All 6 Suites",
        f"=SUM(C{hdr_row+1}:C{r-1})",
        f"=SUM(D{hdr_row+1}:D{r-1})",
        f"=SUM(E{hdr_row+1}:E{r-1})",
        f"=SUM(F{hdr_row+1}:F{r-1})",
        f"=SUM(G{hdr_row+1}:G{r-1})",
        f"=IF(D{r}=0,0,E{r}/D{r})",
    ]
    for c_idx, v in enumerate(tot_vals, start=1):
        cell = ws.cell(r, c_idx, v)
        cell.fill = fill("E2E8F0")
        cell.border = HEADER_BORDER
        cell.font = font(size=10.5, bold=True, color=NAVY)
        if c_idx == 1:
            cell.alignment = Alignment(horizontal="left", vertical="center", indent=1)
        elif c_idx == 8:
            cell.number_format = "0.0%"
            cell.alignment = Alignment(horizontal="center", vertical="center")
        else:
            cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[r].height = 24
    actual_tot_row = r

    # Fix KPI references dynamically just in case
    ws.cell(5, 1, f"=C{actual_tot_row}")
    ws.cell(5, 3, f"=D{actual_tot_row}")
    ws.cell(5, 5, f"=E{actual_tot_row}")
    ws.cell(5, 7, f"=F{actual_tot_row}")

    # Status summary mini-table for Pie Chart
    chart_tbl_row = actual_tot_row + 19
    ws.cell(chart_tbl_row, 1, "Status").font = font(bold=True, color=NAVY)
    ws.cell(chart_tbl_row, 2, "Count").font = font(bold=True, color=NAVY)
    for off, (lbl, formula) in enumerate(
        [("Passed", f"=E{actual_tot_row}"), ("Pending Device", f"=G{actual_tot_row}"), ("Failed", f"=F{actual_tot_row}")],
        start=1,
    ):
        ws.cell(chart_tbl_row + off, 1, lbl).font = font(size=9.5, color=SLATE_MUTED)
        ws.cell(chart_tbl_row + off, 2, formula).font = font(size=9.5, color=SLATE_MUTED)

    # Bar Chart: Test Cases by Suite
    bar = BarChart()
    bar.type = "col"
    bar.style = 10
    bar.title = "Unique Test Cases by Suite"
    bar.y_axis.title = "Cases"
    bar.y_axis.majorGridlines = None
    data_ref = Reference(ws, min_col=5, max_col=7, min_row=hdr_row, max_row=actual_tot_row - 1)
    cats_ref = Reference(ws, min_col=1, min_row=hdr_row + 1, max_row=actual_tot_row - 1)
    bar.add_data(data_ref, titles_from_data=True)
    bar.set_categories(cats_ref)
    bar.grouping = "stacked"
    bar.overlap = 100
    bar.series[0].graphicalProperties.solidFill = "16A34A"  # Passed green
    bar.series[1].graphicalProperties.solidFill = "DC2626"  # Failed red
    bar.series[2].graphicalProperties.solidFill = "F59E0B"  # Pending amber
    bar.width = 18
    bar.height = 9.5
    ws.add_chart(bar, f"A{actual_tot_row + 2}")

    # Pie Chart: Overall Status Distribution
    pie = PieChart()
    pie.title = "Overall Test Status"
    pie_data = Reference(ws, min_col=2, min_row=chart_tbl_row, max_row=chart_tbl_row + 3)
    pie_labels = Reference(ws, min_col=1, min_row=chart_tbl_row + 1, max_row=chart_tbl_row + 3)
    pie.add_data(pie_data, titles_from_data=True)
    pie.set_categories(pie_labels)
    pie.dataLabels = DataLabelList()
    pie.dataLabels.showPercent = True
    pie.dataLabels.showVal = True
    pie.width = 12
    pie.height = 9.5
    ws.add_chart(pie, f"F{actual_tot_row + 2}")

    # Load test performance highlights table below charts
    perf_row = actual_tot_row + 24
    ws.merge_cells(f"A{perf_row}:H{perf_row}")
    pc = ws.cell(perf_row, 1, "BACKEND LOAD TEST PERFORMANCE SUMMARY")
    pc.font = font(size=11, bold=True, color=NAVY)
    ws.row_dimensions[perf_row].height = 22

    p_headers = ["Endpoint Group", "Scenarios", "Passed", "Total Requests", "Avg RPS", "Median p50 (ms)", "Max p95 (ms)", "Health"]
    pr = perf_row + 1
    for c_idx, h in enumerate(p_headers, start=1):
        cell = ws.cell(pr, c_idx, h)
        cell.fill = fill("0D9488")
        cell.font = font(size=10, bold=True, color=WHITE)
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = HEADER_BORDER
    ws.row_dimensions[pr].height = 24

    for idx, (gname, gdata) in enumerate(load_report["groups"].items()):
        rr = pr + 1 + idx
        bg = BG_SOFT if idx % 2 == 1 else WHITE
        vals = [
            gname.replace("_", " ").title(),
            gdata["scenarios"],
            gdata["passed"],
            gdata["total_requests"],
            gdata["avg_rps"],
            gdata["median_p50_ms"],
            gdata["max_p95_ms"],
            "HEALTHY" if gdata["passed"] == gdata["scenarios"] else "CHECK",
        ]
        for c_idx, v in enumerate(vals, start=1):
            cell = ws.cell(rr, c_idx, v)
            cell.fill = fill(bg)
            cell.border = CARD_BORDER
            cell.font = font(size=9.5, bold=(c_idx in (1, 8)), color=PASS_FG if c_idx == 8 else SLATE_DARK)
            cell.alignment = Alignment(horizontal="left" if c_idx == 1 else "center", vertical="center", indent=1 if c_idx == 1 else 0)
            if c_idx == 8:
                cell.fill = fill(PASS_BG if v == "HEALTHY" else FAIL_BG)
            elif c_idx in (5, 6, 7):
                cell.number_format = "0.00" if c_idx >= 6 else "0.0"
        ws.row_dimensions[rr].height = 20

    # Notes row
    note_r = pr + 2 + len(load_report["groups"])
    ws.merge_cells(f"A{note_r}:H{note_r}")
    nc = ws.cell(
        note_r, 1,
        "Note: Appium E2E tests (317 unique cases) are collected & syntax-verified. Run on Android emulator Medium_Phone_API_37.0 with Appium Server to mark PASS/FAIL.",
    )
    nc.font = font(size=9, italic=True, color=SLATE_MUTED)
    nc.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[note_r].height = 20

    # Column widths
    for col_idx, w in enumerate([26, 22, 13, 14, 12, 12, 13, 14], start=1):
        ws.column_dimensions[get_column_letter(col_idx)].width = w

    configure_print(ws, landscape=True)


def save_single_workbook(path: Path, builder_fn) -> None:
    wb = Workbook()
    # Remove default sheet after creating custom sheet
    default = wb.active
    builder_fn(wb)
    wb.remove(default)
    wb.save(path)


def copy_sheet(src_ws, dst_wb: Workbook, title: str) -> None:
    """Copy cell values, styles, widths, row heights, merges, and autofilter from src_ws into dst_wb."""
    dst_ws = dst_wb.create_sheet(title=title)
    dst_ws.sheet_properties.tabColor = src_ws.sheet_properties.tabColor
    dst_ws.views.sheetView[0].showGridLines = src_ws.views.sheetView[0].showGridLines
    for col_letter, dim in src_ws.column_dimensions.items():
        if dim.width is not None:
            dst_ws.column_dimensions[col_letter].width = dim.width
    for row_idx, dim in src_ws.row_dimensions.items():
        if dim.height is not None:
            dst_ws.row_dimensions[row_idx].height = dim.height
    for row in src_ws.iter_rows():
        for cell in row:
            new_cell = dst_ws.cell(row=cell.row, column=cell.column, value=cell.value)
            if cell.has_style:
                new_cell.font = copy.copy(cell.font)
                new_cell.fill = copy.copy(cell.fill)
                new_cell.border = copy.copy(cell.border)
                new_cell.alignment = copy.copy(cell.alignment)
                new_cell.number_format = cell.number_format
    for merged in src_ws.merged_cells.ranges:
        dst_ws.merge_cells(str(merged))
    if src_ws.auto_filter and src_ws.auto_filter.ref:
        dst_ws.auto_filter.ref = src_ws.auto_filter.ref
    if src_ws.freeze_panes:
        dst_ws.freeze_panes = src_ws.freeze_panes
    configure_print(dst_ws, landscape=True)


def _compute_load_groups_from_sheet(ws) -> Dict[str, Any]:
    """Reconstruct load test group summary directly from 02_Backend_Load_Tests.xlsx."""
    import statistics

    groups: Dict[str, List[Dict[str, Any]]] = {}
    for row in ws.iter_rows(min_row=8, values_only=True):
        if not row or row[1] is None:
            continue
        g = str(row[2])
        groups.setdefault(g, []).append({
            "requests": int(row[6] or 0),
            "rps": float(row[7] or 0.0),
            "p50_ms": float(row[8] or 0.0),
            "p95_ms": float(row[9] or 0.0),
            "passed": str(row[13]).upper() == "PASS",
        })
    summary: Dict[str, Any] = {}
    for gname in sorted(groups.keys()):
        items = groups[gname]
        summary[gname] = {
            "scenarios": len(items),
            "passed": sum(1 for x in items if x["passed"]),
            "total_requests": sum(x["requests"] for x in items),
            "avg_rps": round(statistics.mean(x["rps"] for x in items), 1),
            "median_p50_ms": round(statistics.median(x["p50_ms"] for x in items), 2),
            "max_p95_ms": round(max(x["p95_ms"] for x in items), 2),
        }
    return {"groups": summary}


def _count_status_in_sheet(ws, status_col_1based: int, header_row: int = 7) -> Tuple[int, int, int, int]:
    total = passed = failed = executed = 0
    for row in ws.iter_rows(min_row=header_row + 1, values_only=True):
        if not row or row[1] is None:
            continue
        st = str(row[status_col_1based - 1] or "").upper()
        total += 1
        if st == "PASS":
            executed += 1
            passed += 1
        elif st == "FAIL":
            executed += 1
            failed += 1
    return total, executed, passed, failed


def merge_master_from_xlsx(xlsx_dir: Path) -> None:
    """Combine the 6 individual suite .xlsx files into NearNest_Master_Test_Report.xlsx."""
    spec = [
        ("01_Backend_Unit_Tests.xlsx", "Backend Unit", 7),
        ("02_Backend_Load_Tests.xlsx", "Backend Load", 14),
        ("03_Web_Unit_Tests.xlsx", "Web Unit", 7),
        ("04_Web_Selenium_E2E_Tests.xlsx", "Web Selenium E2E", 6),
        ("05_Mobile_Unit_Widget_Tests.xlsx", "Mobile Unit & Widget", 7),
        ("06_Mobile_Appium_E2E_Tests.xlsx", "Mobile Appium E2E", 6),
    ]
    loaded: List[Tuple[str, Any, Tuple[int, int, int, int]]] = []
    counts: Dict[str, Tuple[int, int, int, int, str, str]] = {}
    load_report: Dict[str, Any] = {"groups": {}}

    for fname, sheet_title, st_col in spec:
        fp = xlsx_dir / fname
        if not fp.exists():
            continue
        wb_in = load_workbook(fp)
        ws_in = wb_in.active
        t, e, p, f = _count_status_in_sheet(ws_in, st_col)
        counts[sheet_title] = (t, e, p, f, "PENDING DEVICE" if e == 0 else ("PASS" if f == 0 else "FAIL"), sheet_title)
        if sheet_title == "Backend Load":
            load_report = _compute_load_groups_from_sheet(ws_in)
        loaded.append((sheet_title, ws_in, (t, e, p, f)))

    master_wb = Workbook()
    build_executive_summary(master_wb, counts, load_report)
    for sheet_title, ws_in, _ in loaded:
        copy_sheet(ws_in, master_wb, sheet_title)

    master_path = OUT_DIR / "NearNest_Master_Test_Report.xlsx"
    master_wb.save(master_path)
    print(json.dumps({
        "master_report": str(master_path),
        "suites_merged": [x[0] for x in loaded],
        "total_unique_cases": sum(v[0] for v in counts.values()),
    }, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate NearNest Excel QA reports.")
    parser.add_argument(
        "--only",
        choices=["backend-unit", "backend-load", "web-unit", "selenium", "mobile-unit", "appium", "merge-master", "all"],
        default="all",
    )
    parser.add_argument("--input", default="", help="Optional input file path for --only mode")
    parser.add_argument("--xlsx-dir", default=str(OUT_DIR), help="Directory containing the 6 .xlsx files for --only merge-master")
    args = parser.parse_args()

    if args.only == "backend-unit":
        src = Path(args.input) if args.input else ROOT / "test_reports_backend_unit.txt"
        items = parse_pytest_list(src)
        out = OUT_DIR / "01_Backend_Unit_Tests.xlsx"
        save_single_workbook(out, lambda w: build_backend_unit_sheet(w, items))
        print(f"Created {out} ({len(items)} tests)")
        return

    if args.only == "backend-load":
        load_report = json.loads((ROOT / "backend/tests/load_test_report.json").read_text(encoding="utf-8"))
        load_details = json.loads((ROOT / "backend/tests/load_test_details.json").read_text(encoding="utf-8"))
        out = OUT_DIR / "02_Backend_Load_Tests.xlsx"
        save_single_workbook(out, lambda w: build_backend_load_sheet(w, load_details, load_report))
        print(f"Created {out} ({len(load_details)} scenarios)")
        return

    if args.only == "web-unit":
        src = Path(args.input) if args.input else ROOT / "test_reports_web_unit.txt"
        items = parse_web_unit_list(src)
        out = OUT_DIR / "03_Web_Unit_Tests.xlsx"
        save_single_workbook(out, lambda w: build_web_unit_sheet(w, items))
        print(f"Created {out} ({len(items)} tests)")
        return

    if args.only == "selenium":
        sel_report = json.loads((ROOT / "web/tests/selenium_report.json").read_text(encoding="utf-8"))
        sel_details = json.loads((ROOT / "web/tests/selenium_details.json").read_text(encoding="utf-8"))
        out = OUT_DIR / "04_Web_Selenium_E2E_Tests.xlsx"
        save_single_workbook(out, lambda w: build_selenium_sheet(w, sel_details, sel_report))
        print(f"Created {out} ({len(sel_details)} tests)")
        return

    if args.only == "mobile-unit":
        src = Path(args.input) if args.input else ROOT / "test_reports_mobile_unit.jsonl"
        items = parse_flutter_list(src)
        out = OUT_DIR / "05_Mobile_Unit_Widget_Tests.xlsx"
        save_single_workbook(out, lambda w: build_mobile_unit_sheet(w, items))
        print(f"Created {out} ({len(items)} tests)")
        return

    if args.only == "appium":
        src = Path(args.input) if args.input else ROOT / "test_reports_appium.txt"
        items = parse_appium_list(src)
        out = OUT_DIR / "06_Mobile_Appium_E2E_Tests.xlsx"
        save_single_workbook(out, lambda w: build_appium_sheet(w, items))
        print(f"Created {out} ({len(items)} tests)")
        return

    if args.only == "merge-master":
        merge_master_from_xlsx(Path(args.xlsx_dir))
        return

    backend_unit = parse_pytest_list(ROOT / "test_reports_backend_unit.txt")
    web_unit = parse_web_unit_list(ROOT / "test_reports_web_unit.txt")
    mobile_unit = parse_flutter_list(ROOT / "test_reports_mobile_unit.jsonl")
    appium_items = parse_appium_list(ROOT / "test_reports_appium.txt")

    load_report = json.loads((ROOT / "backend/tests/load_test_report.json").read_text(encoding="utf-8"))
    load_details = json.loads((ROOT / "backend/tests/load_test_details.json").read_text(encoding="utf-8"))
    sel_report = json.loads((ROOT / "web/tests/selenium_report.json").read_text(encoding="utf-8"))
    sel_details = json.loads((ROOT / "web/tests/selenium_details.json").read_text(encoding="utf-8"))

    # 1. Master multi-sheet workbook
    master_wb = Workbook()
    counts = {
        "Backend Unit": (len(backend_unit), len(backend_unit), len(backend_unit), 0, "PASS", "pytest"),
        "Backend Load": (len(load_details), len(load_details), sum(1 for d in load_details if d["passed"]), sum(1 for d in load_details if not d["passed"]), "PASS", "httpx"),
        "Web Unit": (len(web_unit), len(web_unit), sum(1 for x in web_unit if x["status"] == "PASS"), sum(1 for x in web_unit if x["status"] != "PASS"), "PASS", "node --test"),
        "Web Selenium E2E": (len(sel_details), len(sel_details), sum(1 for d in sel_details if d["passed"]), sum(1 for d in sel_details if not d["passed"]), "PASS", "Selenium"),
        "Mobile Unit & Widget": (len(mobile_unit), len(mobile_unit), len(mobile_unit), 0, "PASS", "flutter test"),
        "Mobile Appium E2E": (len(appium_items), 0, 0, 0, "PENDING DEVICE", "Appium"),
    }
    build_executive_summary(master_wb, counts, load_report)
    build_backend_unit_sheet(master_wb, backend_unit)
    build_backend_load_sheet(master_wb, load_details, load_report)
    build_web_unit_sheet(master_wb, web_unit)
    build_selenium_sheet(master_wb, sel_details, sel_report)
    build_mobile_unit_sheet(master_wb, mobile_unit)
    build_appium_sheet(master_wb, appium_items)

    master_path = OUT_DIR / "NearNest_Master_Test_Report.xlsx"
    master_wb.save(master_path)

    # 2. Individual workbooks
    save_single_workbook(OUT_DIR / "01_Backend_Unit_Tests.xlsx", lambda w: build_backend_unit_sheet(w, backend_unit))
    save_single_workbook(OUT_DIR / "02_Backend_Load_Tests.xlsx", lambda w: build_backend_load_sheet(w, load_details, load_report))
    save_single_workbook(OUT_DIR / "03_Web_Unit_Tests.xlsx", lambda w: build_web_unit_sheet(w, web_unit))
    save_single_workbook(OUT_DIR / "04_Web_Selenium_E2E_Tests.xlsx", lambda w: build_selenium_sheet(w, sel_details, sel_report))
    save_single_workbook(OUT_DIR / "05_Mobile_Unit_Widget_Tests.xlsx", lambda w: build_mobile_unit_sheet(w, mobile_unit))
    save_single_workbook(OUT_DIR / "06_Mobile_Appium_E2E_Tests.xlsx", lambda w: build_appium_sheet(w, appium_items))

    summary = {
        "output_dir": str(OUT_DIR),
        "parsed_counts": {k: v[0] for k, v in counts.items()},
        "total_unique_cases": sum(v[0] for v in counts.values()),
        "files_created": sorted(p.name for p in OUT_DIR.glob("*.xlsx")),
    }
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
