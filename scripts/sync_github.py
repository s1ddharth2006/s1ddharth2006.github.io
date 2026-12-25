#!/usr/bin/env python3
"""
Sync the GitHub contribution calendar for s1ddharth2006.
Primary source: the public contribution graph on github.com (no token needed).
Fallback source: github-contributions-api.jogruber.de.
Outputs to:
  - data/github.json
  - data/github-data.js (for zero-CORS / offline viewing)
No external pip dependencies required.

Exits with status 1, leaving existing data untouched, if both sources fail.
"""

import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone

USERNAME = "s1ddharth2006"
DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
OUTPUT_JSON = os.path.join(DATA_DIR, "github.json")
OUTPUT_JS = os.path.join(DATA_DIR, "github-data.js")

GRAPH_URL = f"https://github.com/users/{USERNAME}/contributions"
FALLBACK_URL = f"https://github-contributions-api.jogruber.de/v4/{USERNAME}?y=last"

# A full graph is 53 weeks; anything much shorter means the source changed.
MIN_DAYS = 360


def get(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 portfolio-stats-sync"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read().decode("utf-8")


def parse_graph(html: str) -> list:
    """Extract [{date, count, level}] from GitHub's contribution graph markup."""
    counts = {}
    for cell_id, text in re.findall(r'<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<', html):
        match = re.match(r"\s*(No|[\d,]+) contributions?\b", text)
        if match:
            value = match.group(1)
            counts[cell_id] = 0 if value == "No" else int(value.replace(",", ""))

    days = []
    for tag in re.findall(r"<td\b[^>]*\bdata-date=[^>]*>", html):
        attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', tag))
        days.append({
            "date": attrs["data-date"],
            "count": counts[attrs["id"]],
            "level": int(attrs["data-level"]),
        })

    headline = re.search(r"([\d,]+)\s+contributions?\s+in (?:the last year|\d{4})\b", html)
    if not headline:
        raise ValueError("total not found in GitHub's markup")
    expected = int(headline.group(1).replace(",", ""))
    actual = sum(day["count"] for day in days)
    if actual != expected:
        raise ValueError(f"parsed {actual} contributions but GitHub reports {expected}")
    return days


def add_today(days: list, fetch_year) -> list:
    """The rolling graph stops at today's UTC date, but commits are filed under the
    author's own date, which in India starts 5.5 hours earlier. The calendar-year
    graph already holds that day, so take any newer active days from it."""
    ahead = (datetime.now(timezone.utc) + timedelta(hours=14)).strftime("%Y-%m-%d")
    newest = max(day["date"] for day in days)
    if ahead <= newest:
        return days
    try:
        year = fetch_year(ahead[:4])
    except Exception as e:
        print(f"Could not check for newer days: {e!r}", file=sys.stderr)
        return days
    return days + [day for day in year if newest < day["date"] <= ahead and day["count"] > 0]


def fetch_from_github() -> list:
    return add_today(
        parse_graph(get(GRAPH_URL)),
        lambda year: parse_graph(get(f"{GRAPH_URL}?from={year}-01-01&to={year}-12-31")),
    )


def fetch_from_fallback() -> list:
    return add_today(
        json.loads(get(FALLBACK_URL))["contributions"],
        lambda year: json.loads(get(FALLBACK_URL.replace("y=last", f"y={year}")))["contributions"],
    )


def fetch_days() -> list:
    for name, fetch in (("github.com", fetch_from_github), ("fallback API", fetch_from_fallback)):
        try:
            days = fetch()
            if len(days) < MIN_DAYS:
                raise ValueError(f"only {len(days)} days returned")
            print(f"Fetched {len(days)} days from {name}.")
            return sorted(days, key=lambda day: day["date"])
        except Exception as e:
            print(f"{name} failed: {e!r}", file=sys.stderr)
    raise RuntimeError("all GitHub sources failed")


def main():
    try:
        days = fetch_days()
    except RuntimeError as e:
        print(f"Error: {e}. Existing data preserved.", file=sys.stderr)
        sys.exit(1)

    active = [day for day in days if day["count"] > 0]
    data = {
        "username": USERNAME,
        "totalContributions": sum(day["count"] for day in active),
        "activeDays": len(active),
        "lastUpdated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "contributions": [
            {"date": day["date"], "count": day["count"], "level": day["level"]} for day in active
        ],
    }
    print(f"Contributions: {data['totalContributions']}, active days: {data['activeDays']}")

    payload = json.dumps(data, indent=2)
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(OUTPUT_JSON, "w", encoding="utf-8", newline="\n") as f:
        f.write(payload + "\n")
    with open(OUTPUT_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write(f"// Auto-generated by scripts/sync_github.py\nwindow.GITHUB_STATIC_DATA = {payload};\n")


if __name__ == "__main__":
    main()
