#!/usr/bin/env python3
"""Tests for the team-only DP2 follow-up layer (build/dp2_followup.py; needs pandas, pyarrow).

Synthetic rows in a temporary directory only; the real export is not read and nothing is encrypted.

    ~/.venvs/debass_py313/bin/python build/test_dp2_followup.py [-q]
"""
from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dp2_followup as FU  # noqa: E402
import dp2_salt as D  # noqa: E402

ID = {k: f"77100000000000{n:04d}" for n, k in enumerate(["sept_tns", "sept_dp2", "new_free", "new_taken", "new_none", "nofit"])}


def list_row(key, cls, in_sept, fit="free", **over):
    lv, _, st = cls.partition("-")
    r = {"diaObjectId": ID[key], "ra": 10.0, "dec": -40.0, "ebv": 0.01, "in_sept": in_sept, "cls": cls, "level": lv, "status": st or None, "hubble": False,
         "old_cls": "P1a" if in_sept else None, "z_free": 0.3, "photoz": None, "photoz_lo": None, "photoz_hi": None, "photoz_src": None, "photoz_quality": None, "pre": "2+", "fail": None,
         "why": "two fits disagree" if st == "look" else None, "unchecked": None,
         "origin": "list" if in_sept else "research", "nid": None if in_sept else "N001", "fit": fit,
         "z": 0.3, "z_err": 0.02, "t0": 60800.0, "t0_err": 0.5, "x1": 0.1, "x1_err": 0.3, "c": -0.02, "c_err": 0.03,
         "x0": 1.2e-5, "mB": 21.0, "mB_err": 0.05, "rchi2": 1.1, "dof": 40, "n_nights": 20, "n_sig5": 8,
         "specz": None, "specz_mark": None, "specz_src": None, "specz_tier": None, "S": 12.0, "S_sp": None,
         "cc_type": "IIP", "img": "clean", "z_alt": None, "flags": None, "recheck": None, "note": None, "snr_max": 40.0,
         "dmu": 0.1, "tns_name": None, "tns_type": None, "spec_type": None,
         "host_flag": "host" if lv in FU.SAMPLES else None, "host_ra": 10.0002 if lv in FU.SAMPLES else None, "host_dec": -40.0001 if lv in FU.SAMPLES else None, "host_cat": "LS-DR10" if lv in FU.SAMPLES else None,
         "host_conf": None, "host_note": None, "host_r": 20.123 if lv in FU.SAMPLES else None, "host_r_src": None, "tides": "A" if cls == "gold-ok" else None, "dmu_sig": 0.2, "n_points": 18, "n_snr5": 7}
    r.update(over)
    return r


def write_export(d: Path, rows, meta=None, readme="Audit: AUDIT PASS\n", texts=None):
    (d / "texts.json").write_text(json.dumps({"about": "<p>TEXT</p>", "label_end": "(LABEL END)", "sptype_note": "NOTE X"} if texts is None else texts))
    L = pd.DataFrame(rows)
    L.to_parquet(d / "list.parquet")
    lc = []
    for r in rows:
        if r["fit"] is None and r["diaObjectId"] == ID["nofit"]:
            continue
        for k in range(6):
            lc.append({"diaObjectId": r["diaObjectId"], "mjd": 60790.0 + 3 * k, "band": "ri"[k % 2], "flux": 1000.0 * (k + 1),
                       "flux_err": 50.0, "n": 2, "used": k != 3})
    pd.DataFrame(lc).to_parquet(d / "lc.parquet")
    mo = [{"diaObjectId": r["diaObjectId"], "band": b, "mjd": 60780.0 + t, "flux_sn": 100.0 * t, "baseline": 5.0}
          for r in rows if r["fit"] for b in "ri" for t in range(6)]
    pd.DataFrame(mo).to_parquet(d / "model.parquet")
    ov = pd.DataFrame([
        {"diaObjectId": ID["new_free"], "tns_name": "2025free", "tns_prefix": "SN", "tns_sep": 0.2, "tns_type": "SN Ia", "site_name": "2025free"},
        {"diaObjectId": ID["new_taken"], "tns_name": "2025took", "tns_prefix": "AT", "tns_sep": 0.4, "tns_type": None, "site_name": "2025took"},
    ])
    ov.to_parquet(d / "overlap.parquet")
    if meta is None:
        meta = {"date": "2026-12-18", "n": len(L), "by_cls": L["cls"].value_counts().to_dict()}
    (d / "meta.json").write_text(json.dumps(meta))
    (d / "README.md").write_text(readme)


