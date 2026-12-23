#!/usr/bin/env python3
"""Tests for the key-stability rules of build/crypto_layer.py.

Needs the `cryptography` package (the build venv), so it is not part of the stdlib
pre-commit hook. Uses a throwaway password and a synthetic site in a temp dir; the
real TNSX_SITE_PASSWORD and EDP2 data are never touched.

    ~/.venvs/debass_py313/bin/python build/test_crypto_layer.py [-q]
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_public as CP  # noqa: E402
import crypto_layer as CL  # noqa: E402

PW = "throwaway test password, not a secret"
LC = lambda n: {"t": [60800.0 + k for k in range(n)], "b": ["r"] * n, "f": [1.5] * n,  # noqa: E731
                "e": [0.5] * n, "k": [0] * n, "l": [None] * n, "x": [""] * n}


class Layer(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.site, self.state = root / "site", root / "private" / "crypto_state.json"
        (self.site / "data" / "lc").mkdir(parents=True)
        (self.site / "data" / "catalog.js").write_text(
            'TNSX.onCatalog({"meta":{"mode":"public","sources":{}},"cols":["name"],"rows":[]});\n')
        for sh in range(3):
            (self.site / "data" / "lc" / f"{sh:03d}.js").write_text(f"TNSX.onShard({sh},{{}});\n")
        self.catalog = {"v": 1, "names": ["2025a", "2025b"], "cols": ["edp2_sep"], "rows": [[0.1], [None]],
                        "sources": {}, "notes": [], "match_radius_arcsec": 2.0}
        self.shards = {0: {"2025a": {"edp2_dia": LC(3)}}, 1: {"2025b": {"edp2_fp": LC(5)}}, 2: {}}
        self.seen = {}   # iv -> plaintext sha256, across every build in a test

    def tearDown(self):
        self.tmp.cleanup()

    @property
    def enc(self) -> Path:
        return self.site / "data" / "edp2"

    def build(self, password=PW, rotate=False):
        with contextlib.redirect_stdout(io.StringIO()):
            _, info = CL.write_layer(self.site / "data", password, self.catalog, self.shards, 3,
                                     {"700000000000000001"}, rotate=rotate, state_file=self.state)
        key = CL.derive_key(password, CP.parse_keyinfo((self.enc / "keyinfo.js").read_text())["salt"])
        for f in sorted(self.enc.glob("*.js")):
            if f.name != "keyinfo.js":
                name, iv, ct = CP.parse_enc(f.read_text())
                h = CL.sha256(CL.unseal(key, name, iv, ct))
                self.assertEqual(self.seen.setdefault(iv, h), h, "an IV was reused for a different plaintext")
        return info

    def files(self) -> dict[str, bytes]:
        return {f.name: f.read_bytes() for f in sorted(self.enc.iterdir())}

    def salt(self) -> str:
        return CP.parse_keyinfo((self.enc / "keyinfo.js").read_text())["salt_b64"]

    def test_no_change_rebuild_is_byte_identical(self):
        self.assertEqual(self.build()["key"], "new")
        before = self.files()
        info = self.build()
        self.assertEqual((info["key"], info["sealed"], info["reused"]), ("kept", 0, 4))
        self.assertEqual(self.files(), before)

    def test_changed_shard_rewrites_only_that_file_with_a_new_iv(self):
        self.build()
        before = self.files()
        self.shards[1] = {"2025b": {"edp2_fp": LC(6)}}
        info = self.build()
        self.assertEqual((info["key"], info["sealed"]), ("kept", 1))
        after = self.files()
        self.assertEqual([f for f in after if after[f] != before[f]], ["001.js"])
        self.assertNotEqual(CP.parse_enc(after["001.js"].decode())[1], CP.parse_enc(before["001.js"].decode())[1])

    def test_reverting_a_change_still_gets_a_fresh_iv(self):
        self.build()
        orig = self.files()["001.js"]
        self.shards[1] = {"2025b": {"edp2_fp": LC(6)}}
        self.build()
        self.shards[1] = {"2025b": {"edp2_fp": LC(5)}}
        self.build()
        self.assertNotEqual(self.files()["001.js"], orig)

    def test_password_change_rotates_everything(self):
        self.build()
        before, salt = self.files(), self.salt()
        info = self.build(password=PW + " v2")
        self.assertEqual((info["key"], info["reason"]), ("new", "password changed"))
        self.assertNotEqual(self.salt(), salt)
        self.assertTrue(all(self.files()[f] != before[f] for f in before))

    def test_rotate_flag_rotates_everything(self):
        self.build()
        before, salt = self.files(), self.salt()
        info = self.build(rotate=True)
        self.assertEqual(info["key"], "new")
        self.assertNotEqual(self.salt(), salt)
        self.assertTrue(all(self.files()[f] != before[f] for f in before))

    def test_lost_state_keeps_the_key_by_decrypting_the_existing_files(self):
        self.build()
        before = self.files()
        self.state.unlink()
        info = self.build()
        self.assertTrue(info["key"].startswith("kept") and info["sealed"] == 0)
        self.assertEqual(self.files(), before)

    def test_a_replaced_file_on_disk_is_re_encrypted(self):
        self.build()
        (self.enc / "002.js").write_text(CL.enc_js("lc-002", {"iv": CL.b64(os.urandom(12)), "ct": CL.b64(os.urandom(4112))}))
        info = self.build()
        self.assertEqual((info["key"], info["sealed"]), ("kept", 1))

    def test_failed_site_scan_restores_the_previous_layer(self):
        self.build()
        before = self.files()
        (self.site / "data" / "leak.txt").write_text("7" + "1" * 17)      # makes check_public fail
        self.shards[1] = {"2025b": {"edp2_fp": LC(7)}}
        with self.assertRaises(CL.LayerError), contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            CL.write_layer(self.site / "data", PW, self.catalog, self.shards, 3, set(), state_file=self.state)
        self.assertEqual(self.files(), before)
        (self.site / "data" / "leak.txt").unlink()
        self.assertEqual(self.build()["key"], "kept")

    def test_team_only_shards_round_trip(self):
        xs = {0: {"735000000000000001": {"edp2_night": LC(4), "edp2_salt": {"t0": 60900.0, "dt": 2.0, "m": {"r": [1, 2]}, "bl": {"r": 0.0}}}},
              1: {"735000000000000002": {"edp2_night": LC(2)}}}
        with contextlib.redirect_stdout(io.StringIO()):
            CL.write_layer(self.site / "data", PW, self.catalog, self.shards, 3, {"735000000000000001"},
                           state_file=self.state, xshards=xs)
        self.assertEqual(sorted(f.name for f in self.enc.glob("x*.js")), ["x000.js", "x001.js"])
        key = CL.derive_key(PW, CP.parse_keyinfo((self.enc / "keyinfo.js").read_text())["salt"])
        name, iv, ct = CP.parse_enc((self.enc / "x000.js").read_text())
        self.assertEqual(name, "lc-x000")
        import json
        self.assertEqual(json.loads(CL.unseal(key, name, iv, ct)), CL._roundtrip(xs[0]))
        self.assertNotIn(b"735000000000000001", (self.enc / "x000.js").read_bytes())
        with self.assertRaises(CL.LayerError):
            CL.write_layer(self.site / "data", PW, self.catalog, self.shards, 3, set(), state_file=self.state, xshards={1: {}})

    # ---- the group layer beside the team layer
    def build_group(self, password="another throwaway password", state=None):
        cat = {**self.catalog, "names": ["2025a"], "rows": [[0.1]]}
        with contextlib.redirect_stdout(io.StringIO()):
            return CL.write_layer(self.site / "data", password, cat, self.shards, 3, set(), layer=CL.GROUP,
                                  state_file=state or self.state.with_name("crypto_state_group.json"))[1]

    def test_two_layers_with_two_passwords(self):
        self.build()
        before = self.files()
        self.assertEqual(self.build_group()["key"], "new")
        self.assertEqual(self.files(), before)                                 # the team files are not touched
        g = self.site / "data" / "edp2g"
        gpw = "another throwaway password"
        self.assertEqual([CL.opens(d, pw, layer) for d, layer in ((self.enc, CL.TEAM), (g, CL.GROUP)) for pw in (PW, gpw, "wrong password")],
                         [True, False, False, False, True, False])
        self.assertFalse(CL.opens(self.enc, gpw, CL.GROUP) or CL.opens(g, PW, CL.TEAM))
        key = CL.derive_key(gpw, CP.parse_keyinfo((self.enc / "keyinfo.js").read_text())["salt"])
        for f in self.enc.glob("*.js"):                                        # not one team file opens with the group password
            if f.name != "keyinfo.js":
                for layer in CL.LAYERS:
                    with self.assertRaises(CL.InvalidTag):
                        CL.unseal(key, *CP.parse_enc(f.read_text()), layer)
        self.assertEqual((self.build_group()["key"], self.build()["key"]), ("kept", "kept"))      # both stable side by side
        self.assertEqual(self.files(), before)

    def test_common_sizes(self):
        """The shards of the two layers get the size of the larger one, and still hold the same data."""
        small, large = {0: {}, 1: {"a": 1}}, {0: {"b": "x" * 9000}, 1: {"a": 1}}
        n = CL.common_sizes(small, large, 2)
        self.assertEqual(n, {0: 3 * 4096, 1: 4096})
        for d in (small, large):
            for sh in (0, 1):
                p = CL.pad_json(d[sh], n[sh])
                self.assertEqual((len(p), json.loads(p)), (n[sh], d[sh]))

    def test_one_password_for_both_layers_is_refused(self):
        with self.assertRaises(CL.LayerError) as e:
            CL.check_distinct("Pass\u00e9 word long enough", "Passe\u0301 word long enough")      # the same after NFC
        self.assertNotIn("word long", str(e.exception))
        self.build()
        with self.assertRaises(CL.LayerError):
            self.build_group(password=PW)
        self.assertFalse((self.site / "data" / "edp2g").exists())

    def test_state_files_of_the_layers_differ(self):
        for site in (CL.C.SITE, self.site):
            self.assertNotEqual(CL.state_path(site), CL.state_path(site, CL.GROUP))
        self.assertEqual((CL.state_path(CL.C.SITE).name, CL.state_path(CL.C.SITE, CL.GROUP).name), ("crypto_state.json", "crypto_state_group.json"))

    def test_state_is_private(self):
        self.build()
        self.assertEqual(self.state.stat().st_mode & 0o777, 0o600)
        with self.assertRaises(CL.LayerError):
            CL.write_layer(self.site / "data", PW, self.catalog, self.shards, 3, set(),
                           state_file=CL.C.REPO / "cache" / "state.json")


if __name__ == "__main__":
    unittest.main()
