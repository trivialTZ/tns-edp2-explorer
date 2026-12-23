#!/usr/bin/env python3
"""Assemble the site's JS data files from the normalized photometry.

    python build/assemble.py --mode public                  # -> docs/data/ (committed, GitHub Pages)
    python build/assemble.py --mode public --encrypt-edp2   # + docs/data/edp2/ (ciphertext only)
    python build/assemble.py --mode public --encrypt-edp2 --rotate   # same, with a new salt/key
    python build/assemble.py --mode public --encrypt-edp2 --encrypt-group   # + docs/data/edp2g/, the reduced group layer
    python build/assemble.py --mode private                 # -> PRIVATE/site/ (full copy, EDP2 included)

Public mode refuses to emit private sources or columns in plaintext. Without
--encrypt-edp2 it never reads anything under PRIVATE and removes docs/data/edp2/.
With --encrypt-edp2 it also reads the private EDP2 inputs and writes them only as
AES-256-GCM ciphertext (build/crypto_layer.py, SCHEMA.md section 3), keyed by the
TNSX_SITE_PASSWORD team password, then self-checks the result. The key and every
unchanged file are kept while the password is unchanged; --rotate forces a new key. --encrypt-group
adds a second layer with its own password (TNSX_GROUP_PASSWORD) and less in it (build/group_layer.py). Private mode
refuses to write inside this repo.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

import common as C
import dp2_salt as D
import dp2_anim as AN
import dp2_extras as EX
import dp2_followup as FU
import group_layer as GL
import hosts as H
import stamps as ST
import host_photoz as HP

PUBLIC_NORM_FILES = ["ztf.parquet", "tns.parquet", "lsst_alert.parquet"]
SPEC_NORM = C.NORM / "tns_spec.parquet"                    # build/fetch_tns_spectra.py (public TNS spectra)
EDP2_NORM = C.PRIVATE_NORM / "edp2.parquet"
EDP2_OBJECTS = C.PRIVATE_NORM / "edp2_objects.parquet"
EDP2_BROKEN = C.PRIVATE_NORM / "broken_scale.parquet"       # points whose flux scale is broken (name, band, mjd): never drawn
EDP2_COADD = C.PRIVATE_NORM / "edp2_coadd.parquet"         # build/fetch_edp2_coadd.py
EDP2_COLS = ["edp2_id", "edp2_sep", "edp2_ndia", "edp2_lead", "edp2_tc", "edp2_coadd", "edp2_coadd_bands", "edp2_stamp"]
CODE_SUFFIXES = {".html", ".js", ".css", ".svg", ".png", ".ico", ".txt"}
ROUND = {"ra": 6, "dec": 6, "z": 5, "disc_mjd": 4, "disc_mag": 2, "edp2_sep": 3, "edp2_lead": 2, "lead_alert": 2}
SITE_URL = "https://trivialtz.github.io/tns-edp2-explorer/"
REPO_URL = "https://github.com/trivialTZ/tns-edp2-explorer"
ZENODO_DOI = None        # set to the concept DOI once the repository is archived on Zenodo (CITATION.cff too)
DOWNLOAD_DIR = "download"


def _clean(v, nd=None):
    if v is None or (isinstance(v, float) and not np.isfinite(v)):
        return None
    if isinstance(v, (np.floating, float)):
        return round(float(v), nd) if nd is not None else float(v)
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.bool_,)):
        return bool(v)
    if v is pd.NA:
        return None
    return v


def build_catalog(mode: str) -> pd.DataFrame:
    m = pd.read_csv(C.MATCH_CSV, dtype={"diaObjectId": "string"}, low_memory=False)
    cat = pd.DataFrame({
        "name": m["name"].astype(str),
        "prefix": m["name_prefix"],
        "ra": m["tns_ra"],
        "dec": m["tns_dec"],
        "type": m["tns_type"],
        "z": m["tns_z"],
        "group": m["reporting_group"],
        "disc_mjd": m["disc_mjd"],
        "disc_mag": m["discoverymag"],
        "disc_filter": pd.NA,
        "internal": m["internal_names"].fillna(""),
        "n_visits": m["n_visits"].fillna(0).astype(int),
        "n_visits_active": m["n_visits_active"].fillna(0).astype(int),
    })
    # Refresh classification fields from the newer TNS dump when available.
    if C.TNS_DUMP.exists():
        d = pd.read_parquet(C.TNS_DUMP, columns=["objname", "name_prefix", "type", "redshift",
                                                 "reporting_group", "filter"])
        d = d.drop_duplicates("objname").set_index("objname")
        j = d.reindex(cat["name"])
        for col, src in [("prefix", "name_prefix"), ("type", "type"), ("z", "redshift"),
                         ("group", "reporting_group"), ("disc_filter", "filter")]:
            new = j[src].to_numpy()
            has = pd.notna(new) & (pd.Series(new).astype(str).str.strip() != "").to_numpy()
            cat.loc[has, col] = new[has]
    cat["alert_ids"] = ""
    p = C.NORM / "lsst_alert_ids.parquet"
    if p.exists():
        a = pd.read_parquet(p)
        a["alert_id"] = a["alert_id"].astype(str)
        ids = a.groupby("name")["alert_id"].agg(lambda s: ",".join(sorted(set(s))))
        cat["alert_ids"] = cat["name"].map(ids).fillna("")
    cat["n_spec"], cat["spec_types"] = 0, ""
    p = C.NORM / "tns_spectra.parquet"
    if p.exists():
        s = pd.read_parquet(p).drop_duplicates("name").set_index("name")
        cat["n_spec"] = cat["name"].map(s["n_spectra"]).fillna(0).astype(int)
        cat["spec_types"] = cat["name"].map(s["spec_types"]).fillna("").astype(str)
    cat["region"] = survey_region(cat)
    cat["debass"] = pd.Series(pd.NA, index=cat.index, dtype="string")
    if C.DEBASS_NORM.exists():
        d = pd.read_parquet(C.DEBASS_NORM).drop_duplicates("name").set_index("name")
        cat["debass"] = cat["name"].map(d["debass"]).astype("string")
    if mode == "private":
        p = C.PRIVATE_NORM / "edp2_objects.parquet"
        if p.exists():
            e = pd.read_parquet(p).drop_duplicates("name").set_index("name")
            e["diaObjectId"] = e["diaObjectId"].astype("string")
        else:  # fall back to the cross-match table
            e = m[m["sep_arcsec"].le(C.MATCH_RADIUS_AS)].set_index("name")
            e = e.assign(n_fp=np.nan)
        cat["edp2_id"] = cat["name"].map(e["diaObjectId"]).astype("string")
        cat["edp2_sep"] = cat["name"].map(e["sep_arcsec"])
        cat["edp2_ndia"] = cat["name"].map(e["nDiaSources"])
        cat["edp2_lead"] = cat["name"].map(e["lead_days"])
        cat["edp2_tc"] = cat["name"].map(e["time_consistent"])
        cat["edp2_coadd"], cat["edp2_coadd_bands"] = None, None
        if EDP2_COADD.exists():
            k = pd.read_parquet(EDP2_COADD).drop_duplicates("name").set_index("name")
            cat["edp2_coadd"] = cat["name"].map(k["edp2_coadd"]).astype("boolean")
            cat["edp2_coadd_bands"] = cat["name"].map(k["edp2_coadd_bands"]).astype("string")
        # bands of the DP2 deep-coadd stamp (build/fetch_edp2_stamps.py), "" when none was fetched
        cat["edp2_stamp"] = [("".join(ST._dp2_bands(n)) or None) for n in cat["name"]]
    return cat.sort_values(["disc_mjd", "name"]).reset_index(drop=True)


def _unit(ra, dec) -> np.ndarray:
    ra, dec = np.radians(np.asarray(ra, float)), np.radians(np.asarray(dec, float))
    return np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)], -1)


def survey_region(cat: pd.DataFrame) -> list[str]:
    """DDF field name when a dp2.Visit aimed at an LSST Deep Drilling Field covers the object, else "WFD".

    dp2.Visit has no survey-programme column, so this is positional (common.DDF_FIELDS). "WFD"
    therefore also holds the commissioning science-validation fields outside the DDFs.
    """
    v = pd.read_csv(C.VISITS_CSV, usecols=["ra", "dec"])
    vu = _unit(v["ra"], v["dec"])
    field = np.full(len(v), "", dtype=object)
    for name, centres in C.DDF_FIELDS.items():
        for c in centres:
            near = vu @ _unit(*c) >= np.cos(np.radians(C.DDF_POINTING_DEG))
            field[near & (field == "")] = name
    ddf = field != ""
    vu, field = vu[ddf], field[ddf]
    cos_r, out = np.cos(np.radians(C.TICK_RADIUS_DEG)), []
    for o in _unit(cat["ra"], cat["dec"]):
        f = pd.Series(field[vu @ o >= cos_r])
        out.append(f.value_counts().index[0] if len(f) else "WFD")
    return out


def load_phot(mode: str, cat: pd.DataFrame) -> pd.DataFrame:
    files = [C.NORM / f for f in PUBLIC_NORM_FILES]
    if mode == "private":
        files.append(EDP2_NORM)
    ph = read_phot(files, cat)
    if mode == "public" and ph["source"].isin(C.PRIVATE_SOURCES).any():
        sys.exit("refusing: private sources found in public inputs")
    return ph


def drop_broken(ph: pd.DataFrame, path: Path | None = None) -> pd.DataFrame:
    """Leave out the EDP2 points of visits whose flux scale is broken at the object: flux and error are both far too small there. Without the file nothing changes."""
    p = path or EDP2_BROKEN
    if not p.exists() or not ph["source"].astype(str).str.startswith("edp2").any():
        return ph
    b = pd.read_parquet(p)
    bad = pd.MultiIndex.from_arrays([b["name"].astype(str), b["mjd"].round(4)])
    m = ph["source"].isin(["edp2_dia", "edp2_fp"]) & pd.MultiIndex.from_arrays([ph["name"].astype(str), ph["mjd"].astype(float).round(4)]).isin(bad)
    print(f"  left out {int(m.sum()):,} EDP2 points with a broken flux scale ({ph.loc[m, 'name'].nunique()} objects)")
    return ph[~m]


def read_phot(files: list[Path], cat: pd.DataFrame) -> pd.DataFrame:
    parts = []
    for f in files:
        if f.exists():
            parts.append(pd.read_parquet(f))
            print(f"  read {f.name}: {len(parts[-1]):,} rows")
        else:
            print(f"  (missing {f})")
    if not parts:
        return C.empty_norm()
    ph = drop_broken(pd.concat(parts, ignore_index=True))
    # Re-apply the epoch window (defence in depth) and keep catalog objects only.
    disc = cat.set_index("name")["disc_mjd"]
    d = ph["name"].map(disc)
    keep = d.notna() & ph["mjd"].between(d - C.WINDOW_PRE_D, d + C.WINDOW_POST_D)
    print(f"  kept {int(keep.sum()):,} of {len(ph):,} rows after window/catalog filter")
    return ph[keep].sort_values(["name", "source", "mjd"]).reset_index(drop=True)


def encode_lc(g: pd.DataFrame) -> dict:
    def fl(a, nd):
        return [None if not np.isfinite(v) else round(float(v), nd) for v in a]
    return {"t": fl(g["mjd"].to_numpy(float), 5), "b": g["band"].astype(str).tolist(),
            "f": fl(g["flux"].to_numpy(float), 1), "e": fl(g["flux_err"].to_numpy(float), 1),
            "k": g["kind"].astype(int).tolist(), "l": fl(g["lim_mag"].to_numpy(float), 2),
            "x": g["note"].fillna("").astype(str).tolist()}


def stats_block() -> dict:
    s = json.loads(C.SUMMARY_JSON.read_text())
    m = pd.read_csv(C.MATCH_CSV, usecols=["sep_arcsec"])
    r, dc, ctl = s["real"], s["dia_coverage"], s["control"]
    return {
        "TNS objects discovered MJD 60730-61047": s["tns_in_window"],
        "within 2.1 deg of an EDP2 visit centre (this site)": r["n"],
        "with a visit in [disc-30, disc+100] d": r["active_coverage"],
        "matched to an EDP2 DiaObject within 2\"": r["matched_2as"],
        "matched within 0.5\"": int(m["sep_arcsec"].le(0.5).sum()),
        "median match separation (arcsec)": round(r["sep_arcsec_median"], 2),
        "chance-match rate, 60\" offset control": f"{ctl['matched_2as'] / ctl['n']:.1%}",
        "unmatched visited objects with no DiaObject within 30\"":
            f"{dc['unmatched_zero_dia_30as_frac']:.1%}",
        "recovery inside DIA coverage, <=2\" (sparse-field corrected)":
            f"{dc['est_recovery_2as_sparse_corrected']:.0%}",
        "recovery inside DIA coverage, <=0.5\"": f"{dc['est_recovery_0p5as_sparse_corrected']:.0%}",
    }


def notes(mode: str) -> list[str]:
    n = [
        "Fluxes are in nJy (AB zero point 31.4). TNS-reported magnitudes are converted assuming AB.",
        f"Epochs are limited to {C.WINDOW_PRE_D:.0f} d before to {C.WINDOW_POST_D:.0f} d after TNS discovery.",
        "LSSTCam pointing ticks come from the dp2.Visit table. A visit centre within 1.75 deg does not "
        "guarantee the object fell on a detector or was processed: 88% of visited-but-unmatched objects "
        "have no DiaObject within 30\".",
        "Rubin alert-stream diaObjectIds and DP2 catalog diaObjectIds are different ID spaces; "
        "alerts are associated by position (2\").",
        "Survey region: DDF when a dp2.Visit pointed within 1 deg of an LSST Deep Drilling Field centre "
        "(COSMOS, ECDFS, EDFS, ELAIS-S1, XMM-LSS) covers the object, otherwise WFD. dp2.Visit has no "
        "survey-programme column, so WFD here also includes commissioning science-validation fields.",
        "DEBASS: objects whose `Following?` status in the DEBASS follow-up sheet is FINISHED or YES.",
    ]
    if mode == "public":
        n.insert(0, "Rubin DP2 (EDP2) catalog photometry is proprietary under the Rubin Data Policy "
                    "(RDO-13) and is not included. The cross-match numbers on this page are aggregate "
                    "derived statistics.")
    else:
        n.insert(0, "PROPRIETARY: contains Rubin DP2 catalog photometry. For Rubin data-rights holders "
                    "only. Do not redistribute or post publicly (Rubin Data Policy RDO-13).")
        n.append("EDP2 match: nearest dp2.DiaObject within 2\" of the TNS position. About 6% of matches "
                 "are expected to be chance coincidences, mostly at 1-2\".")
        n.append("EDP2 deep coadd: the TNS position lies inside a dp2.CoaddPatches patch polygon; bands are "
                 "the ivoa.ObsCore LSST.DP2 deep_coadd bands of that patch. Being within 2.1 deg of a visit "
                 "centre (this catalogue) is a wider area than the deep-coadd footprint.")
    return n


def table_rows(df: pd.DataFrame, cols: list[str]) -> list[list]:
    return [[_clean(v, ROUND.get(c) if isinstance(v, (float, np.floating)) else None)
             for c, v in zip(cols, r)] for r in df[cols].itertuples(index=False, name=None)]


def source_meta(ph: pd.DataFrame, sources: list[str]) -> dict:
    return {s: {**{k: C.SOURCES[s][k] for k in ("label", "desc", "survey")},
                "n_objects": int(ph.loc[ph["source"] == s, "name"].nunique()),
                "n_points": int((ph["source"] == s).sum())} for s in sources}


def add_source_columns(cat: pd.DataFrame, ph: pd.DataFrame, sources: list[str]) -> None:
    """n_<source> (measurements, limits excluded), t0_<source>, t1_<source> per object."""
    meas = ph[ph["kind"] != C.KIND_UL]
    for s in sources:
        g = meas[meas["source"] == s].groupby("name")["mjd"]
        cat[f"n_{s}"] = cat["name"].map(g.size()).fillna(0).astype(int)
        cat[f"t0_{s}"] = cat["name"].map(g.min())
        cat[f"t1_{s}"] = cat["name"].map(g.max())


def shard_payloads(ph: pd.DataFrame, cat: pd.DataFrame) -> dict[int, dict]:
    """{shard: {name: {source: LC}}} for every shard of the catalogue (empty dict if no data)."""
    shard_of = cat.set_index("name")["shard"]
    ph = ph.assign(shard=ph["name"].map(shard_of))
    out = {sh: {} for sh in range(int(cat["shard"].max()) + 1)}
    for (sh, name, src), g in ph.groupby(["shard", "name", "source"], sort=False):
        out[int(sh)].setdefault(name, {})[src] = encode_lc(g)
    return out


def edp2_layer(cat: pd.DataFrame, host_split=None, group: bool = False) -> tuple[dict, dict[int, dict], set[str], dict[int, dict]]:
    """Plaintext of the encrypted team-access layer, aligned with the public catalogue.

    Returns (catalog payload, {shard: {name: {edp2_dia|edp2_fp: LC}}}, diaObjectIds for the
    leak scan). These objects are PROPRIETARY: they may only be handed to crypto_layer.
    host_split = (public rows, encrypted-only rows, public images, fits_withheld) adds the
    encrypted-only host rows (and, while public fits are withheld, the public rows' full
    values) to the catalogue payload, and their figures as data URIs to the shards.
    group = the reduced layer for a wider group: the public version of the sample list, then group_layer.restrict().
    """
    for f in (EDP2_NORM, EDP2_OBJECTS):
        if not f.exists():
            sys.exit(f"refusing --encrypt-edp2: missing private input {f}")
    priv = build_catalog("private").drop_duplicates("name").set_index("name")
    e = pd.DataFrame({"name": cat["name"].to_numpy()})
    for c in EDP2_COLS:
        e[c] = e["name"].map(priv[c])
    print("[edp2] photometry")
    ph = read_phot([EDP2_NORM], cat)
    if not ph["source"].isin(C.PRIVATE_SOURCES).all():
        sys.exit("refusing --encrypt-edp2: edp2.parquet holds non-EDP2 sources")
    sources = [s for s in C.PRIVATE_SOURCES if s in set(ph["source"])]
    add_source_columns(e, ph, sources)
    salt = D.load() if D.available() else None       # team-only list: DP2 SALT-pass candidates
    fu = load_followup(salt, cat, group)              # team-only: the DP2 sample list (build/dp2_followup.py)
    if salt is not None:
        t = D.tns_columns(salt, e["name"])
        for c in D.SALT_COLS:
            e[c] = t[c].to_numpy()
        for c in ("n_edp2_night", "t0_edp2_night", "t1_edp2_night"):
            e[c] = 0 if c.startswith("n_") else None
        if fu is not None:
            FU.apply_rows(fu, e)
    cols = [c for c in e.columns if c != "name"]
    payload = {                    # no timestamp: unchanged data must give an unchanged plaintext
        "v": 1,
        "names": e["name"].tolist(),
        "cols": cols,
        "rows": table_rows(e, cols),
        "sources": source_meta(ph, sources),
        "notes": notes("private"),
        "match_radius_arcsec": C.MATCH_RADIUS_AS,
    }
    ids = set(pd.read_parquet(EDP2_OBJECTS, columns=["diaObjectId"])["diaObjectId"].dropna().astype(str))
    if salt is not None:
        ids |= set(salt["c"]["diaObjectId"])
    if fu is not None:
        ids |= fu["ids"]
    matched = int(e["edp2_id"].notna().sum())
    print(f"[edp2] {matched:,} objects with a DiaObject, {len(ph):,} points, "
          f"{len(sources)} sources (encrypting; nothing is written in plaintext)")
    shards = shard_payloads(ph, cat)
    dp2 = ST.dp2_images(e.loc[e["edp2_stamp"].notna(), "name"])
    e["edp2_stamp"] = e["name"].map({n: bands for n, (_, bands) in dp2.items()})   # usable bands only
    payload["rows"] = table_rows(e, cols)
    shard_of = cat.set_index("name")["shard"]
    for n, (b, _) in dp2.items():
        shards[int(shard_of[n])].setdefault(ST.SHARD_KEY, {})[n] = ST.data_uri(b)
    print(f"[edp2] {len(dp2)} DP2 deep-coadd stamps embedded in the encrypted shards")
    if host_split is not None:
        pub, priv, pub_imgs, withheld = host_split
        uris = {n: u for n in priv["name"] if (u := H.data_uri(n, C.PRIVATE_CACHE / "hosts_webp"))}
        withheld = withheld and not group
        rows = pd.concat([priv, pub]) if withheld else priv
        payload["hosts"] = H.table(rows, {**{n: "shard" for n in uris}, **{n: "file" for n in pub_imgs}})
        shard_of = cat.set_index("name")["shard"]
        for n, u in uris.items():
            shards[int(shard_of[n])].setdefault(H.SHARD_IMG_KEY, {})[n] = u
        print(f"[edp2] hosts: {len(priv)} encrypted-only rows, {len(uris)} embedded figures"
              + (f", plus the withheld fits of {len(pub)} public rows" if withheld else ""))
    have = set(host_split[0]["name"]) | set(host_split[1]["name"]) if host_split is not None else set()
    xshards = salt_layer(salt, cat, payload, shards, have, fu) if salt is not None else {}
    if not group:                                  # the candidate-galaxy tables are no part of the samples
        HP.attach_to_payload(payload)
    if group:
        payload = GL.restrict(payload, shards, xshards)
    return payload, shards, ids, xshards


XCOLS = ["name", "prefix", "ra", "dec", "disc_mjd", "region", "shard", "edp2_id", "edp2_stamp",
         "n_edp2_night", "t0_edp2_night", "t1_edp2_night", *D.SALT_COLS]      # columns of the DP2-only rows


def xcols(fu: dict | None) -> list[str]:
    """Columns of the DP2-only rows; the follow-up adds its edp2_fu* columns."""
    return XCOLS + (fu["cols"] if fu is not None else [])


def load_followup(salt: dict | None, cat: pd.DataFrame, group: bool = False) -> dict | None:
    """The DP2 sample list (build/dp2_followup.py), or None: then the build is exactly as without it.
    The group layer has a list of its own and is not built without it."""
    d = FU.GROUP_DIR if group else FU.DIR
    ok, why = FU.status(d)
    if group and not (ok and salt is not None):
        sys.exit(f"refusing --encrypt-group: {why if not ok else 'it needs the September list (PRIVATE/dp2_salt)'}")
    if not ok:
        if FU.DIR.exists():
            print(f"[followup] layer off: {why}")
        return None
    if salt is None:
        print("[followup] layer off: it needs the September list (PRIVATE/dp2_salt)")
        return None
    F = FU.load(salt, cat["name"], d, group)
    if EX.available():                              # errors of the zero levels, and the supernova-free templates (build/dp2_extras.py)
        EX.add(F)
    if AN.available():                              # animations (build/dp2_anim.py)
        AN.add(F, FU.class_key)
    return F


def salt_parts(salt: dict, cat: pd.DataFrame, have: set[str], fu: dict | None = None) -> dict:
    """DP2 SALT candidates (build/dp2_salt.py), shared by the encrypted layer and the private build:
    xf (DP2-only rows, xcols(fu)), dp2 {name: (stamp webp, bands)}, tns_sh {catalogue shard: {name: {edp2_salt}}},
    xsh {extra shard k: {id: {edp2_night, edp2_salt}}; the last ones hold the Home gallery instead}, dh (DP2 host-run rows not already shown; `have`),
    n_sept (the first n_sept rows of xf are the September DP2 rows). With the follow-up (fu), its new events
    without a TNS row are appended to xf, and list rows carry its fit, nightly points and model."""
    xf = D.extra_frame(salt)
    n_sept = len(xf)
    if fu is not None:
        new = FU.extra_rows(fu, n_sept)
        if len(new):                                   # all-empty columns are filled by concat (keeps pandas from warning)
            xf = pd.concat([xf, new.dropna(axis=1, how="all")], ignore_index=True)
    xf["region"] = survey_region(xf)
    lc = pd.read_parquet(D.SALT_DIR / "lc.parquet", columns=["diaObjectId", "mjd"]).groupby("diaObjectId")["mjd"]
    xf["n_edp2_night"] = xf["name"].map(lc.size()).fillna(0).astype(int)
    xf["t0_edp2_night"], xf["t1_edp2_night"] = xf["name"].map(lc.min()), xf["name"].map(lc.max())
    if fu is not None:
        FU.apply_rows(fu, xf)
    dp2 = ST.dp2_images(xf["name"])
    xf["edp2_stamp"] = xf["name"].map({n: bands for n, (_, bands) in dp2.items()})
    cat_shard = cat.set_index("name")["shard"]
    tns_sh, xsh = D.shard_data(salt, xf.iloc[:n_sept], cat_shard)
    n_obj, n_pts = int((xf["n_edp2_night"] > 0).sum()), int(xf["n_edp2_night"].sum())
    desc = D.SOURCE["edp2_night"]["desc"]
    if fu is not None:
        FU.apply_shards(fu, tns_sh, xsh, cat_shard, xf.set_index("name")["shard"])
        if (n := EX.put_shards(fu, tns_sh, xsh, cat_shard, xf.set_index("name")["shard"], D.XSHARD_BASE)):
            print(f"[followup] supernova-free templates of {n} events")
        rows = fu["L"]["row"]                                          # the Home gallery, in extra shards after the rows'
        st = {**dp2, **ST.dp2_images(rows[fu["L"]["on_tns"]])}
        gal, fu["gallery"] = FU.gallery_shards(fu, len(xsh), {n: st[n][0] for n in rows if n in st})
        print(f"[followup] gallery: {len(rows)} events in {len(gal)} extra shards, "
              f"{sum('im' in o for g in gal.values() for o in g[FU.GALLERY_KEY].values())} with a DP2 stamp")
        xsh.update(gal)
        if fu.get("anim"):                                             # the animations, in shards of their own at the end
            anim = AN.shards(fu, len(xsh), D.XSHARD_BASE)
            print(f"[followup] animations: {len(fu['anim'])} events in {len(anim)} extra shards")
            xsh.update(anim)
        for r in fu["L"][fu["L"]["on_tns"]].to_dict("records"):        # TNS rows now show the fit's nightly input too
            if r["diaObjectId"] in fu["nights"] and r["row"] in cat_shard.index:
                n_obj, n_pts = n_obj + 1, n_pts + fu["nights"][r["diaObjectId"]][0]
        desc = FU.SOURCE_DESC
    return {"xf": xf, "n_sept": n_sept, "dp2": dp2, "tns_sh": tns_sh, "xsh": xsh, "dh": D.hosts(salt, have),
            "source": {"label": D.SOURCE["edp2_night"]["label"], "desc": desc, "survey": D.SOURCE["edp2_night"]["survey"],
                       "n_objects": n_obj, "n_points": n_pts}}


def _merge_hosts(t: dict, into: dict | None) -> dict:
    if into is None:
        return t
    if into["cols"] != t["cols"]:
        raise SystemExit("refusing: DP2 host table columns differ from the TNS host table")
    into["rows"] += t["rows"]
    return into


def salt_layer(salt: dict, cat: pd.DataFrame, payload: dict, shards: dict[int, dict], have: set[str],
               fu: dict | None = None) -> dict[int, dict]:
    """Encrypted layer: model curves on the TNS rows the candidates match, rows of their own ("extra",
    extra shards x000.js ...) for the rest, stamps and host figures as data URIs, their hosts in
    payload["hosts"], and with the follow-up (fu) its columns, fits and payload["followup"]. Returns the extra shards."""
    P = salt_parts(salt, cat, have, fu)
    xf, xsh = P["xf"], P["xsh"]
    for sh, objs in P["tns_sh"].items():
        for n, o in objs.items():
            shards[sh].setdefault(n, {}).update(o)
    xshard = xf.set_index("name")["shard"]
    for n, (b, _) in P["dp2"].items():
        xsh[int(xshard[n]) - D.XSHARD_BASE].setdefault(ST.SHARD_KEY, {})[n] = ST.data_uri(b)
    payload["extra"] = {"cols": xcols(fu), "rows": table_rows(xf, xcols(fu))}
    payload["sources"] = {**payload["sources"], "edp2_night": P["source"]}
    dh, n_h = P["dh"], 0
    if dh is not None and len(dh):
        where = {**cat.set_index("name")["shard"].to_dict(), **xshard.to_dict()}
        img = {}
        for r in dh.itertuples():
            u = H.data_uri(r.src_name, C.PRIVATE_CACHE / "hosts_webp", root=D.HOSTS_DP2)
            if u:
                sh = int(where[r.name])
                box = xsh[sh - D.XSHARD_BASE] if sh >= D.XSHARD_BASE else shards[sh]
                box.setdefault(H.SHARD_IMG_KEY, {})[r.name] = u
                img[r.name] = "shard"
        payload["hosts"] = _merge_hosts(H.table(dh, img), payload.get("hosts"))
        n_h = len(dh)
    payload["salt"] = D.meta(salt, xf.iloc[:P["n_sept"]], n_h)
    print(f"[edp2] DP2 SALT list: {payload['salt']['n']} candidates ({payload['salt']['tiers']}); "
          f"{payload['salt']['in_catalogue']} on TNS rows, {len(xf)} rows of their own in {len(xsh)} extra shards; "
          f"{len(P['dp2'])} DP2 stamps, {n_h} host rows")
    if fu is not None:
        payload["followup"] = FU.group_meta(fu) if fu["group"] else FU.meta(fu)
        followup_summary(FU.meta(fu), P)
    return xsh


def followup_summary(m: dict, P: dict) -> None:
    new = P["xf"].iloc[P["n_sept"]:]
    print(f"[followup] {m['n']} list events {m['by_level']}; {m['n_on_tns']} on TNS rows ({m['n_new_tns']} of them new), "
          f"{m['n_new_rows']} new DP2 rows (shards {sorted(set(new['shard'] - D.XSHARD_BASE)) if len(new) else []}), "
          f"{int(new['edp2_stamp'].notna().sum()) if len(new) else 0} of them with a DP2 stamp; "
          f"{m['n_specz']} with a spectroscopic z")


def salt_private(salt: dict, cat: pd.DataFrame, cols: list[str], catalog: dict, meta: dict, data: Path,
                 have: set[str], fu: dict | None = None) -> dict[int, dict]:
    """Private build: the same list as plain files. Adds the SALT columns and the DP2-only rows to
    `catalog` (and the follow-up, when fu is given), stamps to data/dp2stamps/, host figures to data/hosts/,
    and returns ({catalogue shard: {name: {edp2_salt}}}, {extra shard k: ...}) for the lightcurve writer."""
    P = salt_parts(salt, cat, have, fu)
    xf = P["xf"]
    t = D.tns_columns(salt, cat["name"])
    for c in D.SALT_COLS:
        cat[c] = t[c].to_numpy()
    for c in ("n_edp2_night", "t0_edp2_night", "t1_edp2_night"):
        cat[c] = 0 if c.startswith("n_") else None
    if fu is not None:
        FU.apply_rows(fu, cat)
    new = [c for c in D.SALT_COLS + ["n_edp2_night", "t0_edp2_night", "t1_edp2_night"] + (fu["cols"] if fu is not None else [])
           if c not in cols]
    cols += new
    x = xf.reindex(columns=cols)
    for c in cols:
        if c.startswith("n_") and c not in XCOLS:
            x[c] = 0
    catalog["cols"] = cols
    catalog["rows"] = table_rows(cat, cols) + table_rows(x, cols)
    d2 = data / "dp2stamps"
    d2.mkdir(parents=True, exist_ok=True)
    for n, (b, _) in P["dp2"].items():
        (d2 / f"{n}.webp").write_bytes(b)
    dh, n_h = P["dh"], 0
    if dh is not None and len(dh):
        hd = data / "hosts"
        hd.mkdir(parents=True, exist_ok=True)
        img = {}
        for r in dh.itertuples():
            png = H.png_of(r.src_name, D.HOSTS_DP2)
            if png is not None:
                (hd / f"{r.name}.webp").write_bytes(H._webp(png, *H.PUBLIC_IMG, C.PRIVATE_CACHE / "hosts_webp"))
                img[r.name] = "file"
        catalog["hosts"] = _merge_hosts(H.table(dh, img), catalog.get("hosts"))
        n_h = len(dh)
    meta["sources"]["edp2_night"] = P["source"]
    meta["salt"] = D.meta(salt, xf.iloc[:P["n_sept"]], n_h)
    meta["stamps"]["dp2"] = meta["stamps"].get("dp2", 0) + len(P["dp2"])
    print(f"[private] DP2 SALT list: {len(xf)} DP2-only rows, {len(P['xsh'])} extra shards, {len(P['dp2'])} stamps, {n_h} host rows")
    if fu is not None:
        meta["followup"] = FU.meta(fu)
        followup_summary(meta["followup"], P)
    return P["tns_sh"], P["xsh"]


def spectra_shards(cat: pd.DataFrame) -> dict[int, dict]:
    """{shard: {name: [spectrum, ...]}} of the plottable public TNS spectra; sets cat["n_spec_plot"]."""
    cat["n_spec_plot"] = 0
    if not SPEC_NORM.exists():
        return {}
    s = pd.read_parquet(SPEC_NORM)
    shard_of = cat.set_index("name")["shard"]
    s = s[s["name"].isin(shard_of.index)].sort_values(["name", "mjd"])
    cat["n_spec_plot"] = cat["name"].map(s.groupby("name").size()).fillna(0).astype(int)
    out: dict[int, dict] = {}
    for r in s.itertuples(index=False):
        out.setdefault(int(shard_of[r.name]), {}).setdefault(r.name, []).append({
            "t": _clean(r.mjd, 4), "tel": r.tel, "inst": r.inst, "grp": r.grp, "url": r.url,
            "w0": r.w0, "dw": r.dw, "f": [None if v is None or not np.isfinite(v) else float(v) for v in r.f]})
    return out


CLF_NORM = C.NORM / "classifiers.parquet"              # build/classifiers.py (public broker outputs + metaDEBASS)
CLF_OBJ = C.NORM / "classifier_objects.parquet"
CLF_CARD = C.NORM / "classifier_scorecard.json"


def classifier_shards(cat: pd.DataFrame) -> tuple[dict[int, dict], pd.DataFrame | None, dict | None]:
    """{shard: {name: [track, ...]}}, the long download table and the scorecard; sets the mdb_* columns.

    A track is one survey object ID (a ZTF oid or a Rubin alert diaObjectId) with, per detection number n
    (index n-1): t = MJD; x = {classifier: [call, conf] or null}; cats = CATS class code; mdb = metaDEBASS
    confidences {sn: P(supernova)[, ia: P(SN Ia), ZTF only]} (no call: it is a meta-layer); q = {classifier:
    metaDEBASS trust in that classifier's call} where a trust model exists; lab = {classifier: label} for
    fixed (static / latest) outputs.
    """
    for c in ("mdb_psn", "mdb_pia", "mdb_ndet", "mdb_sv", "mdb_ins", "clf_n"):
        cat[c] = None
    if not (CLF_NORM.exists() and CLF_OBJ.exists() and CLF_CARD.exists()):
        return {}, None, None
    d = pd.read_parquet(CLF_NORM)
    o = pd.read_parquet(CLF_OBJ)
    card = json.loads(CLF_CARD.read_text())
    timing = {e["key"]: e["timing"] for e in card["experts"]}
    shard_of = cat.set_index("name")["shard"]
    d = d[d["name"].isin(shard_of.index)]
    o = o[o["name"].isin(shard_of.index)]
    out: dict[int, dict] = {}
    by_id = {k: g for k, g in d.groupby("object_id", sort=False)}
    empty = d.iloc[0:0]
    for r in o.sort_values(["name", "survey"]).itertuples(index=False):
        g = by_id.get(r.object_id, empty)
        n = int(r.n_det_max)
        t = [None] * n
        for k, m in zip(g["n_det"], g["mjd"]):
            if 1 <= k <= n and t[k - 1] is None and np.isfinite(m):
                t[k - 1] = round(float(m), 4)
        tr = {"id": r.object_id, "sv": r.survey, "b": r.basis, "ins": bool(r.in_sample), "t": t, "x": {}, "lab": {}, "q": {}}
        for clf, gg in g.groupby("clf", sort=False):
            if clf == "mdb":
                m = {"sn": [None] * n}
                if r.survey == "ZTF":
                    m["ia"] = [None] * n
                for k, conf, pia in zip(gg["n_det"], gg["conf"], gg["p_ia"]):
                    m["sn"][k - 1] = round(float(conf), 3)
                    if "ia" in m and np.isfinite(pia):
                        m["ia"][k - 1] = round(float(pia), 3)
                tr["mdb"] = m
                continue
            arr = [None] * n
            for k, call, conf in zip(gg["n_det"], gg["call"], gg["conf"]):
                arr[k - 1] = [call, None if not np.isfinite(conf) else round(float(conf), 3)]
            tr["x"][clf] = arr
            if "trust" in gg and gg["trust"].notna().any():
                qa = [None] * n
                for k, q in zip(gg["n_det"], gg["trust"]):
                    qa[k - 1] = None if not np.isfinite(q) else round(float(q), 3)
                tr["q"][clf] = qa
            if timing.get(clf) in ("static", "latest"):
                tr["lab"][clf] = str(gg["label"].iloc[-1])
            if clf == "fink_lsst/cats":
                codes = [None] * n
                names = {v: k for k, v in {11: "SN-like", 12: "Fast", 13: "Long", 21: "Periodic", 22: "Non-periodic"}.items()}
                for k, lab in zip(gg["n_det"], gg["label"]):
                    codes[k - 1] = names.get(str(lab).rsplit(" ", 1)[0], None)
                tr["cats"] = codes
        out.setdefault(int(shard_of[r.name]), {}).setdefault(r.name, []).append(tr)
    # catalogue summary: the metaDEBASS-scored track with the most detections (ZTF on a tie)
    sc = o[o["basis"] == "det"].sort_values(["name", "n_det_max", "survey"], ascending=[True, False, False]).drop_duplicates("name")
    last = d[d["clf"] == "mdb"].sort_values("n_det").drop_duplicates("object_id", keep="last").set_index("object_id")
    summ = {}
    for r in sc.itertuples(index=False):
        if r.object_id not in last.index:
            continue
        L = last.loc[r.object_id]
        pia = float(L["p_ia"]) if np.isfinite(L["p_ia"]) else None
        summ[r.name] = (round(float(L["conf"]), 3), None if pia is None else round(pia, 3), int(L["n_det"]), r.survey, bool(r.in_sample))
    for j, c in enumerate(("mdb_psn", "mdb_pia", "mdb_ndet", "mdb_sv", "mdb_ins")):
        cat[c] = cat["name"].map({k: v[j] for k, v in summ.items()})
    cat["clf_n"] = cat["name"].map(d[d["clf"] != "mdb"].groupby("name")["clf"].nunique()).fillna(0).astype(int)
    dl = d.rename(columns={"clf": "classifier", "conf": "score"})[
        ["name", "survey", "object_id", "n_det", "mjd", "classifier", "call", "score", "p_ia", "trust", "label"]]
    dl = dl.assign(call=dl["call"].map({"I": "SN Ia", "S": "SN (not Ia)", "N": "SN", "O": "not SN", "n": "not Ia"}).fillna(""))
    return out, dl, card


CLF_DL_DESC = {
    "name": "TNS name without prefix", "survey": "LSST (Rubin alert stream) or ZTF", "object_id": "survey object ID (ZTF oid or Rubin alert diaObjectId; read as string)",
    "n_det": "detection number (positive detections, metaDEBASS count; for Rubin IDs metaDEBASS did not score, the alert number)",
    "mjd": "MJD of that detection", "classifier": "classifier key (mdb = metaDEBASS fusion v13j)",
    "call": "what a broker classifier says at this detection: SN Ia, SN (not Ia), SN (subtype not given), not SN, not Ia; "
            "empty for metaDEBASS, a meta-layer that makes no call",
    "score": "the classifier's own score for its call; for metaDEBASS its calibrated P(supernova)",
    "p_ia": "metaDEBASS calibrated P(SN Ia), ZTF only (its Rubin P(SN Ia) does not yet beat chance on the Rubin benchmark)",
    "trust": "metaDEBASS trust that this broker's call is right at this detection; empty in this release (not yet calibrated for this catalogue)",
    "label": "native output, e.g. CATS class and score, stamp top class, Sherlock context",
}


def lead_columns(cat: pd.DataFrame, ph: pd.DataFrame) -> dict:
    """Did Rubin see it first? Public, from the Rubin alert stream only.

    lead_alert  = TNS discovery MJD - first positive Rubin alert detection (days; > 0: Rubin
                  detected it earlier). Null when TNS discovery predates the alert stream.
    rubin_first = rubin   the TNS discovery was made in Rubin data: reported by the Rubin group, an
                          LSST internal name (e.g. LSST-AP-DO-<diaObjectId>), or a discovery time
                          within SAME_DAYS of the first positive Rubin alert (brokers and teams that
                          report from the alert stream)
                  earlier lead_alert > SAME_DAYS         later  lead_alert < -SAME_DAYS
                  none    discovered while alerts flowed, no positive alert detection
                  pre     discovered before the public alert stream began (no comparison)
    """
    same = 0.01                       # days (~15 min): the discovery is that alert detection
    a = ph[(ph["source"] == "lsst_alert") & (ph["kind"] == C.KIND_DET)]
    start = float(np.floor(a["mjd"].min())) if len(a) else np.inf
    first = a[a["flux"] > 0].groupby("name")["mjd"].min()
    disc = cat["disc_mjd"].astype(float)
    lead = disc - cat["name"].map(first)
    rubin = (cat["group"].fillna("").astype(str).str.strip().str.lower().eq("rubin")
             | cat["internal"].fillna("").astype(str).str.contains(r"\bLSST", regex=True)
             | lead.abs().le(same))
    pre = disc < start
    cat["rubin_first"] = np.select([rubin, pre, lead > same, lead < -same], ["rubin", "pre", "earlier", "later"], "none")
    cat["lead_alert"] = lead.where(~pre | rubin)
    counts = cat["rubin_first"].value_counts().to_dict()
    e = cat.loc[cat["rubin_first"] == "earlier", "lead_alert"]
    return {"alert_start_mjd": start if np.isfinite(start) else None,
            "counts": {k: int(counts.get(k, 0)) for k in ("rubin", "earlier", "later", "none", "pre")},
            "median_earlier_days": round(float(e.median()), 2) if len(e) else None}


# Bulk downloads (data/download/): plain files for scripts. Columns and meaning in MANIFEST.json.
CAT_DL = [  # (download column, catalogue column, description)
    ("tns_name", None, "TNS name with prefix (SN/AT)"),
    ("name", "name", "TNS name without prefix; the join key for photometry.csv.gz"),
    ("ra", "ra", "TNS right ascension, deg (ICRS)"),
    ("dec", "dec", "TNS declination, deg (ICRS)"),
    ("type", "type", "TNS classification (null if untyped)"),
    ("redshift", "z", "TNS redshift"),
    ("disc_mjd", "disc_mjd", "TNS discovery date, MJD"),
    ("disc_date", None, "TNS discovery date, UTC"),
    ("disc_mag", "disc_mag", "TNS discovery magnitude"),
    ("disc_filter", "disc_filter", "TNS discovery filter"),
    ("reporting_group", "group", "TNS reporting group"),
    ("internal_names", "internal", "TNS internal names, comma separated"),
    ("survey_region", "region", "WFD, or the LSST Deep Drilling Field covering the object (positional)"),
    ("debass", "debass", "DEBASS follow-up status: FINISHED or YES (null if not a target)"),
    ("rubin_alert_ids", "alert_ids", "Rubin alert-stream diaObjectIds (Fink LSST, <= 2\"), comma separated. Read as strings"),
    ("rubin_first", "rubin_first", "rubin: TNS discovery made in Rubin data (Rubin group, an LSST internal name, or the first "
                                   "Rubin alert itself); earlier/later: first positive Rubin alert detection before/after TNS "
                                   "discovery; none: no alert detection; pre: discovered before the alert stream"),
    ("lead_alert_days", "lead_alert", "TNS discovery MJD minus first positive Rubin alert detection MJD (> 0: Rubin earlier)"),
    ("n_tns_spectra", "n_spec", "number of spectra reported to TNS"),
    ("n_lsstcam_pointings", "n_visits", "Rubin DP2 visit centres within 2.1 deg (public pointing metadata)"),
]
PHOT_DL = ["name", "source", "mjd", "band", "flux_njy", "flux_err_njy", "kind", "lim_mag", "note"]
KIND_NAMES = {C.KIND_DET: "detection", C.KIND_FORCED: "forced", C.KIND_UL: "upper_limit"}


def _gz(text: str) -> bytes:
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0, filename="") as g:    # byte-identical rebuilds
        g.write(text.encode("utf-8"))
    return buf.getvalue()


def write_downloads(data: Path, cat: pd.DataFrame, ph: pd.DataFrame, meta: dict, sources: list[str],
                    extra: dict[str, tuple[pd.DataFrame, dict]] | None = None) -> int:
    """catalog.csv, photometry.csv.gz (+ extra {file: (frame, column descriptions)}) and MANIFEST.json."""
    d = data / DOWNLOAD_DIR
    if d.exists():
        shutil.rmtree(d)
    d.mkdir(parents=True)
    c = pd.DataFrame(index=cat.index)
    desc = {}
    for out, src, why in CAT_DL:
        if out == "tns_name":
            c[out] = (cat["prefix"].fillna("") + " " + cat["name"]).str.strip()
        elif out == "disc_date":
            c[out] = pd.to_datetime(cat["disc_mjd"] - 40587, unit="D").dt.strftime("%Y-%m-%dT%H:%M:%S")
        elif src in cat:
            c[out] = cat[src]
        else:
            continue
        desc[out] = why
    for s in sources:
        c[f"n_{s}"] = cat[f"n_{s}"]
        desc[f"n_{s}"] = f"measurements from {C.SOURCES[s]['label']} (upper limits excluded)"
    for col, nd in (("ra", 6), ("dec", 6), ("disc_mjd", 5), ("disc_mag", 2), ("lead_alert_days", 2)):
        if col in c:
            c[col] = c[col].astype(float).round(nd)
    p = pd.DataFrame({
        "name": ph["name"], "source": ph["source"], "mjd": ph["mjd"].round(5), "band": ph["band"],
        "flux_njy": ph["flux"].round(2), "flux_err_njy": ph["flux_err"].round(2),
        "kind": ph["kind"].map(KIND_NAMES), "lim_mag": ph["lim_mag"].round(3), "note": ph["note"].fillna(""),
    })[PHOT_DL]
    pdesc = {"name": "TNS name without prefix (catalog.csv `name`)", "source": "photometry source key (MANIFEST sources)",
             "mjd": "MJD (TAI for Rubin, as given by the source otherwise)", "band": "filter label, e.g. lsst-r, ztf-g",
             "flux_njy": "flux in nJy (AB zero point 31.4: mag = 31.4 - 2.5 log10 flux)", "flux_err_njy": "1-sigma flux error, nJy",
             "kind": "detection, forced (forced photometry) or upper_limit", "lim_mag": "limiting AB mag for upper limits",
             "note": "source-specific: instrument, alert ID, flags"}
    files = {"catalog.csv": (c.to_csv(index=False).encode("utf-8"), len(c), desc),
             "photometry.csv.gz": (_gz(p.to_csv(index=False)), len(p), pdesc)}
    for fname, (frame, fdesc) in (extra or {}).items():
        body = frame.to_csv(index=False)
        files[fname] = (_gz(body) if fname.endswith(".gz") else body.encode("utf-8"), len(frame), fdesc)
    size, man = 0, {"title": "TNS x EDP2 Explorer: bulk download", "site": SITE_URL,
                    "version": meta["built"][:10], "built": meta["built"], "mode": meta["mode"],
                    "sources": {k: v["label"] for k, v in meta["sources"].items()},
                    "citation": SITE_URL + "#/data", "files": {}}
    for fname, (b, n, fdesc) in files.items():
        (d / fname).write_bytes(b)
        size += len(b)
        man["files"][fname] = {"rows": int(n), "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(), "columns": fdesc}
    (d / "MANIFEST.json").write_text(json.dumps(man, indent=1) + "\n")
    meta["download"] = {f: {"rows": v["rows"], "bytes": v["bytes"], "columns": v["columns"]} for f, v in man["files"].items()}
    return size


def write_js(path: Path, call: str, payload) -> int:
    txt = f"{call}{json.dumps(payload, separators=(',', ':'), allow_nan=False)});\n"
    path.write_text(txt)
    return len(txt)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mode", choices=["public", "private"], required=True)
    ap.add_argument("--out", type=Path, help="site root (default: docs/ or PRIVATE/site)")
    ap.add_argument("--encrypt-edp2", action="store_true",
                    help="public mode: also write the EDP2 layer as AES-GCM ciphertext under data/edp2/, "
                         "keyed by TNSX_SITE_PASSWORD from the rubin_hackathon .env")
    ap.add_argument("--rotate", action="store_true",
                    help="with --encrypt-edp2: draw a new salt and re-encrypt every file. A changed "
                         "TNSX_SITE_PASSWORD does this automatically; --rotate forces it")
    ap.add_argument("--encrypt-group", action="store_true",
                    help="with --encrypt-edp2: also write the reduced group layer (build/group_layer.py) under data/edp2g/, "
                         "keyed by TNSX_GROUP_PASSWORD from the rubin_hackathon .env")
    ap.add_argument("--rotate-group", action="store_true", help="with --encrypt-group: the same as --rotate for the group layer")
    a = ap.parse_args()
    if a.encrypt_edp2 and a.mode != "public":
        sys.exit("--encrypt-edp2 applies to --mode public only")
    if a.rotate and not a.encrypt_edp2:
        sys.exit("--rotate needs --encrypt-edp2")
    if a.encrypt_group and not a.encrypt_edp2:
        sys.exit("--encrypt-group needs --encrypt-edp2 (a build without it deletes the team layer)")
    if a.rotate_group and not a.encrypt_group:
        sys.exit("--rotate-group needs --encrypt-group")
    password = group_pw = None
    if a.encrypt_edp2:
        import crypto_layer as CL
        try:
            password = CL.get_password()      # a secret: never print it
            if a.encrypt_group:
                group_pw = CL.get_password(CL.GROUP)
                CL.check_distinct(password, group_pw)
        except CL.LayerError as e:
            sys.exit(f"refusing to encrypt: {e}")

    out = (a.out or (C.SITE if a.mode == "public" else C.PRIVATE_SITE)).resolve()
    if a.mode == "private" and out.is_relative_to(C.REPO.resolve()):
        sys.exit(f"refusing: private build must live outside the public repo ({out})")
    if a.mode == "private":
        out.mkdir(parents=True, exist_ok=True)
        for f in C.SITE.iterdir():
            if f.is_file() and f.suffix in CODE_SUFFIXES:
                shutil.copy2(f, out / f.name)

    print(f"[{a.mode}] catalog")
    cat = build_catalog(a.mode)
    print(f"[{a.mode}] photometry")
    ph = load_phot(a.mode, cat)

    sources = [s for s in C.SOURCES if s in set(ph["source"])]
    add_source_columns(cat, ph, sources)
    lead = lead_columns(cat, ph)
    stamp_names = ST.alert_column(cat)
    cat["shard"] = np.arange(len(cat)) // C.SHARD_SIZE
    spec = spectra_shards(cat)
    clf, clf_dl, clf_card = classifier_shards(cat)

    meta = {
        "mode": a.mode,
        "built": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "n_objects": len(cat),
        "window": {"mjd_start": 60790.117, "mjd_end": 61047.155},
        "sources": source_meta(ph, sources),
        "stats": stats_block(),
        "notes": notes(a.mode),
        "regions": ["WFD", *C.DDF_FIELDS],
        "lead": lead,
        "cite": {"site": SITE_URL, "repo": REPO_URL, "doi": ZENODO_DOI},
        "classifiers": clf_card,
        "stamps": {"alert": len(stamp_names)},
        "spectra": {"n_objects": int((cat["n_spec_plot"] > 0).sum()), "n_spectra": int(cat["n_spec_plot"].sum())},
        "debass": {"n": int(cat["debass"].notna().sum()), "statuses": list(C.DEBASS_STATUSES),
                   "updated": (datetime.fromtimestamp(C.DEBASS_NORM.stat().st_mtime, timezone.utc).date().isoformat()
                               if C.DEBASS_NORM.exists() else None)},
    }
    if a.encrypt_edp2:
        meta["team_access"] = True   # the site offers the password-unlocked layer in data/edp2/
    if a.encrypt_group:
        meta["group_access"] = True  # the unlock dialog tries data/edp2g/ too
    cols = list(cat.columns)
    if a.mode == "public":
        leak = [c for c in cols if "edp2" in c] + [s for s in sources if not C.SOURCES[s]["public"]]
        if leak:
            sys.exit(f"refusing: private fields in public build: {leak}")
    rows = table_rows(cat, cols)

    data = out / "data"
    catalog = {"meta": meta, "cols": cols, "rows": rows}
    # Host galaxies (diagnostic): public mode gets only SN Ia-list rows (hosts.py); the
    # encrypted-only rows are added to the EDP2 layer below. Private mode gets every row.
    host_split, host_dir, hosts = None, data / "hosts", H.load(cat)
    if hosts is None:
        if host_dir.exists():
            shutil.rmtree(host_dir)
        print(f"[{a.mode}] hosts: no {C.HOSTS_DIR / 'hosts.parquet'}; host card off")
    else:
        pub, priv, withheld = H.split(hosts, cat)
        if a.mode == "public":
            shown, cache = pub, C.CACHE / "hosts_webp"
        else:
            shown, cache, withheld = hosts, C.PRIVATE_CACHE / "hosts_webp", False
        imgs = H.write_images(shown["name"], host_dir, cache)
        t = H.table(shown, {n: "file" for n in imgs}, withheld=withheld)
        if a.mode == "public":
            H.public_guard(t)
            host_split = (pub, priv, imgs, withheld)
        catalog["hosts"] = t
        meta["hosts"] = {"n_rows": len(shown), "n_images": len(imgs), "fits_withheld": withheld}
        if (val := H.validation(shown["name"])) is not None:
            meta["hosts"]["validation"] = val
        print(f"[{a.mode}] hosts: {len(shown)} rows, {len(imgs)} figures in {host_dir}"
              + ("; fit results withheld until the host run completes" if withheld else ""))
    if (data / "lc").exists():
        shutil.rmtree(data / "lc")
    (data / "lc").mkdir(parents=True)
    ST.write_alert(stamp_names, data / "stamps")
    if a.mode == "private":                      # DP2 deep-coadd stamps: plain files, private site only
        dp2 = ST.dp2_images(cat.loc[cat["edp2_stamp"].notna(), "name"]) if "edp2_stamp" in cat else {}
        d2 = data / "dp2stamps"
        if d2.exists():
            shutil.rmtree(d2)
        if dp2:
            d2.mkdir(parents=True)
            for n, (b, _) in dp2.items():
                (d2 / f"{n}.webp").write_bytes(b)
        cat["edp2_stamp"] = cat["name"].map({n: bands for n, (_, bands) in dp2.items()})
        meta["stamps"]["dp2"] = len(dp2)
        catalog["rows"] = table_rows(cat, cols)
    dl = write_downloads(data, cat, ph, meta, sources,
                         {"classifiers.csv.gz": (clf_dl, CLF_DL_DESC)} if clf_dl is not None else None)
    salt_sh, salt_x = {}, {}
    if a.mode == "private" and D.available():     # team-only DP2 SALT list, plain files in the private build
        salt = D.load()
        salt_sh, salt_x = salt_private(salt, cat, cols, catalog, meta, data,
                                       set(hosts["name"]) if hosts is not None else set(), load_followup(salt, cat))
    size = write_js(data / "catalog.js", "TNSX.onCatalog(", catalog)

    v = pd.read_csv(C.VISITS_CSV, usecols=["expMidptMJD", "band", "ra", "dec"])
    vrows = [[round(t, 5), b, round(r, 4), round(d, 4)]
             for t, b, r, d in v[["expMidptMJD", "band", "ra", "dec"]].itertuples(index=False, name=None)]
    size += write_js(data / "visits.js", "TNSX.onVisits(", {"cols": ["mjd", "band", "ra", "dec"], "rows": vrows})

    shards = shard_payloads(ph, cat)
    for sh, objs in salt_sh.items():
        for n, o in objs.items():
            shards[sh].setdefault(n, {}).update(o)
    for sh, objs in shards.items():
        size += write_js(data / "lc" / f"{sh:03d}.js", f"TNSX.onShard({sh},", objs)
    for k, objs in salt_x.items():                 # DP2-only rows (private build only; see docs/app.js loadShard)
        size += write_js(data / "lc" / f"x{k:03d}.js", f"TNSX.onShard({D.XSHARD_BASE + k},", objs)
    n_lc = len(shards)
    if (data / "clf").exists():
        shutil.rmtree(data / "clf")
    if clf:
        (data / "clf").mkdir(parents=True)
        for sh, objs in clf.items():
            size += write_js(data / "clf" / f"{sh:03d}.js", f"TNSX.onClf({sh},", objs)
        print(f"[{a.mode}] classifiers: {sum(len(v) for v in clf.values())} objects in {len(clf)} files; "
              f"metaDEBASS summary for {int(cat['mdb_psn'].notna().sum())}")
    if (data / "spec").exists():
        shutil.rmtree(data / "spec")
    if spec:
        (data / "spec").mkdir(parents=True)
        for sh, objs in spec.items():
            size += write_js(data / "spec" / f"{sh:03d}.js", f"TNSX.onSpec({sh},", objs)
        print(f"[{a.mode}] spectra: {meta['spectra']['n_spectra']} TNS spectra of {meta['spectra']['n_objects']} objects "
              f"in {len(spec)} files")
    print(f"[{a.mode}] wrote {out}/data: {len(cat):,} objects, {n_lc} shards, "
          f"{len(ph):,} points, {size / 1e6:.1f} MB; {len(stamp_names)} alert stamps; downloads {dl / 1e6:.1f} MB")
    print(f"[{a.mode}] Rubin first? {lead['counts']} (median lead when earlier: {lead['median_earlier_days']} d)")
    for s in sources:
        print(f"    {s:14s} objects {meta['sources'][s]['n_objects']:5d}  points {meta['sources'][s]['n_points']:8,d}")

    if a.mode != "public":
        return
    for flag, layer in ((a.encrypt_edp2, "edp2"), (a.encrypt_group, "edp2g")):
        if not flag and (data / layer).exists():
            shutil.rmtree(data / layer)
            print(f"[public] removed {data / layer} (no --encrypt-{layer.replace('edp2g', 'group')})")
    if not a.encrypt_edp2:
        return
    team = edp2_layer(cat, host_split)
    group = edp2_layer(cat, host_split, group=True) if a.encrypt_group else None
    least = CL.common_sizes(team[1], group[1], n_lc) if group else None        # equal file sizes in both layers
    write_encrypted(data, team, n_lc, CL.TEAM, password, a.rotate, least, more=bool(group))
    if group:
        write_encrypted(data, group, n_lc, CL.GROUP, group_pw, a.rotate_group, least)


def write_encrypted(data: Path, parts: tuple, n_lc: int, layer, password: str, rotate: bool, least: dict[int, int] | None = None, more: bool = False) -> None:
    import crypto_layer as CL
    enc_dir = data / layer.dir
    plain, enc_shards, ids, xshards = parts
    try:
        n, info = CL.write_layer(data, password, plain, enc_shards, n_lc, ids, rotate=rotate, xshards=xshards, layer=layer, least=least, more=more)
    except CL.LayerError as e:
        sys.exit(f"refusing: encrypted EDP2 layer {layer.dir} not written: {e}")
    key = "key kept (same salt)" if info["key"].startswith("kept") else f"NEW key and salt ({info['reason']})"
    print(f"[public] wrote {enc_dir}: {n_lc + len(xshards) + 2} files, {n / 1e6:.1f} MB ciphertext; {key}; "
          f"{info['reused']} unchanged, {info['sealed']} re-encrypted with fresh IVs")
    print("[public] self-check passed: decrypts to the source, wrong password fails, no plaintext "
          f"leaks, and a no-change rebuild leaves data/{layer.dir}/ byte-identical")


if __name__ == "__main__":
    main()