def salt_fixture():
    """Two September candidates: one on TNS row 2025sept (which also holds 2025took), one on a DP2 row."""
    c = pd.DataFrame({"diaObjectId": [ID["sept_tns"], ID["sept_dp2"], "771000000000009999"],
                      "row_name": ["2025took", ID["sept_dp2"], "771000000000009999"],
                      "site_name": ["2025took", None, None]})
    return {"c": c}


class FollowupBase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = Path(self.tmp.name)
        self.old = FU.DIR
        FU.DIR = self.d
        self.rows = [
            list_row("sept_tns", "gold-ok", True, hubble=True, specz=0.3, specz_src="TNS", specz_tier="S1", fit="specz"),
            list_row("sept_dp2", "wide-look", True, fit="specz", specz=0.31, specz_mark="MARK TEXT", specz_src="SURVEY X (LABEL END)",
                     specz_tier="S1", S_sp=9.0, flags="peak_fit_only;large_offset"),
            list_row("new_free", "gold-look", False),
            list_row("new_taken", "gold_R-ok", False, specz=0.2, specz_src="OzDES", specz_tier="S2",
                     spec_type="Ia (probable)", recheck="host z disagrees with the light curve (SURVEY X spectrum, LABEL END)"),
            list_row("new_none", "unselected", False, origin="found somewhere", nid="D001"),
            list_row("nofit", "supplement", False, fit=None, origin="found elsewhere", nid="F001"),
        ]

    def tearDown(self):
        FU.DIR = self.old
        self.tmp.cleanup()

    def load(self, rows=None, **kw):
        write_export(self.d, self.rows if rows is None else rows, **kw)
        return FU.load(salt_fixture(), ["2025free", "2025took", "2025other"])


class Status(FollowupBase):
    def test_needs_all_files_and_a_passed_audit(self):
        self.assertFalse(FU.available())
        write_export(self.d, self.rows)
        self.assertTrue(FU.available())
        (self.d / "README.md").write_text("audit pending\n")
        self.assertFalse(FU.available())
        (self.d / "README.md").write_text("AUDIT PASS earlier; now the audit failed\n")
        self.assertFalse(FU.available())
        (self.d / "README.md").write_text("The audit passed (audit.py exit 0).\n")
        self.assertTrue(FU.available())
        (self.d / "lc.parquet").unlink()
        self.assertFalse(FU.available())

    def test_classes_and_levels(self):
        self.assertEqual([FU.split(c) for c in ["gold-ok", "gold_R-look", "wide-hold", "supplement", "unselected"]],
                         [("gold", "ok"), ("gold_R", "look"), ("wide", "hold"), ("supplement", None), ("unselected", None)])
        for c in ["P1a", "gold", "gold-", "gold-maybe", "supplement-ok", "hold", None, 3]:
            self.assertEqual(FU.split(c), (None, None), c)
        self.assertEqual(sorted(["unselected", "wide-ok", "gold-hold", "gold_R-ok", "gold-ok", "supplement", "gold-look"], key=FU.class_key),
                         ["gold-ok", "gold-look", "gold-hold", "gold_R-ok", "wide-ok", "supplement", "unselected"])


