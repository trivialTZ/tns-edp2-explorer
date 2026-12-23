#!/usr/bin/env python3
"""Tests for the reduced group layer (build/group_layer.py and the group mode of build/dp2_followup.py; needs pandas, pyarrow).

Synthetic rows in a temporary directory only; nothing is encrypted. The two lists of a test have different invented values (OTHER in one of them); each layer
must hold those of its own list only.

    ~/.venvs/debass_py313/bin/python build/test_group_layer.py [-q]
"""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dp2_anim as AN  # noqa: E402
import dp2_extras as EX  # noqa: E402
import dp2_followup as FU  # noqa: E402
import dp2_salt as D  # noqa: E402
import group_layer as GL  # noqa: E402
import hosts as H  # noqa: E402
import test_dp2_followup as T  # noqa: E402

OTHER, OTHER_FIT = 0.31234, {"x1": -1.777, "c": 0.0777}
OUT = {FU.FU_FROM[c][0] for c in FU.GROUP_OUT}
WORDS = r"mark text|label end|placeholder|version 4|december 18"


def group_row(key, cls, in_sept, **over):
    return {k: v for k, v in T.list_row(key, cls, in_sept, **over).items() if k not in OUT}


class Group(T.FollowupBase):
    def setUp(self):
        super().setUp()
        (self.d / "refused_words.txt").write_text(WORDS)
        old = FU.GROUP_DIR
        FU.GROUP_DIR = self.d
        self.addCleanup(setattr, FU, "GROUP_DIR", old)
        self.team = [T.list_row("sept_tns", "gold-hold", True, fit="specz", z=OTHER, z_err=None, specz=OTHER, specz_mark="MARK TEXT", S_sp=1.0,
                                specz_src="SURVEY X (LABEL END)", specz_tier="S1", spec_type="Ia (secure)", why="typing fails at the spectroscopic redshift", **OTHER_FIT)]
        self.rows = [group_row("sept_tns", "gold-ok", True),
                     group_row("sept_dp2", "gold-ok", True, hubble=True, fit="specz", z=0.2, z_err=None, specz=0.2, specz_src="OzDES", specz_tier="S1"),
                     group_row("new_none", "wide-look", False)]
        self.meta = {"date": "2026-12-22", "n": 3, "by_cls": {"gold-ok": 2, "wide-look": 1}, "n_specz": 1}

    def group(self, rows=None, **kw):
        T.write_export(self.d, self.rows if rows is None else rows, meta=kw.pop("meta", self.meta if rows is None else {"date": "2026-12-22"}), texts=kw.pop("texts", {"about": "<p>TEXT</p>", "tides": {"A": "bright"}, "tides_note": "a note"}))
        return FU.load(T.salt_fixture(), ["2025free", "2025took", "2025other"], self.d, group=True)


class List(Group):
    def test_the_group_list_is_read_with_its_own_counts_and_columns(self):
        F = self.group()
        self.assertEqual(F["cols"], FU.GROUP_COLS)
        m = FU.group_meta(F)
        self.assertEqual((m["n"], m["n_samples"], m["n_specz"], m["n_hubble"], m["levels"]), (3, 3, 1, 1, ["gold", "wide"]))
        self.assertEqual(m["by_level"], {"gold": 2, "wide": 1})
        self.assertFalse([k for k in m if "priv" in k or "public" in k or "sptype" in k or k in ("by_old", "by_origin")])
        self.assertEqual(set(m["texts"]), {"about", "tides", "tides_note"})

    def test_columns_that_stay_out_are_refused(self):
        for c in OUT:
            rows = [dict(r) for r in self.rows]
            for r in rows:
                r[c] = None
            with self.assertRaises(SystemExit, msg=c):
                self.group(rows)

    def test_events_outside_the_samples_are_refused(self):
        for cls in ("supplement", "unselected"):
            with self.assertRaises(SystemExit):
                self.group([*self.rows, group_row("nofit", cls, False)])

    def test_labels_and_wording_are_refused(self):
        for over in ({"specz": OTHER, "specz_src": "SURVEY X (LABEL END)"}, {"note": "on hold in version 4"}, {"why": "a placeholder spectrum"}, {"host_note": "a placeholder catalogue"},
                     {"note": "its class on December 18"}):
            with self.assertRaises(SystemExit) as e:
                self.group([*self.rows, group_row("new_free", "gold-look", False, **over)])
            self.assertNotIn("SURVEY", str(e.exception))
        for texts in ({"about": "a placeholder redshift"}, {"about": "x", "old": {}}, {"label_end": "(LABEL END)"}):
            with self.assertRaises(SystemExit):
                self.group(texts=texts)
        for meta in ({"n": 3, "n_other": 0}, {"n": 3, "sptype_src": "x"}):
            with self.assertRaises(SystemExit):
                self.group(meta=meta)

    def test_the_team_export_is_not_a_group_list(self):
        with self.assertRaises(SystemExit):
            self.group([*self.team])


