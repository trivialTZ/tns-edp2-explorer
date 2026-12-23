"""The group layer: a reduced copy of the encrypted team layer for a wider group of Rubin data-rights holders.

It is written to docs/data/edp2g/ (assemble.py --encrypt-edp2 --encrypt-group) with a password of its own
(TNSX_GROUP_PASSWORD) and holds DP2 data and published data only. restrict() works from the lists below: whatever is
not named here does not get in, so a new column of the team layer stays out until someone adds it on purpose.

- Samples: an export of its own (dp2_followup.GROUP_DIR) with its own fits, light curves, status and counts, for the
  levels in dp2_followup.GROUP_LEVELS. Columns: dp2_followup.GROUP_COLS.
- Host galaxies of encrypted-only rows: identification, photometry and published redshifts. Their SED fits are left
  out (the SED fits of public rows are in the public catalogue).
- Hosts of the sample events: those of the list only. The automatic host search has no row and no figure of them here.
- Candidate-galaxy redshifts (host_photoz): not in this layer.
- Zero levels and supernova-free templates: build/dp2_extras.py. Animations: build/dp2_anim.py, the same images in both layers.
- September SALT list: without the flag for membership in a colleague's list.
"""
from __future__ import annotations

import re

import dp2_anim as AN
import dp2_extras as EX
import dp2_followup as FU
import hosts as H
import stamps as ST

EDP2_COLS = ["edp2_id", "edp2_sep", "edp2_ndia", "edp2_lead", "edp2_tc", "edp2_coadd", "edp2_coadd_bands", "edp2_stamp"]
SOURCES = ["edp2_dia", "edp2_fp", "edp2_night"]
SALT_COLS = ["edp2_salt", "edp2_salt_id", "edp2_salt_z", "edp2_salt_zerr", "edp2_salt_t0", "edp2_salt_t0err", "edp2_salt_x1",
             "edp2_salt_x1err", "edp2_salt_c", "edp2_salt_cerr", "edp2_salt_x0", "edp2_salt_rchi2", "edp2_salt_dof", "edp2_salt_nsig5",
             "edp2_salt_nights", "edp2_salt_new", "edp2_salt_iac", "edp2_salt_dmu", "edp2_salt_alt", "edp2_salt_mwebv", "edp2_salt_tns",
             "edp2_salt_tnssep", "edp2_salt_tnstype"]
COLS = set(EDP2_COLS + [f"{p}_{s}" for s in SOURCES for p in ("n", "t0", "t1")] + SALT_COLS + FU.GROUP_COLS + [EX.COLUMN, AN.COLUMN])
ROW_COLS = {"name", "prefix", "ra", "dec", "disc_mjd", "region", "shard"}                      # identity of the DP2-only rows
SALT_META = {"source", "n", "tiers", "nested", "in_catalogue", "dp2_only", "tns_outside", "new_fits", "hosts", "xshard_base"}
TOP = {"v", "names", "cols", "rows", "sources", "notes", "match_radius_arcsec", "hosts", "extra", "salt", "followup"}
OBJ_KEYS = {"edp2_dia", "edp2_fp", "edp2_night", "edp2_salt"}
BOX_KEYS = {H.SHARD_IMG_KEY, ST.SHARD_KEY, FU.GALLERY_KEY, EX.SHARD_KEY, AN.SHARD_KEY}

HOST_COLS = {"name", "host_status", "host_conf", "host_p", "host_pnone", "host_tier", "host_id", "host_cat", "host_xid", "host_ra", "host_dec",
             "host_sep", "host_dlr", "host_ddlr", "host_morph", "host_mag", "host_magband", "host_catz", "host_catztype", "host_z", "host_ztype",
             "host_zsrc", "host_zcat", "host_imgsrc", "host_notes", "host_2_id", "host_2_cat", "host_2_ra", "host_2_dec", "host_2_sep", "host_2_dlr",
             "host_2_ddlr", "host_2_p", "host_2_morph", "host_2_mag", "host_2_catz", "host_2_catztype", "host_cands", "host_img"}
HOST_ZSRC = {"TNS redshift (3+ decimals)", "TNS redshift, 2 decimals (likely an SN-template fit)", "Legacy Surveys DR10 spectroscopic",
             "Legacy Surveys DR10 photo-z (median)", "LS DR10 z_spec", "LS DR10 photo-z median"}
HOST_NOTES = re.compile(r"v1 tier: |the v2 posterior prefers|no PS1 |host not searched|hostless is the most probable outcome")     # the rest is about the SED fits