class Placement(FollowupBase):
    def test_rows(self):
        F = self.load()
        L = F["L"].set_index("diaObjectId")
        self.assertEqual(L.at[ID["sept_tns"], "row"], "2025took")       # September row kept
        self.assertTrue(L.at[ID["sept_tns"], "on_tns"])
        self.assertEqual(L.at[ID["sept_dp2"], "row"], ID["sept_dp2"])
        self.assertFalse(L.at[ID["sept_dp2"], "new_row"])
        self.assertEqual(L.at[ID["new_free"], "row"], "2025free")       # a free TNS row
        self.assertTrue(L.at[ID["new_free"], "on_tns"])
        self.assertTrue(L.at[ID["new_taken"], "new_row"])               # its TNS row holds a September candidate
        self.assertEqual(F["tns"][ID["new_taken"]][:2], ("AT 2025took", 0.4))
        self.assertTrue(L.at[ID["new_none"], "new_row"])
        m = FU.meta(F)
        self.assertEqual((m["n"], m["n_new"], m["n_on_tns"], m["n_new_tns"], m["n_new_rows"], m["n_with_fit"]), (6, 4, 2, 1, 3, 5))
        self.assertEqual((m["n_specz"], m["n_specz_samples"]), (3, 3))
        self.assertEqual(m["by_level"], {"gold": 2, "gold_R": 1, "wide": 1, "supplement": 1, "unselected": 1})
        self.assertEqual(m["classes"][:2], ["gold-ok", "gold-look"])
        self.assertEqual((m["n_samples"], m["by_status"], m["n_hubble"], m["n_zalt"]), (4, {"ok": 2, "look": 2}, 1, 0))
        self.assertNotIn("n_left_out", m)
        self.assertEqual((m["n_sptype"], m["texts"]), (1, {"about": "<p>TEXT</p>", "sptype_note": "NOTE X"}))        # the wording comes with the data; label_end stays in the build
        self.assertIn(ID["sept_dp2"], F["ids"])

    def test_lightcurve_notes_mark_clipped_points(self):
        F = self.load()
        x = F["lcs"][ID["sept_tns"]]["x"]
        self.assertEqual(x[0], "n=2")
        self.assertEqual(x[3], "n=2; " + FU.NOT_USED)
        self.assertEqual(sum(FU.NOT_USED in s for s in x), 1)
        self.assertNotIn(ID["nofit"], F["lcs"])
        self.assertEqual(F["first"][ID["sept_tns"]], 60790.0)

    def test_first_detection(self):
        L = pd.DataFrame([{"diaObjectId": k, "fit": f, "t0": 60800.0, "z": 0.5} for k, f in (("a", "free"), ("b", "free"), ("c", None), ("d", "free"))])
        p = [("a", 60700, 900, True), ("a", 60771, 400, True), ("a", 60775, 900, False), ("a", 60780, -900, True), ("a", 60785, 500, True), ("a", 60790, 900, True),
             ("b", 60769.9, 900, True), ("b", 60770.1, 900, True), ("c", 60700, 900, True), ("d", 60690, 100, True), ("d", 60700, 900, True)]
        lc = pd.DataFrame([{"diaObjectId": i, "mjd": float(t), "flux": float(f), "flux_err": 100.0, "used": u} for i, t, f, u in p])
        # a: not the lone early point, not one below 5 sigma, not one the fit clipped, not a negative one; b: the limit is 20 days at rest; c: no fit, every night counts; d: nothing in the window
        self.assertEqual(FU._first_nights(lc, L), {"a": 60785.0, "b": 60770.1, "c": 60700.0, "d": 60700.0})

    def test_first_detection_reaches_the_september_rows(self):
        F = self.load()
        f = pd.DataFrame({"name": [ID["sept_dp2"], "2025took", "771000000000009999"], "prefix": ["DP2", "SN", "DP2"], "disc_mjd": [60000.0, 60001.0, 60002.0]})
        FU.apply_rows(F, f)
        self.assertEqual(f["disc_mjd"].tolist(), [60790.0, 60001.0, 60002.0])       # the date of a TNS row and of a row off the list stay


