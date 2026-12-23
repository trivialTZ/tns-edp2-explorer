"""Two additions to the DP2 sample pages (PROPRIETARY; encrypted layers and private build only).

Zero levels. The DP2 template of a band can hold supernova light, so every SALT3 fit has a free zero level per band (`bl` in the
shard entry `edp2_salt`). The front end shows them as a table (events of the three samples). This module adds the number of
nights before the supernova per band (`pre`) and the 1-sigma errors where the fit has them (`ble`). A night, i.e. a nightly
point the fit used, is before the supernova when mjd < t0 - 20 (1 + z), with t0 and z of the shown fit; the SALT3 model is
zero there.

Supernova-free templates. For a few events a template was built from DP2 visits before the supernova (a trial and a pilot in
rubin_hackathon). For its verified bands the shards carry, under SHARD_KEY, {row: {band: {im, n, w, f, e, s}}}: im = the DP2
template, the own template and their difference side by side (WebP data URI, common PSF, one stretch), n = visits in the own
template, w = weight of the heaviest one, f and e = supernova light left in the DP2 template and its error [nJy], s = FWHM of
the common PSF [arcsec]. The column edp2_fu_tmpl holds the bands.

Input: PRIVATE/dp2_templates/ (or $TNSX_TEMPLATES_DIR): zero_err_team.parquet, zero_err_group.parquet, templates.parquet,
stamps/<diaObjectId>_<band>.webp and a README.md that records a passed audit. Without it the build is as before. Each layer
has its own zero levels; the column `group` of templates.parquet says what the group layer shows.
"""
from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pandas as pd

import common as C
import stamps as ST

DIR = Path(os.environ.get("TNSX_TEMPLATES_DIR", C.PRIVATE / "dp2_templates"))
# further batches in the same format (templates.parquet, stamps/, README.md with a passed audit), one folder per line in more.txt or in
# TNSX_TEMPLATES_MORE (separated by ":"); each is used as soon as it is complete
_LIST = DIR / "more.txt"
MORE = [Path(p.strip()) for p in os.environ.get("TNSX_TEMPLATES_MORE", _LIST.read_text().replace("\n", ":") if _LIST.is_file() else "").split(":") if p.strip()]
SHARD_KEY = "_templates"            # reserved key in a shard (docs/app.js K.TMPL_KEY)
COLUMN = "edp2_fu_tmpl"
BANDS = "ugrizy"
PRE_D = 20.0                        # rest-frame days before peak
ZERO_TOL = 0.01                     # nJy: a stored zero level must be the one of the exported model


def available(d: Path | None = None) -> bool:
    d = d or DIR
    need = ("zero_err_team.parquet", "zero_err_group.parquet", "templates.parquet", "README.md")
    return all((d / f).is_file() for f in need) and "AUDIT PASS" in (d / "README.md").read_text(errors="ignore")


def _ids(df: pd.DataFrame, where: str) -> pd.DataFrame:
    if not df["diaObjectId"].map(lambda v: isinstance(v, str) and v.isdigit()).all():
        raise SystemExit(f"refusing: {where} diaObjectIds are not digit strings")
    return df


def add(F: dict, d: Path | None = None) -> None:
    """Put the additions on a loaded sample list (dp2_followup.load): F["models"][id]["pre"] and ["ble"], F["tmpl"] = {id: {band: {...}}}, the list column `tmpl`."""
    d = d or DIR
    L, mo = F["L"], F["model_frame"]
    z = _ids(pd.read_parquet(d / f"zero_err_{'group' if F['group'] else 'team'}.parquet"), "zero levels")
    base = mo.groupby(["diaObjectId", "band"])["baseline"].first()
    z = z[z["diaObjectId"].isin(L["diaObjectId"])]
    got = base.reindex(pd.MultiIndex.from_frame(z[["diaObjectId", "band"]])).to_numpy(float)
    if not (np.abs(got - z["zero"].to_numpy(float)) < ZERO_TOL).all():
        raise SystemExit("refusing: the zero levels are not those of the exported fits (rerun scripts/s3_tables.py)")
    for i, g in z.groupby("diaObjectId"):
        F["models"][i]["ble"] = {b: round(float(e), 1) for b, e in zip(g["band"], g["err"])}
    S = L[L["status"].notna() & L["fit"].notna()].set_index("diaObjectId")      # the three samples have a status
    lc = F["lc_frame"]
    lc = lc[lc["used"].astype(bool) & lc["diaObjectId"].isin(S.index)]
    cut = lc["diaObjectId"].map(S["t0"].astype(float) - PRE_D * (1 + S["z"].astype(float)))
    pre = lc[lc["mjd"] < cut].groupby(["diaObjectId", "band"]).size()
    for i in S.index:
        m = F["models"].get(i)
        if m:
            m["pre"] = {b: int(pre.get((i, b), 0)) for b in m["bl"]}
    ready = lambda m: all((m / f).is_file() for f in ("templates.parquet", "README.md")) and "AUDIT PASS" in (m / "README.md").read_text(errors="ignore")      # noqa: E731
    more = [m for m in MORE if ready(m)] if d == DIR else []
    t = pd.concat([_ids(pd.read_parquet(p / "templates.parquet"), "templates").assign(dir=str(p)) for p in [d, *more]], ignore_index=True)
    t = t.drop_duplicates(["diaObjectId", "band"])              # the first folder wins
    if F["group"]:
        t = t[t["group"].astype(bool)]
    t = t[t["diaObjectId"].isin(L["diaObjectId"])]
    F["tmpl"] = {}
    for r in t.to_dict("records"):
        F["tmpl"].setdefault(r["diaObjectId"], {})[r["band"]] = {
            "im": ST.data_uri((Path(r["dir"]) / "stamps" / f"{r['diaObjectId']}_{r['band']}.webp").read_bytes()), "n": int(r["n_visits"]), "w": round(float(r["top_weight"]), 2),
            "f": int(round(float(r["left"]))), "e": int(round(float(r["left_err"]))), "s": round(float(r["fwhm"]), 2)}
    F["tmpl"] = {i: {b: o[b] for b in BANDS if b in o} for i, o in F["tmpl"].items()}
    L["tmpl"] = ["".join(F["tmpl"][i]) if i in F["tmpl"] else None for i in L["diaObjectId"]]
    F["by_row"] = {r["row"]: r for r in L.to_dict("records")}
    F["cols"] = [*F["cols"], COLUMN]


def put_shards(F: dict, tns_sh: dict[int, dict], xsh: dict[int, dict], cat_shard: pd.Series, x_shard: pd.Series, base: int) -> int:
    """The images, in the shard of each row. Returns the number of events."""
    row = dict(zip(F["L"]["diaObjectId"], F["L"]["row"]))
    for i, o in F.get("tmpl", {}).items():
        n = row[i]
        box = tns_sh.setdefault(int(cat_shard[n]), {}) if n in cat_shard.index else xsh.setdefault(int(x_shard[n]) - base, {})
        box.setdefault(SHARD_KEY, {})[n] = o
    return len(F.get("tmpl", {}))