class Levels(Group):
    def test_the_levels_are_a_switch_and_the_others_leave_no_trace(self):
        old = FU.GROUP_LEVELS
        try:
            FU.GROUP_LEVELS = ["gold"]
            F = self.group()
            m = FU.group_meta(F)
            self.assertEqual((m["n"], m["n_samples"], m["levels"], m["by_cls"], m["by_level"]), (2, 2, ["gold"], {"gold-ok": 2}, {"gold": 2}))
            self.assertNotIn(T.ID["new_none"], json.dumps([m, sorted(F["by_row"]), sorted(F["lcs"]), sorted(F["models"]), sorted(F["tns"])]))
            self.assertFalse(len(FU.extra_rows(F, 0)))
            for bad in ([], ["gold", "supplement"]):
                FU.GROUP_LEVELS = bad
                with self.assertRaises(SystemExit):
                    self.group()
        finally:
            FU.GROUP_LEVELS = old
        self.assertEqual(FU.GROUP_LEVELS, ["gold", "gold_R", "wide"])
        self.assertEqual(FU.group_meta(self.group())["levels"], ["gold", "wide"])


class Extras(Group):
    """build/dp2_extras.py: templates without supernova light and errors of the zero levels."""

    def extras(self, zero=5.0, group=(True, False), readme="AUDIT PASS"):
        x = self.d / "x"
        (x / "stamps").mkdir(parents=True, exist_ok=True)
        ids = [T.ID["sept_dp2"], T.ID["sept_tns"]]
        pd.DataFrame({"diaObjectId": ids, "band": ["r", "r"], "n_visits": [2, 4], "top_weight": [.95, .3], "left": [1234.4, 99.0], "left_err": [100.0, 9.0], "fwhm": [1.8, 1.8],
                      "group": list(group)}).to_parquet(x / "templates.parquet")
        for i in ids:
            (x / "stamps" / f"{i}_r.webp").write_bytes(b"RIFFxxxxWEBP")
        for lay in ("team", "group"):
            pd.DataFrame({"diaObjectId": [T.ID["sept_dp2"]], "band": ["r"], "zero": [zero], "err": [2.34]}).to_parquet(x / f"zero_err_{lay}.parquet")
        (x / "README.md").write_text(readme)
        return x

    def test_marked_templates_and_errors_only(self):
        F, x = self.group(), self.extras()
        self.assertTrue(EX.available(x))
        EX.add(F, x)
        self.assertEqual(list(F["tmpl"]), [T.ID["sept_dp2"]])                   # the other one is not marked for the group layer
        t = F["tmpl"][T.ID["sept_dp2"]]["r"]
        self.assertEqual((t["n"], t["w"], t["f"], t["e"], t["s"]), (2, .95, 1234, 100, 1.8))
        self.assertEqual([m.get("ble") for m in F["models"].values()].count(None), 2)
        self.assertEqual(F["models"][T.ID["sept_dp2"]]["ble"], {"r": 2.3})
        self.assertEqual(FU.group_meta(F)["n_tmpl"], 1)
        f = pd.DataFrame({"name": ["2025took", T.ID["sept_dp2"], "2025other"]})
        FU.apply_rows(F, f)
        self.assertEqual(f[EX.COLUMN].tolist(), [None, "r", None])
        tns, xs = {}, {0: {}}
        self.assertEqual(EX.put_shards(F, tns, xs, pd.Series({"2025took": 3}), pd.Series({T.ID["sept_dp2"]: 10000}), 10000), 1)
        self.assertEqual((tns, list(xs[0][EX.SHARD_KEY])), ({}, [T.ID["sept_dp2"]]))
        GL.restrict(payload(F), tns, xs)                                        # and the group layer accepts them

    def test_the_team_layer_gets_all_of_them(self):
        T.write_export(self.d, [T.list_row("sept_tns", "gold-ok", True), T.list_row("sept_dp2", "gold-ok", True)])
        F = FU.load(T.salt_fixture(), ["2025took"], self.d)
        before = {k: dict(v) for k, v in F["models"].items()}
        EX.add(F, self.extras())
        self.assertEqual(set(F["tmpl"]), {T.ID["sept_tns"], T.ID["sept_dp2"]})
        self.assertEqual({k: {a: b for a, b in v.items() if a not in ("ble", "pre")} for k, v in F["models"].items()}, before)      # only additions

    def test_nights_before_the_supernova(self):
        """Fitted nights with mjd < t0 - 20 (1 + z) of the shown fit; the points are at 60790, 93, ... (r, i, r, i: the last not used by the fit)."""
        F = self.group([group_row("sept_tns", "gold-ok", True, t0=60824.0, z=0.5), group_row("sept_dp2", "gold-ok", True, t0=60820.0, z=0.5), group_row("new_none", "wide-ok", False, t0=60900.0, z=0.5)])
        EX.add(F, self.extras(group=(False, False)))
        self.assertEqual([F["models"][T.ID[k]]["pre"] for k in ("sept_tns", "sept_dp2", "new_none")], [{"r": 1, "i": 1}, {"r": 0, "i": 0}, {"r": 3, "i": 2}])      # 60794, 60790 (not earlier), 60870

    def test_stale_or_unaudited_input_is_refused(self):
        with self.assertRaises(SystemExit):
            EX.add(self.group(), self.extras(zero=6.0))                         # not the zero level of the exported model
        self.assertFalse(EX.available(self.extras(readme="audit pending")))
        F = self.group()
        self.assertNotIn("n_tmpl", FU.group_meta(F))                            # without the folder nothing is added
        self.assertNotIn(EX.COLUMN, F["cols"])