def _pick(cols: list[str], rows: list[list], keep) -> tuple[list[str], list[list]]:
    k = [j for j, c in enumerate(cols) if c in keep]
    return [cols[j] for j in k], [[r[j] for j in k] for r in rows]


def _blank(table: dict, keep) -> dict:
    """The same columns (the reader checks them), empty where they are not in `keep`."""
    k = [c in keep for c in table["cols"]]
    return {"cols": table["cols"], "rows": [[v if ok else None for v, ok in zip(r, k)] for r in table["rows"]]}


def _notes(s):
    return "; ".join(x.strip() for x in s.split(";") if HOST_NOTES.match(x.strip())) or None if isinstance(s, str) else None


def hosts(t: dict) -> dict:
    c = t["cols"]
    t = _blank(t, HOST_COLS)
    j, z = c.index("host_notes"), c.index("host_zsrc")
    for r in t["rows"]:
        r[j] = _notes(r[j])
        if r[z] is not None and r[z] not in HOST_ZSRC:
            raise SystemExit("refusing: a host redshift of the group layer has a source that is not on the list of public ones")
    return t


def sample_rows(payload: dict) -> set[str]:
    """Row names of the events of the samples."""
    out = {str(n) for n, r in zip(payload["names"], payload["rows"]) if r[payload["cols"].index("edp2_fu")] is not None} if "edp2_fu" in payload["cols"] else set()
    x = payload.get("extra") or {"cols": [], "rows": []}
    return out | ({str(r[x["cols"].index("name")]) for r in x["rows"] if r[x["cols"].index("edp2_fu")] is not None} if "edp2_fu" in x["cols"] else set())


def drop_sample_hosts(table: dict, names: set[str], boxes) -> dict:
    """The page of a sample event shows the host of the list (dp2_followup) and no other: neither a row of the automatic host search nor its figure is in this layer.
    (A row of the public catalogue is hidden by docs/team.js.)"""
    for box in boxes:
        for n in names & set(box.get(H.SHARD_IMG_KEY, {})):
            del box[H.SHARD_IMG_KEY][n]
        if H.SHARD_IMG_KEY in box and not box[H.SHARD_IMG_KEY]:
            del box[H.SHARD_IMG_KEY]
    j = table["cols"].index("name")
    return {"cols": table["cols"], "rows": [r for r in table["rows"] if str(r[j]) not in names]}


def restrict(payload: dict, shards: dict[int, dict], xshards: dict[int, dict]) -> dict:
    """The catalogue payload of the group layer, built from one made with the group list (assemble.edp2_layer(group=True)).
    The shards hold light curves, models and images only; their keys are checked, not changed."""
    if set(payload) - TOP:
        raise SystemExit(f"refusing: unknown parts of the payload {sorted(set(payload) - TOP)}")
    out = dict(payload)
    out["cols"], out["rows"] = _pick(payload["cols"], payload["rows"], COLS)
    if set(payload["sources"]) - set(SOURCES):
        raise SystemExit("refusing: unknown photometry source in the group layer")
    if "extra" in payload:
        x = payload["extra"]
        c, r = _pick(x["cols"], x["rows"], COLS | ROW_COLS)
        out["extra"] = {"cols": c, "rows": r}
    if "salt" in payload:
        out["salt"] = {k: v for k, v in payload["salt"].items() if k in SALT_META}
    if "hosts" in payload:
        out["hosts"] = hosts(drop_sample_hosts(payload["hosts"], sample_rows(payload), [*shards.values(), *xshards.values()]))
    if "followup" in payload and set(payload["followup"]) - set(FU.GROUP_META_OUT):
        raise SystemExit("refusing: the sample counts are not those of the group layer")
    for box in [*shards.values(), *xshards.values()]:
        for n, o in box.items():
            if (n.startswith("_") and n not in BOX_KEYS) or (not n.startswith("_") and set(o) - OBJ_KEYS):
                raise SystemExit("refusing: unknown entry in a shard of the group layer")
    guard(out)
    return out


def _strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, dict):
        for k, v in x.items():
            yield str(k)
            yield from _strings(v)
    elif isinstance(x, (list, tuple)):
        for v in x:
            yield from _strings(v)


def guard(payload: dict) -> None:
    """Wording of the team layer has no place here (dp2_followup.refused_words; messages never show the value)."""
    words = FU.refused_words()
    for part, x in payload.items():
        if part == "names":
            continue
        n = sum(1 for s in _strings(x) if words.search(s))
        if n:
            raise SystemExit(f"refusing: {n} strings in {part!r} have wording that stays out of the group layer")