class Columns(FollowupBase):
    def frame(self, F, names):
        cols = ["name", *D.SALT_COLS, *FU.NIGHT_COLS]
        return pd.DataFrame([{c: (n if c == "name" else (99.0 if c == "edp2_salt_z" else None)) for c in cols} for n in names])

    def test_apply_rows(self):
        F = self.load()
        f = self.frame(F, ["2025took", "2025other", ID["nofit"], ID["sept_dp2"]])
        self.assertEqual(FU.apply_rows(F, f), 3)
        f = f.set_index("name")
        self.assertEqual(f.at["2025took", "edp2_fu"], "gold-ok")
        self.assertEqual((f.at["2025took", "edp2_fu_lvl"], f.at["2025took", "edp2_fu_st"], f.at["2025took", "edp2_fu_old"]), ("gold", "ok", "P1a"))
        self.assertIs(f.at["2025took", "edp2_fu_hub"], True)
        self.assertEqual(f.at["2025took", "edp2_salt_z"], 0.3)
        self.assertEqual(f.at["2025took", "n_edp2_night"], 6)
        self.assertEqual(f.at["2025other", "edp2_salt_z"], 99.0)            # off the list: unchanged
        self.assertIsNone(f.at["2025other", "edp2_fu"])
        self.assertIsNone(f.at[ID["nofit"], "edp2_salt_z"])                 # no fit, no SALT numbers
        self.assertIsNone(f.at[ID["nofit"], "edp2_salt_x0"])
        self.assertEqual(f.at[ID["nofit"], "edp2_fu_lvl"], "supplement")
        self.assertIsNone(f.at[ID["nofit"], "edp2_fu_st"])
        self.assertEqual((f.at[ID["sept_dp2"], "edp2_fu_szmark"], f.at["2025took", "edp2_fu_szmark"]), ("MARK TEXT", None))
        self.assertEqual([f.at["2025took", c] for c in ("edp2_salt_nights", "edp2_salt_nsig5", "edp2_salt_iac", "edp2_fu_dmuerr", "edp2_fu_mb")], [18, 7, None, 0.2, 21.0])      # points of the fit, no Ia-consistent flag
        self.assertEqual([f.at["2025took", c] for c in ("edp2_fu_hflag", "edp2_fu_hra", "edp2_fu_hdec", "edp2_fu_hcat", "edp2_fu_hr", "edp2_fu_tides")], ["host", 10.0002, -40.0001, "LS-DR10", 20.12, "A"])
        self.assertEqual(f.at[ID["sept_dp2"], "edp2_fu_fit"], "specz")
        self.assertEqual(f.at[ID["sept_dp2"], "edp2_salt_id"], ID["sept_dp2"])
        self.assertIsNone(f.at["2025took", "edp2_fu_sptype"])

    def test_spec_type_with_and_without_the_column(self):
        F = self.load()
        r = F["L"].set_index("diaObjectId").loc[ID["new_taken"]].to_dict()
        r["diaObjectId"] = ID["new_taken"]
        v = FU.fu_values(r)
        self.assertEqual(v["edp2_fu_sptype"], "Ia (probable)")
        self.assertTrue(v["edp2_fu_recheck"].endswith("(SURVEY X spectrum, LABEL END)"))
        FU.guard_text(pd.DataFrame({"x": FU.SPTYPES}), "test")     # allowed strings pass
        rows = [{k: v for k, v in r0.items() if k != "spec_type"} for r0 in self.rows]   # an older export
        F = self.load(rows)
        self.assertTrue(F["L"]["spec_type"].isna().all())
        self.assertEqual(FU.meta(F)["n_sptype"], 0)

    def test_extra_rows_and_shards(self):
        F = self.load()
        self.assertEqual(list(FU.extra_rows(F, 199)["shard"]), [D.XSHARD_BASE + 1, D.XSHARD_BASE + 2, D.XSHARD_BASE + 2])  # rows 199-201
        x = FU.extra_rows(F, 150)
        f = self.frame(F, [ID["new_taken"]])
        F["by_row"][ID["new_taken"]]["tns_name"] = "2025name"
        FU.apply_rows(F, f)
        self.assertEqual((f.at[0, "edp2_salt_tns"], f.at[0, "edp2_salt_tnssep"]), ("2025name", None))      # the TNS name of the list
        self.assertEqual(list(x["name"]), sorted([ID["new_taken"], ID["new_none"], ID["nofit"]]))
        self.assertEqual(list(x["shard"]), [D.XSHARD_BASE + 1] * 3)
        self.assertEqual(x.set_index("name").at[ID["new_taken"], "edp2_salt_tns"], "AT 2025took")
        self.assertTrue(pd.isna(x.set_index("name").at[ID["nofit"], "disc_mjd"]))
        cat_shard = pd.Series({"2025took": 3, "2025free": 4})
        x_shard = pd.Series({ID["sept_dp2"]: D.XSHARD_BASE, **dict(zip(x["name"], x["shard"]))})
        tns_sh = {3: {"2025took": {"edp2_dia": {}, "edp2_salt": {"old": 1}}}}
        xsh = {0: {ID["sept_dp2"]: {"edp2_night": {"old": 1}, "edp2_salt": {"old": 1}}}}
        FU.apply_shards(F, tns_sh, xsh, cat_shard, x_shard)
        self.assertEqual(sorted(xsh), [0, 1])
        self.assertNotEqual(tns_sh[3]["2025took"]["edp2_salt"], {"old": 1})
        self.assertIn("edp2_dia", tns_sh[3]["2025took"])
        self.assertIn("edp2_night", tns_sh[4]["2025free"])
        self.assertNotIn("old", xsh[0][ID["sept_dp2"]]["edp2_night"])
        self.assertNotIn(ID["nofit"], xsh[1])                               # no points and no model: no entry
        self.assertEqual(set(xsh[1][ID["new_none"]]), {"edp2_night", "edp2_salt"})

    def test_gallery_shards(self):
        """Home gallery: every list event once, own shards per level after the row shards, baseline removed."""
        F = self.load()
        gal, where = FU.gallery_shards(F, 2, {"2025took": b"RIFFxxxxWEBP"})
        self.assertEqual(sorted(gal), list(range(2, 2 + len(gal))))                     # contiguous after the row shards
        self.assertEqual(sorted(n for v in where.values() for n in v), [D.XSHARD_BASE + k for k in sorted(gal)])
        cards = {}
        for k, g in gal.items():
            self.assertEqual(list(g), [FU.GALLERY_KEY])
            self.assertFalse(set(cards) & set(g[FU.GALLERY_KEY]))
            cards.update(g[FU.GALLERY_KEY])
        self.assertEqual(set(cards), set(F["L"]["row"]))
        for lv, shards in where.items():
            rows = [r for n in shards for r in gal[n - D.XSHARD_BASE][FU.GALLERY_KEY]]
            self.assertEqual({FU.level(F["by_row"][r]["cls"]) for r in rows}, {lv})
            self.assertEqual([FU.class_key(F["by_row"][r]["cls"]) for r in rows], sorted(FU.class_key(F["by_row"][r]["cls"]) for r in rows))
        c = cards["2025took"]
        self.assertTrue(c["im"].startswith("data:image/webp;base64,"))
        self.assertEqual(c["t0"], 60780.0)
        self.assertEqual(c["m"]["r"], [0, 200, 400])                                    # flux_sn every 2nd day, no baseline
        self.assertEqual(c["p"]["r"][0], [10.0, 995, 50, 1])                            # 1000 nJy minus the 5 nJy baseline
        self.assertEqual([p[3] for p in c["p"]["i"]], [1, 0])          # the clipped night keeps its mark; the last is past the window
        self.assertNotIn("m", cards[ID["nofit"]])                                       # no fit: no curve
        json.dumps(gal, allow_nan=False)

    def test_sig(self):
        self.assertEqual([FU._sig(x) for x in (0, 1234.5, -0.012345, 9.996, float("nan"))], [0, 1230, -0.0123, 10, None])


