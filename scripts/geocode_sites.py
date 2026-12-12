#!/usr/bin/env python3
"""Auto-fill missing coordinates in sites.csv using OpenStreetMap Nominatim.

Dive spots (reefs, wrecks) are rarely in OSM, so this works for beaches, towns,
lagoons, marinas... Results are marked confidence=auto: check them with /dives/locate/.

Usage (from the repo root):
    python scripts/geocode_sites.py                 # fill only MISSING sites
    python scripts/geocode_sites.py --dry-run       # print queries, change nothing
"""
import argparse, csv, json, re, sys, time, urllib.parse, urllib.request

LOG = "assets/dives/data/logbook-scuba.csv"
SITES = "assets/dives/data/sites.csv"
COUNTRY = {"italia": "it", "italy": "it", "francia": "fr", "france": "fr", "egitto": "eg", "egypt": "eg",
           "stati uniti d'america": "us", "arabia saudita": "sa", "spagna": "es", "grecia": "gr", "croazia": "hr"}

def norm(s):
    return re.sub(r"\s+", " ", s).strip()

def clean_query(name):
    name = re.sub(r"\(.*?\)", "", name)
    name = re.sub(r"\b(wreck|relitto|secca|fuori AMP)\b,?", "", name, flags=re.I)
    return norm(name.strip(" ,"))

def geocode(q, cc):
    params = {"format": "json", "limit": 1, "q": q}
    if cc:
        params["countrycodes"] = cc
    req = urllib.request.Request("https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(params),
                                 headers={"User-Agent": "alepuglisi-dive-map/1.0 (personal website)"})
    with urllib.request.urlopen(req, timeout=20) as r:
        data = json.load(r)
    return (float(data[0]["lat"]), float(data[0]["lon"]), data[0]["display_name"]) if data else None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    country = {}
    with open(LOG, encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f, delimiter=";"):
            site = norm(row.get("Sito d’immersione") or row.get("Dive site") or "")
            if site and (row.get("Paese") or row.get("Country")):
                country.setdefault(site, norm(row.get("Paese") or row.get("Country")).lower())

    with open(SITES, encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    done = 0
    for r in rows:
        if r["lat"].strip() and r["lon"].strip():
            continue
        q = clean_query(r["site"])
        cc = COUNTRY.get(country.get(r["site"], ""), "")
        print(f"- {r['site']!r} -> query {q!r} country={cc or '?'}")
        if args.dry_run:
            continue
        try:
            res = geocode(q, cc)
        except Exception as e:
            print("   error:", e); res = None
        time.sleep(1.1)  # Nominatim usage policy: max 1 request/second
        if res:
            r["lat"], r["lon"], r["confidence"] = f"{res[0]:.5f}", f"{res[1]:.5f}", "auto"
            r["note"] = "auto: " + res[2][:80]
            done += 1
            print("   found", r["lat"], r["lon"])
        else:
            print("   not found")
    if not args.dry_run:
        with open(SITES, "w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=["site", "lat", "lon", "confidence", "note"])
            w.writeheader(); w.writerows(rows)
        print(f"Updated {done} site(s). Verify them at /dives/locate/")

if __name__ == "__main__":
    sys.exit(main())
