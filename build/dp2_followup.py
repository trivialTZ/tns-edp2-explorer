"""Team-only list: the Type Ia supernova samples of Rubin DP2 (PROPRIETARY; encrypted layer only).

Every candidate of the two DP2 searches was refitted the same way (same exposure cuts, same SALT3 code, same typing) and
sorted by rules written down beforehand. `cls` = level, and for the three samples a status:
  gold      gold light curve, typing passed                      gold_R    gold except that the signal before peak is short
  wide      silver or extended light curve, typing passed        supplement  added at a known redshift, by a spectrum or a targeted search
  unselected  on the earlier list (December 18), in none of the samples
  -ok no check raised a flag   -look something to check first   -hold evidence against a normal SN Ia, or a known star or quasar
Samples rest on light curves, a typing score, an image check and catalogue checks. They are not classifications.
The list of December 18 (priority classes P1a ... Nhold) stays in the column edp2_fu_old.

Spectroscopic redshifts are public (published catalogues, TNS) or not public (specz_public False; the export labels
them with a source name ending in "(not public)"). Since 2026-12-18 the owner allows both in the team layer; the
front end shows non-public values on object pages and, unless docs/app.js K.FU_PRIVATE_Z_IN_TABLES is true, a
marker in tables, filters, sorting and CSV exports instead (also for the SALT z of a fit fixed at such a redshift);
the owner chose true on 2026-12-18. Types read from non-public spectra of the SN itself (spec_type, owner's decision
of 2026-12-18) are shown as "type from a spectrum" with the label meta.json gives as sptype_src (else
DEFAULT_SPTYPE_SRC).

Input: PRIVATE/dp2_samples_v5/ (or $TNSX_FOLLOWUP_DIR), written by the export in rubin_hackathon; CONTRACT.md there
defines list.parquet, lc.parquet, model.parquet, overlap.parquet and meta.json. The layer is used only when all
of them and a README.md that records a passed audit are present; otherwise the build is exactly as before.
Everything here is Rubin DP2 data or derived from it, so it reaches the site only through crypto_layer
(assemble.py --encrypt-edp2) or the private build.

Placement (one candidate per row, as for the September list):
  - an event of the September list keeps the row the September build gives it (a TNS row or a DP2 row);
  - a new event within 2" of a TNS object of this catalogue (overlap.parquet `site_name`) goes on that row,
    unless the row already carries a candidate;
  - every other new event gets a DP2 row of its own (name = diaObjectId, prefix "DP2"), appended after the
    September DP2 rows, so those keep their extra shards.
Home gallery: gallery_shards() packs a small copy of every list event (stamp, nightly points near the event and the
model, both with the fit's baseline removed) into extra shards of their own, numbered after the rows' shards, under
GALLERY_KEY. They hold no catalogue rows; payload["followup"]["gallery"] says which shards each level needs.
For list rows the SALT columns edp2_salt_{z,...,mwebv} come from the uniform fit (`fit`: free redshift, or fixed at the
spectroscopic redshift where there is one; the free redshift is then edp2_fu_zfree), the shards carry its
nightly input points (edp2_night; points its outlier clip dropped carry NOT_USED in their note) and its model
(edp2_salt), and the edp2_fu* columns describe the sample. The September tier (edp2_salt) stays. Rows that are
not on the list are unchanged. A list row without a fit has no SALT numbers and no model.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path

import numpy as np
import pandas as pd

import common as C
import dp2_salt as D
import stamps as ST

DIR = Path(os.environ.get("TNSX_FOLLOWUP_DIR", C.PRIVATE / "dp2_samples_v5"))
FILES = ("list.parquet", "lc.parquet", "model.parquet", "overlap.parquet", "meta.json", "README.md")
LEVELS = ["gold", "gold_R", "wide", "supplement", "unselected"]
SAMPLES = LEVELS[:3]                  # the levels with a status
STATUS = ["ok", "look", "hold"]
OLD = ["P1a", "P1b", "P1u", "NP1b", "P2", "NP2", "P3", "NP3", "P4", "NP4", "hold", "Nhold"]      # classes of the December 18 list
ORIGINS = ["list", "extended", "upgraded", "research", "deep", "photoz", "known_z", "private_z", "uniform"]
FITS = ["free", "specz"]
IMG = ["clean", "nuclear", "inconclusive"]
S_PASS, S_SP_PASS = 2.79, 6.38      # typing-score thresholds: free z (fixed on simulations); at the spectroscopic z
GALLERY_KEY = "_gallery"            # reserved key of a gallery shard (docs/team.js, docs/samples.js)
GALLERY_SIZE, GALLERY_DT, GALLERY_PAD = 150, 2, 15      # events per shard; model step and margin around the model [d]
NOT_USED = "not used by the fit (outlier clip)"      # note of a nightly point the fit clipped (docs/object.js)
SOURCE_DESC = ("Rubin DP2 ForcedSourceOnDiaObject difference flux, usable points (seven quality flags clear) combined "
               "per band and night by inverse variance: the points the SALT3 fit took as input. For rows of the "
               "DP2 sample list bad exposures and streaks are removed first, and points the fit clipped are "
               "marked")

# site column -> (list column, decimals): the SALT numbers of a list row come from its follow-up fit
SALT_FROM = {"edp2_salt_z": ("z", 4), "edp2_salt_zerr": ("z_err", 4), "edp2_salt_t0": ("t0", 3),
             "edp2_salt_t0err": ("t0_err", 3), "edp2_salt_x1": ("x1", 3), "edp2_salt_x1err": ("x1_err", 3),
             "edp2_salt_c": ("c", 4), "edp2_salt_cerr": ("c_err", 4), "edp2_salt_rchi2": ("rchi2", 3),
             "edp2_salt_dmu": ("dmu", 3), "edp2_salt_mwebv": ("ebv", 4)}
SALT_INT = {"edp2_salt_dof": "dof", "edp2_salt_nights": "n_nights", "edp2_salt_nsig5": "n_sig5"}
# site column -> (list column, kind): text, an int for decimals, or bool
FU_FROM = {"edp2_fu": ("cls", str), "edp2_fu_lvl": ("level", str), "edp2_fu_st": ("status", str), "edp2_fu_hub": ("hubble", bool),
           "edp2_fu_orig": ("origin", str), "edp2_fu_nid": ("nid", str), "edp2_fu_old": ("old_cls", str), "edp2_fu_id": ("diaObjectId", str),
           "edp2_fu_fit": ("fit", str), "edp2_fu_s": ("S", 2), "edp2_fu_ssp": ("S_sp", 2), "edp2_fu_cc": ("cc_type", str), "edp2_fu_img": ("img", str),
           "edp2_fu_specz": ("specz", 5), "edp2_fu_szpub": ("specz_public", bool), "edp2_fu_szsrc": ("specz_src", str), "edp2_fu_sztier": ("specz_tier", str),
           "edp2_fu_zfree": ("z_free", 4), "edp2_fu_zalt": ("z_alt", 4), "edp2_fu_pz": ("photoz", 3), "edp2_fu_pzlo": ("photoz_lo", 3),
           "edp2_fu_pzhi": ("photoz_hi", 3), "edp2_fu_pzsrc": ("photoz_src", str), "edp2_fu_pre": ("pre", str), "edp2_fu_fail": ("fail", str),
           "edp2_fu_why": ("why", str), "edp2_fu_note": ("note", str), "edp2_fu_nochk": ("unchecked", str), "edp2_fu_recheck": ("recheck", str),
           "edp2_fu_flags": ("flags", str), "edp2_fu_snr": ("snr_max", 1), "edp2_fu_sptype": ("spec_type", str)}
FU_COLS = list(FU_FROM)
SPTYPES = ["Ia (secure)", "Ia (probable)", "Ib/c (probable)"]      # spec_type values of CONTRACT.md
NIGHT_COLS = ["n_edp2_night", "t0_edp2_night", "t1_edp2_night"]
REQUIRED = ["diaObjectId", "ra", "dec", "in_sept", "cls", "level", "status", "fit"]
SALT_IN = ["ebv", "z", "z_err", "t0", "t0_err", "x1", "x1_err", "c", "c_err", "x0", "rchi2", "dof", "n_nights", "n_sig5", "dmu", "tns_name", "tns_type"]
OPTIONAL = SALT_IN + [c for c, _ in FU_FROM.values() if c not in REQUIRED]
TEXT = [c for c, k in FU_FROM.values() if k is str and c != "diaObjectId"] + ["tns_name", "tns_type"]

# Defence in depth for CONTRACT.md rule 2: SHA-256 of lower-case words and word pairs that must not reach the site.
# Only hashes live here, so the words themselves never enter this repository. Reduction words are refused everywhere;
# source words only outside a source label, i.e. a string that ends "(not public)" or a note that ends ", not public)".
_REDUCTION_WORDS = {"0d564e4f2fa59d0a9bd18eb838c49cb8047dfc0a2e564738f14512c2c57812d8",
                    "6f31304cdfd0a3a6362bffbc6dc4f33ecb20221b84f79cf0137b7dc0f5d3a616"}
_SOURCE_WORDS = {"a741cd947357ff974c201c22a98389d7fa1aa09215fe6cec4203f0297dc12d9b"}
_BANNED_PAIRS = {"79920ca12d61761847e26233af84cecac4ff28bfcfca9712b12767330cfc4ee2"}
NOT_PUBLIC = "(not public)"           # every label of a non-public redshift or spectrum ends with this
_LABELLED = re.compile(r"(\(not public\)|,\s*not public\))\s*$", re.I)
DEFAULT_SPTYPE_SRC = "spectrum (not public)"   # label of spec_type when meta.json has no sptype_src
_CJK = re.compile(r"[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]")     # site strings are English (rule 5)


def split(cls) -> tuple[str | None, str | None]:
    """(level, status) of a class: "gold-look" -> ("gold", "look"), "supplement" -> ("supplement", None); (None, None) if it is not one."""
    lv, _, st = str(cls).partition("-") if isinstance(cls, str) else ("", "", "")
    ok = st in STATUS if lv in SAMPLES else lv in LEVELS and "-" not in cls
    return (lv, st or None) if ok else (None, None)


def level(cls) -> str | None:
    return split(cls)[0]


def class_key(cls: str) -> tuple:
    """Display order: by level, then ok, look, hold."""
    lv, st = split(cls)
    return (LEVELS.index(lv), STATUS.index(st) if st else 0)


def status() -> tuple[bool, str]:
    if not DIR.is_dir():
        return False, f"no {DIR}"
    miss = [f for f in FILES if not (DIR / f).is_file()]
    if miss:
        return False, f"{DIR} lacks " + ", ".join(miss)
    txt = (DIR / "README.md").read_text(errors="ignore")
    passed = re.search(r"\bAUDIT PASS\b", txt) or re.search(r"\baudit\s+(passed|passes)\b", txt, re.I)
    if re.search(r"\baudit\s+fail", txt, re.I) or not passed:
        return False, f"{DIR / 'README.md'} does not record a passed audit"
    return True, "ok"


def available() -> bool:
    return status()[0]


# ------------------------------------------------------------------ values
def _na(v) -> bool:
    if v is None or v is pd.NA:
        return True
    try:
        return bool(pd.isna(v))
    except (TypeError, ValueError):
        return False


def _num(v, nd=None):
    if _na(v) or isinstance(v, (bool, np.bool_)):
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if not np.isfinite(f):
        return None
    return round(f, nd) if nd is not None else f


def _int(v):
    f = _num(v)
    return None if f is None else int(round(f))


def _str(v):
    if _na(v):
        return None
    s = str(v).strip()
    return s or None


def _bool(v):
    return None if _na(v) else bool(v)


def guard_text(df: pd.DataFrame, where: str) -> None:
    """Refuse untranslated text and any string that names a non-public source (CONTRACT.md rules 2 and 5).
    The message names the column only: the value may be private."""
    h = lambda s: hashlib.sha256(s.encode("utf-8")).hexdigest()        # noqa: E731
    for col in df.columns:
        if df[col].dtype.kind in "biufcM":
            continue
        for v in df[col].dropna().unique():
            if not isinstance(v, str):
                continue
            if _CJK.search(v):
                raise SystemExit(f"refusing: untranslated text in {where} column {col!r} (CONTRACT.md rule 5)")
            banned = _REDUCTION_WORDS if _LABELLED.search(v) else _REDUCTION_WORDS | _SOURCE_WORDS
            w = re.findall(r"[a-z0-9]+", v.lower())
            if any(h(x) in banned for x in w) or any(h(a + " " + b) in _BANNED_PAIRS for a, b in zip(w, w[1:])):
                raise SystemExit(f"refusing: {where} column {col!r} names a non-public source (CONTRACT.md rule 2)")


def _ids(s: pd.Series, where: str) -> pd.Series:
    if s.dtype.kind == "f":
        raise SystemExit(f"refusing: {where} diaObjectId is float (IDs ~1e17 lose digits); write it as a string")
    s = s.astype(str)
    if not s.str.fullmatch(r"\d{15,20}").all():
        raise SystemExit(f"refusing: {where} diaObjectIds are not 15-20 digit strings")
    return s


def read_list() -> pd.DataFrame:
    L = pd.read_parquet(DIR / "list.parquet")
    miss = [c for c in REQUIRED if c not in L]
    if miss:
        raise SystemExit(f"refusing: {DIR / 'list.parquet'} lacks {miss} (CONTRACT.md)")
    opt = [c for c in OPTIONAL if c not in L]
    if opt:
        print(f"[followup] list.parquet has no {opt}; shown as empty")
        for c in opt:
            L[c] = None
    L["diaObjectId"] = _ids(L["diaObjectId"], "list.parquet")
    if not L["diaObjectId"].is_unique:
        raise SystemExit("refusing: list.parquet diaObjectIds are not unique")
    for c in TEXT:
        L[c] = [_str(v) for v in L[c]]
    bad = sorted({str(c) for c, lv, st in zip(L["cls"], L["level"], L["status"]) if level(c) is None or split(c) != (lv, st)})
    if bad:
        raise SystemExit(f"refusing: unknown classes, or classes that disagree with level and status {bad}")
    for col, ok in (("fit", FITS), ("img", IMG), ("origin", ORIGINS), ("old_cls", OLD)):
        bad = sorted({v for v in L[col] if v is not None and v not in ok})
        if bad:
            raise SystemExit(f"refusing: unknown {col} values {bad} in list.parquet (CONTRACT.md)")
    L["in_sept"] = L["in_sept"].fillna(False).astype(bool)
    odd = sorted({v for v in L["spec_type"] if v is not None and v not in SPTYPES})
    if odd:
        print(f"[followup] warning: {len(odd)} spec_type values outside CONTRACT.md {SPTYPES}; shown as written")
    guard_text(L[TEXT], "list.parquet")
    # a spectroscopic redshift is public only when the export says so; the label must agree
    has = L["specz"].notna()
    pub = [None if not h else (None if _na(v) else bool(v)) for h, v in zip(has, L["specz_public"])]
    if any(h and v is None for h, v in zip(has, pub)):
        print("[followup] warning: spectroscopic redshifts without specz_public are treated as not public")
    lab = [str(x or "") for x in L["specz_src"]]
    bad = [i for i, (v, x) in enumerate(zip(pub, lab)) if v is not None and v != (not x.endswith(NOT_PUBLIC))]
    L["specz_public"] = [None if not h else (v is True) for h, v in zip(has, pub)]
    if bad:
        raise SystemExit(f"refusing: {len(bad)} rows where specz_public and the '{NOT_PUBLIC}' label of specz_src disagree")
    return L.reset_index(drop=True)


# ------------------------------------------------------------------ load and place
def load(salt: dict, names) -> dict:
    """The follow-up list placed on site rows. `salt` is dp2_salt.load(); `names` the catalogue's TNS names.

    Returns {"L": list with row / on_tns / new_row, "by_row": {row: record}, "tns": {id: (name, sep, type)} for
    new DP2 rows, "lcs", "models", "nights": {id: (n, t0, t1)}, "meta": meta.json, "ids": every diaObjectId}."""
    L = read_list()
    o = pd.read_parquet(DIR / "overlap.parquet")
    o["diaObjectId"] = _ids(o["diaObjectId"], "overlap.parquet")
    guard_text(o, "overlap.parquet")
    o = o.drop_duplicates("diaObjectId").set_index("diaObjectId")
    meta = json.loads((DIR / "meta.json").read_text())
    if not isinstance(meta.get("sptype_src"), str) or not meta["sptype_src"].strip():
        meta["sptype_src"] = DEFAULT_SPTYPE_SRC
    guard_text(pd.DataFrame({"sptype_src": [meta["sptype_src"]]}), "meta.json")
    names = set(map(str, names))
    c = salt["c"]
    sept_row = dict(zip(c["diaObjectId"], c["row_name"]))
    sept_tns = dict(zip(c["diaObjectId"], c["site_name"].notna()))
    taken = set(c.loc[c["site_name"].notna(), "site_name"])
    lost = L["in_sept"] & ~L["diaObjectId"].isin(sept_row)
    if lost.any():
        print(f"[followup] warning: {int(lost.sum())} list rows say in_sept but are not in dp2_salt/cands.parquet; "
              "placed like new events")
    L["row"], L["on_tns"], L["new_row"] = None, False, False
    sept = L["in_sept"] & ~lost
    L.loc[sept, "row"] = L.loc[sept, "diaObjectId"].map(sept_row)
    L.loc[sept, "on_tns"] = L.loc[sept, "diaObjectId"].map(sept_tns).astype(bool)
    # new events: the best class claims a free TNS row first, then the smaller separation
    new = L[~sept].copy()
    new["_k"] = [class_key(x) for x in new["cls"]]
    new["_sep"] = new["diaObjectId"].map(o["tns_sep"]) if "tns_sep" in o else np.nan
    for i in new.sort_values(["_k", "_sep", "diaObjectId"], na_position="last").index:
        site = o["site_name"].get(L.at[i, "diaObjectId"]) if "site_name" in o else None
        if isinstance(site, str) and site in names and site not in taken:
            taken.add(site)
            L.at[i, "row"], L.at[i, "on_tns"] = site, True
        else:
            L.at[i, "row"], L.at[i, "new_row"] = L.at[i, "diaObjectId"], True
    L["on_tns"] = L["on_tns"].astype(bool)
    L["new_row"] = L["new_row"].astype(bool)
    if not L["row"].is_unique:
        raise SystemExit("refusing: two follow-up events landed on one site row")
    tns = {}
    for r in L[L["new_row"]].to_dict("records"):
        i = r["diaObjectId"]
        if i in o.index and isinstance(o.at[i, "tns_name"], str):
            pre = o.at[i, "tns_prefix"] if "tns_prefix" in o and isinstance(o.at[i, "tns_prefix"], str) else ""
            tns[i] = ((pre + " " + o.at[i, "tns_name"]).strip(), _num(o.at[i, "tns_sep"], 3) if "tns_sep" in o else None,
                      _str(o.at[i, "tns_type"]) if "tns_type" in o else None)
        elif r["tns_name"]:
            tns[i] = (r["tns_name"], None, r["tns_type"])
    lc = pd.read_parquet(DIR / "lc.parquet")
    lc["diaObjectId"] = _ids(lc["diaObjectId"], "lc.parquet")
    model = pd.read_parquet(DIR / "model.parquet")
    model["diaObjectId"] = _ids(model["diaObjectId"], "model.parquet")
    have = set(L["diaObjectId"])
    for nm, df in (("lc", lc), ("model", model)):
        out = ~df["diaObjectId"].isin(have)
        if out.any():
            print(f"[followup] warning: {nm}.parquet has {df.loc[out, 'diaObjectId'].nunique()} objects that are not on the list; ignored")
    lc = lc[lc["diaObjectId"].isin(have)].sort_values(["diaObjectId", "mjd", "band"], kind="mergesort")
    model = model[model["diaObjectId"].isin(have)]
    lcs = {k: _night_lc(g) for k, g in lc.groupby("diaObjectId", sort=False)}
    models = {k: D._model(g.sort_values(["band", "mjd"], kind="mergesort")) for k, g in model.groupby("diaObjectId", sort=False)}
    nights = {k: (int(len(g)), float(g["mjd"].min()), float(g["mjd"].max())) for k, g in lc.groupby("diaObjectId", sort=False)}
    det = lc[lc["flux"] / lc["flux_err"] >= 5].groupby("diaObjectId")["mjd"].min()
    first = {k: _num(det.get(k, g["mjd"].min()), 4) for k, g in lc.groupby("diaObjectId", sort=False)}
    F = {"L": L, "by_row": {r["row"]: r for r in L.to_dict("records")}, "tns": tns, "lcs": lcs, "models": models,
         "nights": nights, "first": first, "meta": meta, "ids": have | set(o.index), "lc_frame": lc, "model_frame": model}
    check_meta(F)
    return F


def _night_lc(g: pd.DataFrame) -> dict:
    f = lambda a, nd: [None if not np.isfinite(x) else round(float(x), nd) for x in a]   # noqa: E731
    used = g["used"].fillna(True).astype(bool).tolist() if "used" in g else [True] * len(g)
    n = [_int(v) for v in g["n"]] if "n" in g else [None] * len(g)
    return {"t": f(g["mjd"].to_numpy(float), 5), "b": g["band"].astype(str).tolist(), "f": f(g["flux"].to_numpy(float), 1),
            "e": f(g["flux_err"].to_numpy(float), 1), "k": [1] * len(g), "l": [None] * len(g),
            "x": [("" if k is None else f"n={k}") + ("" if u else ("; " if k is not None else "") + NOT_USED) for k, u in zip(n, used)]}


# ------------------------------------------------------------------ catalogue columns
def salt_values(r: dict) -> dict:
    """SALT columns of a list row: its follow-up fit, or all empty when no fit is shown."""
    fit = r.get("fit")
    out = {c: (_num(r.get(src), nd) if fit else None) for c, (src, nd) in SALT_FROM.items()}
    out.update({c: (_int(r.get(src)) if fit else None) for c, src in SALT_INT.items()})
    out["edp2_salt_x0"] = D._x0_sci(float(r["x0"])) if fit and _num(r.get("x0")) is not None else None
    out["edp2_salt_iac"] = None if out["edp2_salt_dmu"] is None else bool(out["edp2_salt_dmu"] > -0.6)
    out["edp2_salt_alt"] = None              # z_alt of the follow-up fit is edp2_fu_zalt
    out["edp2_salt_id"] = r["diaObjectId"]
    return out


def fu_values(r: dict) -> dict:
    get = {str: _str, bool: _bool}
    return {c: (get[k](r.get(src)) if k in get else _num(r.get(src), k)) for c, (src, k) in FU_FROM.items()}


def apply_rows(F: dict, frame: pd.DataFrame) -> int:
    """Put the follow-up on `frame` (TNS catalogue rows or DP2 rows; it has `name` and the SALT columns): edp2_fu*
    columns everywhere (null off the list); for list rows the SALT columns of the follow-up fit and, when the fit
    has nightly points, n/t0/t1_edp2_night. Returns the number of list rows in `frame`."""
    by = F["by_row"]
    hit = frame.index[frame["name"].astype(str).isin(by)]
    for c in FU_COLS:
        frame[c] = pd.Series([None] * len(frame), index=frame.index, dtype=object)
    for c in list(D.SALT_COLS) + NIGHT_COLS:
        if c in frame:
            frame[c] = frame[c].astype(object)
    for i in hit:
        r = by[str(frame.at[i, "name"])]
        for k, v in {**salt_values(r), **fu_values(r)}.items():
            frame.at[i, k] = v
        n = F["nights"].get(r["diaObjectId"])
        if n is not None and "n_edp2_night" in frame:
            frame.at[i, "n_edp2_night"], frame.at[i, "t0_edp2_night"], frame.at[i, "t1_edp2_night"] = n
    return len(hit)


def extra_rows(F: dict, start: int) -> pd.DataFrame:
    """DP2 rows of the new events that are not on a TNS row, numbered on from `start` (the September DP2 rows)."""
    L = F["L"]
    new = L[L["new_row"]].sort_values("diaObjectId")
    rows = []
    for j, r in enumerate(new.to_dict("records")):
        i = r["diaObjectId"]
        t = F["tns"].get(i, (None, None, None))
        rows.append({"name": i, "prefix": "DP2", "ra": float(r["ra"]), "dec": float(r["dec"]), "disc_mjd": F["first"].get(i),
                     "edp2_id": i, "shard": D.XSHARD_BASE + (start + j) // C.SHARD_SIZE, **{c: None for c in D.SALT_COLS},
                     "edp2_salt_tns": t[0], "edp2_salt_tnssep": t[1], "edp2_salt_tnstype": t[2]})
    return pd.DataFrame(rows, columns=["name", "prefix", "ra", "dec", "disc_mjd", "edp2_id", "shard", *D.SALT_COLS])


# ------------------------------------------------------------------ shards
def apply_shards(F: dict, tns_sh: dict[int, dict], xsh: dict[int, dict], cat_shard: pd.Series, x_shard: pd.Series) -> None:
    """For list rows, the follow-up nightly points (edp2_night) and model (edp2_salt) replace the September ones;
    a row without a fit loses the September model. tns_sh: {catalogue shard: {name: {...}}}, xsh: {extra shard k:
    {name: {...}}} (dp2_salt.shard_data), modified in place. Every extra shard up to the last row gets an entry."""
    for k in sorted({int(s) - D.XSHARD_BASE for s in x_shard}):
        xsh.setdefault(k, {})
    for r in F["L"].to_dict("records"):
        row, i = r["row"], r["diaObjectId"]
        if r["on_tns"]:
            if row not in cat_shard.index:
                continue
            box_of = tns_sh.setdefault(int(cat_shard[row]), {})
        else:
            box_of = xsh.setdefault(int(x_shard[row]) - D.XSHARD_BASE, {})
        box = box_of.setdefault(row, {})
        box.pop("edp2_salt", None)
        if i in F["lcs"]:
            box["edp2_night"] = F["lcs"][i]
        if r["fit"] and i in F["models"]:
            box["edp2_salt"] = F["models"][i]
        if not box:
            del box_of[row]


def _sig(x: float, n: int = 3):
    """x to n significant digits, as an int when it has no decimals left (keeps the gallery small)."""
    if not np.isfinite(x):
        return None
    if x == 0:
        return 0
    v = round(float(x), n - 1 - int(np.floor(np.log10(abs(x)))))
    return int(v) if v == int(v) else v


def _gallery_item(lc: pd.DataFrame | None, model: pd.DataFrame | None) -> dict:
    """One card: {t0, p: {band: [[day, flux, err, used]]}, m: {band: [flux]}, dt}. Days count from t0, the first model
    night. Fluxes [nJy] have the fit's per-band baseline removed, so zero means "no supernova light"; a band without a
    model has no fitted baseline and is left out. Only nights within GALLERY_PAD days of the model are kept."""
    if model is None or lc is None or not len(model):
        return {}
    t = np.sort(model["mjd"].unique())
    t0, t1 = float(t[0]), float(t[-1])
    step = t[::GALLERY_DT]
    base = model.groupby("band")["baseline"].first()
    m = {}
    for b, g in model.groupby("band"):
        v = g.set_index("mjd")["flux_sn"].reindex(step).to_numpy(float)
        m[str(b)] = [_sig(x) for x in v]
    w = lc[(lc["mjd"] >= t0 - GALLERY_PAD) & (lc["mjd"] <= t1 + GALLERY_PAD) & lc["band"].isin(base.index)]
    used = w["used"].fillna(True).astype(bool) if "used" in w else pd.Series(True, index=w.index)
    p: dict = {}
    for b, x, f, e, u in zip(w["band"], w["mjd"], w["flux"], w["flux_err"], used):
        if np.isfinite(f) and np.isfinite(e):
            p.setdefault(str(b), []).append([round(float(x) - t0, 1), _sig(float(f) - float(base[b])), _sig(float(e), 2), int(u)])
    return {"t0": round(t0, 2), "dt": float(step[1] - step[0]) if len(step) > 1 else GALLERY_DT, "p": p, "m": m}


def gallery_shards(F: dict, start: int, stamps: dict) -> tuple[dict[int, dict], dict[str, list[int]]]:
    """Home gallery: ({extra shard k: {GALLERY_KEY: {row: card}}}, {level: [catalogue shard numbers]}).

    Shards are numbered on from `start` (the number of extra shards that hold rows). Each level has its own, in class
    order with the highest typing score first. `stamps` is {row: webp bytes} of the DP2 deep-coadd stamps."""
    L = F["L"]
    lc = {k: g for k, g in F["lc_frame"].groupby("diaObjectId", sort=False)}
    model = {k: g for k, g in F["model_frame"].groupby("diaObjectId", sort=False)}
    out, where, k = {}, {}, start
    for lv in LEVELS:
        sub = L[L["cls"].map(level) == lv].copy()
        if not len(sub):
            continue
        sub["_k"] = [class_key(c) for c in sub["cls"]]
        sub["_s"] = -pd.to_numeric(sub["S"], errors="coerce")
        recs = sub.sort_values(["_k", "_s", "diaObjectId"], na_position="last").to_dict("records")
        for a in range(0, len(recs), GALLERY_SIZE):
            box = {}
            for r in recs[a:a + GALLERY_SIZE]:
                i = r["diaObjectId"]
                o = _gallery_item(lc.get(i), model.get(i) if r["fit"] else None)
                if r["row"] in stamps:
                    o["im"] = ST.data_uri(stamps[r["row"]])
                box[r["row"]] = o
            out[k] = {GALLERY_KEY: box}
            where.setdefault(lv, []).append(D.XSHARD_BASE + k)
            k += 1
    return out, where


# ------------------------------------------------------------------ meta
def _counts(s: pd.Series, order=None) -> dict:
    v = s.fillna("none").astype(str).value_counts()
    keys = [k for k in (order or []) if k in v.index] + sorted(k for k in v.index if k not in (order or []))
    return {k: int(v[k]) for k in keys}


def check_meta(F: dict) -> None:
    """meta.json must describe the same list (n, classes); a mismatch means a half-written export."""
    L, m = F["L"], F["meta"]
    if m.get("n") is not None and int(m["n"]) != len(L):
        raise SystemExit(f"refusing: meta.json n = {m['n']} but list.parquet has {len(L)} rows")
    want = {k: int(v) for k, v in (m.get("by_cls") or {}).items() if v}
    got = {k: int(v) for k, v in L["cls"].value_counts().items()}
    if want and want != got:
        raise SystemExit("refusing: meta.json by_cls does not match list.parquet")


def meta(F: dict) -> dict:
    """Counts for the front end (Home, Explore, About), all computed from the data."""
    L, m = F["L"], F["meta"]
    cls = sorted(set(L["cls"]), key=class_key)
    lvl = L["cls"].map(level)
    hub = L["hubble"].eq(True).fillna(False).astype(bool)
    in_s = lvl.isin(SAMPLES)
    pub = L["specz_public"]
    return {"source": "Type Ia supernova samples from the whole Rubin DP2 release (December 2026)",
            "date": m.get("date"), "n": int(len(L)),
            "levels": LEVELS, "classes": cls,
            "by_cls": {k: int((L["cls"] == k).sum()) for k in cls},
            "by_level": {k: int((lvl == k).sum()) for k in LEVELS},
            "by_origin": _counts(L["origin"], ORIGINS), "by_fit": _counts(L["fit"], FITS),
            "by_img": _counts(L["img"], IMG),
            "n_samples": int(in_s.sum()), "by_status": _counts(L["status"][in_s], STATUS), "n_hubble": int(hub.sum()),
            "n_hubble_public": int((hub & (pub == True)).sum()), "by_old": _counts(L["old_cls"], OLD),   # noqa: E712
            "n_new": int((~L["in_sept"]).sum()), "n_specz": int(L["specz"].notna().sum()),
            "n_specz_public": int((pub == True).sum()), "n_specz_private": int((pub == False).sum()),   # noqa: E712
            "n_specz_samples": int((L["specz"].notna() & in_s).sum()), "n_zalt": int((L["z_alt"].notna() & in_s).sum()),
            "n_fixed_private": int(((pub == False) & (L["fit"] == "specz")).sum()),               # noqa: E712
            "n_sptype": int(L["spec_type"].notna().sum()), "sptype_src": m["sptype_src"],
            "n_on_tns": int(L["on_tns"].sum()), "n_new_tns": int((L["on_tns"] & ~L["in_sept"]).sum()),
            "gallery": F.get("gallery") or {},
            "n_new_rows": int(L["new_row"].sum()), "n_with_fit": int(L["fit"].notna().sum()),
            "s_pass": S_PASS, "s_sp_pass": S_SP_PASS}