class Animations(Group):
    """build/dp2_anim.py: shards of their own, one per page of the gallery and level."""

    def files(self, ids, n=5):
        a = self.d / "a"
        for k in ("frames", "strips"):
            (a / k).mkdir(parents=True, exist_ok=True)
        for i in ids:
            (a / "frames" / f"{i}.json").write_text(json.dumps({"id": i, "band": "r", "fwhm": 1.6, "own": False, "frames": [{"mjd": 60800.12341 + k, "n": 1} for k in range(n)]}))
            (a / "strips" / f"{i}.webp").write_bytes(b"RIFFxxxxWEBP")
        (a / "README.md").write_text("AUDIT PASS")
        return a

    def test_shards_follow_the_gallery(self):
        F = self.group()
        a = self.files([T.ID["sept_tns"], T.ID["new_none"], "771000000000008888"])          # one event has no strip, one strip has no event here
        self.assertTrue(AN.available(a))
        AN.add(F, FU.class_key, a)
        x = AN.shards(F, 7, 10000)
        self.assertEqual({k: list(v[AN.SHARD_KEY]) for k, v in x.items()}, {7: ["2025took"], 8: [T.ID["new_none"]]})      # a new shard for each level
        o = x[7][AN.SHARD_KEY]["2025took"]
        self.assertEqual((o["b"], o["t"][0], o["n"], o["w"], o["o"]), ("r", 60800.1234, [1] * 5, 1.6, 0))
        self.assertEqual({k: v["anim"] for k, v in F["by_row"].items()}, {"2025took": 0, T.ID["sept_dp2"]: None, T.ID["new_none"]: 1})
        m = FU.group_meta(F)
        self.assertEqual((m["n_anim"], m["anim0"]), (2, 10007))
        f = pd.DataFrame({"name": ["2025took", T.ID["sept_dp2"], T.ID["new_none"], "2025other"]})
        FU.apply_rows(F, f)
        self.assertEqual(f[AN.COLUMN].tolist(), [0, None, 1, None])
        GL.restrict(payload(F), {}, x)                                          # the group layer accepts them
        self.assertNotIn("g", o)
        (a / "gaps.json").write_text(json.dumps({T.ID["sept_tns"]: [[1.27, 10.62, 3.04]], "771000000000008888": [[1, 2, 3]]}))
        AN.add(F, FU.class_key, a)
        self.assertEqual([x.get("g") for _, _, x in F["anim"]], [[[1.3, 10.6, 3.0]], None])

    def test_too_few_nights(self):
        with self.assertRaises(SystemExit):
            AN.add(self.group(), FU.class_key, self.files([T.ID["sept_tns"]], n=3))
        F = self.group()
        AN.add(F, FU.class_key, self.files([T.ID["sept_tns"]], n=0))              # the templates only
        self.assertEqual((FU.group_meta(F)["n_anim"], F["anim"][0][2]["t"]), (0, []))