class Refusals(FollowupBase):
    def test_untranslated_text(self):
        self.rows[0]["note"] = "\u91cd\u641c"
        with self.assertRaises(SystemExit):
            self.load()

    def test_banned_words_by_hash(self):
        word = "zzplaceholderzz"
        old = set(FU._REDUCTION_WORDS)
        FU._REDUCTION_WORDS.add(hashlib.sha256(word.encode()).hexdigest())
        try:
            self.rows[1]["note"] = f"redshift from {word.upper()} run"
            with self.assertRaises(SystemExit) as e:
                self.load()
            self.assertNotIn(word, str(e.exception).lower())                # the message names the column only
            with self.assertRaises(SystemExit):                             # a reduction word is refused in a label too
                FU.guard_text(pd.DataFrame({"x": [f"{word} (LABEL END)"]}), "test", "(LABEL END)")
        finally:
            FU._REDUCTION_WORDS.clear()
            FU._REDUCTION_WORDS.update(old)

    def test_source_words_only_inside_a_label(self):
        word = "zzsourcezz"
        old = set(FU._SOURCE_WORDS)
        FU._SOURCE_WORDS.add(hashlib.sha256(word.encode()).hexdigest())
        try:
            g = lambda v, end="(LABEL END)": FU.guard_text(pd.DataFrame({"x": [v]}), "test", end)     # noqa: E731
            g(f"PROG {word} (LABEL END)")                                   # a source label: the ending the export names
            g(f"host z disagrees (PROG {word} spectrum, LABEL END)")
            with self.assertRaises(SystemExit):
                g(f"PROG {word} (LABEL END)", None)                          # an export without such an ending: refused everywhere
            with self.assertRaises(SystemExit):
                g(f"redshift from {word}")
        finally:
            FU._SOURCE_WORDS.clear()
            FU._SOURCE_WORDS.update(old)

    def test_host_flag_and_position_must_agree(self):
        self.rows[0]["host_ra"] = None
        with self.assertRaises(SystemExit):
            self.load()

    def test_label_must_agree_with_the_mark(self):
        self.rows[1]["specz_mark"] = None                                   # the label has the ending
        with self.assertRaises(SystemExit):
            self.load()

    def test_float_ids_and_unknown_values(self):
        rows = [dict(r) for r in self.rows]
        rows[2]["cls"] = "P9"
        with self.assertRaises(SystemExit):
            self.load(rows)
        rows = [dict(r) for r in self.rows]
        rows[2]["status"] = "ok"                                            # the class says look
        with self.assertRaises(SystemExit):
            self.load(rows)
        rows = [dict(r) for r in self.rows]
        rows[2]["host_flag"] = "elsewhere"
        with self.assertRaises(SystemExit):
            self.load(rows)
        write_export(self.d, self.rows)
        L = pd.read_parquet(self.d / "list.parquet")
        L["diaObjectId"] = L["diaObjectId"].astype(np.float64)
        L.to_parquet(self.d / "list.parquet")
        with self.assertRaises(SystemExit):
            FU.read_list()

    def test_meta_mismatch(self):
        with self.assertRaises(SystemExit):
            self.load(meta={"n": 7})
        with self.assertRaises(SystemExit):
            self.load(meta={"n": 6, "by_cls": {"gold-ok": 6}})


if __name__ == "__main__":
    unittest.main()
