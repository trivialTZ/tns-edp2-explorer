"""The supernova as an animation: strips of real DP2 nights for the events of the samples (PROPRIETARY pixels; encrypted layers and private build only).

Per event one WebP strip of 120 px squares (0.2 arcsec, north up), all with the same grid, PSF width and stretch: the DP2 template of one
band (r or i), one square per night, and our template without supernova light where it is verified in that band. The nights are chosen by one
rule from the photometry and the free-redshift fit, so both layers show the same images; the phases come in the browser from the fit each
layer shows. The strips sit in extra shards of their own under SHARD_KEY, {row: {im, b, t, n, w, o, h}}: b = band, t = MJD of the nights, n = visits
per night, w = FWHM [arcsec], o = 1 when the last square is our template. PER_SHARD events go into one shard in the order of the gallery
(docs/samples.js PAGE), so a page of cards needs one shard. The column edp2_fu_anim counts these shards from 0, and
followup.anim0 is the catalogue shard number of the first. t may be empty (fewer than 4 good nights). g (only where there is one) = gaps of the
DP2 template, [[arcsec east, arcsec north, radius], ...]: a bright star that is on the nights and not in the template, whose pixels were left out there.
h = share of the light at the event (0.9 arcsec) that is there on every night: near 1 the supernova is hard to see.

Input: PRIVATE/dp2_anim/ (or $TNSX_ANIM_DIR): frames/<diaObjectId>.json, strips/<diaObjectId>.webp, gaps.json {diaObjectId: gaps} (optional) and a
README.md that records a passed audit.
Events without files have no animation; the column stays empty for them. Without the folder the build is as before.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

import pandas as pd

import common as C
import stamps as ST

DIR = Path(os.environ.get("TNSX_ANIM_DIR", C.PRIVATE / "dp2_anim"))
SHARD_KEY = "_anim"                 # reserved key in a shard (docs/app.js K.ANIM_KEY)
COLUMN = "edp2_fu_anim"
PER_SHARD = 24                      # docs/samples.js PAGE


def available(d: Path | None = None) -> bool:
    d = d or DIR
    return (d / "README.md").is_file() and "AUDIT PASS" in (d / "README.md").read_text(errors="ignore") and any((d / "frames").glob("*.json"))


def add(F: dict, class_key, d: Path | None = None) -> None:
    """Read the strips of the listed events: F["anim"] = [(diaObjectId, entry), ...] in gallery order. class_key: dp2_followup.class_key."""
    d = d or DIR
    L = F["L"]
    S = L[L["status"].notna()]                         # the three samples have a status
    S = S.assign(_k=[class_key(c) for c in S["cls"]], _s=-pd.to_numeric(S["S"], errors="coerce")).sort_values(["_k", "_s", "diaObjectId"], na_position="last")
    gaps = json.loads((d / "gaps.json").read_text()) if (d / "gaps.json").is_file() else {}
    F["anim"] = []
    for i, lv in zip(S["diaObjectId"], S["level"]):
        f, w = d / "frames" / f"{i}.json", d / "strips" / f"{i}.webp"
        if not (f.is_file() and w.is_file()):
            continue
        j = json.loads(f.read_text())
        if j["id"] != i or j["band"] not in "ugrizy" or (j["frames"] and len(j["frames"]) < 4):
            raise SystemExit("refusing: a file in frames/ does not belong to its event or has fewer than 4 nights")
        F["anim"].append((lv, i, {"im": ST.data_uri(w.read_bytes()), "b": j["band"], "t": [round(float(x["mjd"]), 4) for x in j["frames"]],
                                  "n": [int(x["n"]) for x in j["frames"]], "w": round(float(j["fwhm"]), 2), "o": int(bool(j["own"])),
                                  **({"h": round(float(j["host"]), 2)} if j.get("host") is not None else {}),
                                  **({"g": [[round(float(v), 1) for v in q[:3]] for q in gaps[i]]} if gaps.get(i) else {})}))
    at, last, k, n = {}, None, -1, 0                    # a new shard for each level and after PER_SHARD events
    for lv, i, _ in F["anim"]:
        if lv != last or n == PER_SHARD:
            k, last, n = k + 1, lv, 0
        at[i] = k
        n += 1
    F["anim_at"] = at
    L["anim"] = pd.Series([at.get(i) for i in L["diaObjectId"]], index=L.index, dtype=object)
    F["by_row"] = {r["row"]: r for r in L.to_dict("records")}
    F["cols"] = [*F["cols"], COLUMN]


def shards(F: dict, start: int, base: int) -> dict[int, dict]:
    """{extra shard: {SHARD_KEY: {row: entry}}}, numbered on from `start`; F["anim0"] = catalogue shard number of the first one."""
    row = dict(zip(F["L"]["diaObjectId"], F["L"]["row"]))
    out: dict[int, dict] = {}
    for _, i, o in F.get("anim", []):
        out.setdefault(start + F["anim_at"][i], {SHARD_KEY: {}})[SHARD_KEY][row[i]] = o
    F["anim0"] = base + start
    return out