def payload(F):
    """A payload with every part the team layer has, made with the list F."""
    cols = ["name", *GL.EDP2_COLS, *D.SALT_COLS, *FU.NIGHT_COLS]
    f = pd.DataFrame([{c: (n if c == "name" else True if c == "edp2_salt_mi" else None) for c in cols} for n in ("2025took", "2025other")])
    x = pd.DataFrame([{**{c: None for c in cols}, "name": T.ID["sept_dp2"], "prefix": "DP2", "ra": 10.0, "dec": -40.0, "disc_mjd": 60800.0, "region": "WFD", "shard": 10000}])
    FU.apply_rows(F, f)
    FU.apply_rows(F, x)
    c = [k for k in f.columns if k != "name"]
    host = {k: None for k in H.OUT_COLS} | {"name": "2025other", "host_status": "associated", "host_z": 0.1, "host_zsrc": "Legacy Surveys DR10 spectroscopic", "host_fit": "qc_pass",
                                            "host_logm_p50": 10.4321, "host_2_logm_p50": 9.8765, "host_bands": "PS1.g", "host_notes": "v1 tier: PS1/Legacy best candidates agree; SED fitted at fixed host photo-z"}
    clean = lambda t: [[None if v is None or v != v else v for v in r] for r in t.itertuples(index=False, name=None)]      # noqa: E731
    return {"v": 1, "names": f["name"].tolist(), "cols": c, "rows": clean(f[c]), "sources": {"edp2_night": {"label": "x"}}, "notes": ["PROPRIETARY. Do not redistribute."],
            "match_radius_arcsec": 2.0, "extra": {"cols": list(x.columns), "rows": clean(x)}, "salt": {"n": 2, "mi621": 7, "nested": {"broad": 2}},
            "hosts": {"cols": H.OUT_COLS, "rows": [[{**host, "name": n}[k] for k in H.OUT_COLS] for n in ("2025other", "2025took", T.ID["sept_dp2"])]},
            "followup": FU.group_meta(F) if F["group"] else FU.meta(F)}


class Restrict(Group):
    def shards(self, F):
        return {0: {"2025took": {"edp2_night": F["lcs"][T.ID["sept_tns"]], "edp2_salt": F["models"][T.ID["sept_tns"]]}, "_stamps": {}}}, {0: {}}

    def test_values_of_the_other_list_do_not_get_in(self):
        T.write_export(self.d, self.team)
        team = FU.load(T.salt_fixture(), ["2025free", "2025took", "2025other"], self.d)
        txt = json.dumps(payload(team))
        self.assertTrue(all(s in txt for s in ("0.31234", "-1.777", "0.0777", "SURVEY X", "Ia (secure)")))      # the team payload has them
        F = self.group()
        p = GL.restrict(payload(F), *self.shards(F))
        txt = json.dumps(p)
        for s in ("0.3123", "-1.777", "0.0777", "SURVEY", "Ia (secure)", "typing fails", "MARK TEXT", "LABEL END", "P1a", "edp2_salt_mi", "mi621"):
            self.assertNotIn(s, txt)
        self.assertFalse(set(p["cols"]) & set(FU.GROUP_OUT) or set(p["extra"]["cols"]) & set(FU.GROUP_OUT))
        row = dict(zip(p["cols"], p["rows"][0]))
        self.assertEqual((row["edp2_fu"], row["edp2_fu_fit"], row["edp2_salt_z"], row["edp2_fu_specz"]), ("gold-ok", "free", 0.3, None))

    def test_host_fits_are_left_out(self):
        F = self.group()
        p = GL.restrict(payload(F), {}, {})
        h = dict(zip(p["hosts"]["cols"], p["hosts"]["rows"][0]))
        self.assertEqual((h["host_z"], h["host_fit"], h["host_logm_p50"], h["host_2_logm_p50"], h["host_bands"]), (0.1, None, None, None, None))
        self.assertEqual(h["host_notes"], "v1 tier: PS1/Legacy best candidates agree")

    def test_sample_events_have_the_host_of_the_list_only(self):
        """No row and no figure of the automatic host search for an event of the samples."""
        F = self.group()
        sh, x = self.shards(F)
        sh[0][H.SHARD_IMG_KEY] = {"2025took": "data:a", "2025other": "data:b"}
        x[0][H.SHARD_IMG_KEY] = {T.ID["sept_dp2"]: "data:c"}
        p = GL.restrict(payload(F), sh, x)
        self.assertEqual([r[p["hosts"]["cols"].index("name")] for r in p["hosts"]["rows"]], ["2025other"])
        self.assertEqual((sh[0][H.SHARD_IMG_KEY], H.SHARD_IMG_KEY in x[0]), ({"2025other": "data:b"}, False))
        row = dict(zip(p["cols"], p["rows"][0]))
        self.assertEqual((row["edp2_fu_hflag"], row["edp2_fu_hra"], row["edp2_fu_hcat"]), ("host", 10.0002, "LS-DR10"))

    def test_a_new_column_or_part_does_not_slip_in(self):
        F = self.group()
        p = payload(F)
        p["cols"] = [*p["cols"], "edp2_new_thing"]
        p["rows"] = [[*r, 1] for r in p["rows"]]
        self.assertNotIn("edp2_new_thing", GL.restrict(p, {}, {})["cols"])
        for bad in ({"more": 1}, {"sources": {"edp2_other": {}}}, {"followup": {**FU.group_meta(F), "n_other": 0}}, {"notes": ["a placeholder redshift"]}, {"host_photoz": {"cols": [], "rows": []}}):
            with self.assertRaises(SystemExit, msg=str(bad)[:40]):
                GL.restrict({**payload(F), **bad}, {}, {})
        with self.assertRaises(SystemExit):
            GL.restrict(payload(F), {0: {"2025took": {"edp2_other": {}}}}, {})
        t = payload(F)
        t["hosts"]["rows"][0][H.OUT_COLS.index("host_zsrc")] = "some other survey"
        with self.assertRaises(SystemExit):
            GL.restrict(t, {}, {})

    def test_every_team_column_is_decided(self):
        """A column of the team layer is either in the group layer or named as left out."""
        self.assertEqual(set(D.SALT_COLS) - GL.COLS, {"edp2_salt_mi"})
        self.assertEqual(set(FU.FU_COLS) - GL.COLS, set(FU.GROUP_OUT))
        self.assertTrue({EX.COLUMN, AN.COLUMN} <= GL.COLS and set(FU.FU_EXTRA) == {EX.COLUMN, AN.COLUMN})
        self.assertEqual(set(H.OUT_COLS) - GL.HOST_COLS, set(H.FIT_COLS) | {"host_fit", "host_2_fit"})


del T.Status, T.Placement, T.Columns, T.Refusals      # imported for its fixtures only

if __name__ == "__main__":
    unittest.main()
