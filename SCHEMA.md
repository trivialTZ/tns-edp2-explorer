# Data contract

Two layers: normalized photometry written by the fetchers, and the static JS
data files that `build/assemble.py` writes for the site. Paths come from
`build/common.py`.

## Public vs private

Rubin DP2/EDP2 catalog data (DiaObject, DiaSource, ForcedSourceOnDiaObject,
match separations, diaObjectIds) is proprietary under the Rubin Data Policy
(RDO-13, DPOL-506 and DPOL-516). It is written in readable form only under
`PRIVATE` (`rubin_hackathon/reports/tns_edp2_explorer_private/`, outside this
repo) and appears only in the private build. The public site may carry it only
as the AES-GCM ciphertext of section 3, in `docs/data/edp2/`. Public sources are TNS, ZTF via
ALeRCE, public Rubin alerts via Fink, and `dp2.Visit` pointing metadata, which is
public in Rubin's tutorial-notebooks-data. Aggregate statistics from the
cross-match (recovery fractions, histograms) are derived data products and
may appear publicly. `build/check_public.py` enforces this on `docs/`.

## 1. Normalized photometry (fetcher output)

One parquet per fetcher, columns exactly `common.NORM_COLUMNS`, written with
`common.write_norm()`:

| column | type | meaning |
|---|---|---|
| name | string | TNS name without prefix (`2025abc`), the join key |
| source | string | key of `common.SOURCES` |
| mjd | float64 | MJD (TAI for LSST, as given for others) |
| band | string | filter label, see below |
| flux | float64 | nJy, AB zero point 31.4; NaN for pure upper limits |
| flux_err | float64 | nJy |
| kind | int8 | 0 detection, 1 forced photometry, 2 upper limit |
| lim_mag | float64 | limiting AB mag when kind == 2, else NaN |
| note | string | instrument/telescope, alert id, flags; "" if none |

Files:

| file | sources | writer |
|---|---|---|
| `cache/norm/ztf.parquet` | ztf, ztf_fp | `build/fetch_ztf.py` |
| `cache/norm/tns.parquet` | tns | `build/fetch_tns_phot.py` |
| `cache/norm/lsst_alert.parquet` | lsst_alert, lsst_alert_fp | `build/fetch_alerts.py` |
| `PRIVATE/norm/edp2.parquet` | edp2_dia, edp2_fp | `build/fetch_edp2.py` |
| `PRIVATE/norm/broken_scale.parquet` | points to leave out: flux scale broken at the object (`name, band, mjd`) | optional; `assemble.drop_broken` |

Side tables that feed catalog columns:

| file | columns |
|---|---|
| `cache/norm/lsst_alert_ids.parquet` | name, alert_id (string), sep_arcsec, broker |
| `PRIVATE/norm/edp2_objects.parquet` | name, diaObjectId (string), sep_arcsec, nDiaSources, n_fp, lead_days, time_consistent |

Every source keeps only epochs within `[disc_mjd - 150, disc_mjd + 400]` d
(`common.WINDOW_PRE_D`, `WINDOW_POST_D`), using the object's TNS discovery MJD.

Mag to flux: `flux = 10**((31.4 - mag)/2.5)`, `flux_err = flux*ln(10)/2.5*magerr`
(`common.mag_to_njy`). ZTF forced difference flux in DN with zero point
`magzpsci`: `nJy = DN * 10**((31.4 - magzpsci)/2.5)`.

### Band labels

- LSST (EDP2, alerts): `u g r i z y`
- ZTF: `ztf-g ztf-r ztf-i`
- TNS: `<filter>` or `<system>-<filter>` as TNS names it, e.g. `ATLAS-o`,
  `ATLAS-c`, `ZTF-g`, `PS1-w`, `GOTO-L`, `Clear`, `g`, `r`, `V`. The site
  colours bands by family: the last token after `-`, case-insensitive, is
  mapped as u g r i z y o c w L V B R I Clear, and anything else is grey.

## 2. Site data files (assemble output)

All data is loaded through `<script>` tags that call a global `TNSX` object,
so the same site works on GitHub Pages and when opened from disk
(`file://`, private build). `docs/app.js` must define these callbacks before
it inserts any data script.

```
docs/data/catalog.js   TNSX.onCatalog({meta, cols, rows})
docs/data/visits.js    TNSX.onVisits({cols:["mjd","band","ra","dec"], rows:[[...], ...]})
docs/data/lc/NNN.js    TNSX.onShard(NNN, {"2025abc": {"ztf": LC, "tns": LC, ...}, ...})
docs/data/spec/NNN.js  TNSX.onSpec(NNN, {"2025abc": [SPEC, ...], ...})   only shards that hold spectra
docs/data/clf/NNN.js   TNSX.onClf(NNN, {"2025abc": [TRACK, ...], ...})   only shards that hold classifier output
docs/data/stamps/<name>.webp                  Rubin alert cutouts: science | template | difference, 3 x 120 px
docs/data/download/    catalog.csv, photometry.csv.gz, classifiers.csv.gz, MANIFEST.json   (plain files for scripts)
```

The private build adds `data/dp2stamps/<name>.webp` (DP2 deep-coadd colour stamps, 160 px, 40″). They
never go to `docs/`; the public site carries them only inside the encrypted shards (`_stamps`, section 3).

`NNN` is zero-padded to 3 digits; object `i` in catalog order lives in shard
`i // 100` (catalog column `shard`). `TNSX.onShard` data is not used until any
matching encrypted shard (section 3) has been merged into it.

LC (columnar, one per source per object; arrays have equal length):

```
{"t": [mjd...], "b": [band...], "f": [nJy or null], "e": [nJy or null],
 "k": [0|1|2...], "l": [limit mag or null], "x": [note...]}
```

SPEC (one public TNS spectrum, build/fetch_tns_spectra.py; flux divided by its median and
resampled onto a uniform wavelength grid of at most 1,200 bins, never finer than the native one):

```
{"t": mjd, "tel": str, "inst": str, "grp": str, "url": original TNS file,
 "w0": first bin centre (Angstrom, observed frame), "dw": bin width (Angstrom), "f": [flux or null]}
```

TRACK (build/classifiers.py, via assemble.py `classifier_shards`): one survey object ID (a ZTF oid or a
Rubin alert diaObjectId). Arrays are indexed by detection number n (index n-1, n <= 20); `b` is `det`
when n counts positive detections (metaDEBASS scored the ID) or `alert` when it counts every Rubin alert
(no positive detection, so broker outputs only):

```
{"id": str, "sv": "LSST"|"ZTF", "b": "det"|"alert", "ins": bool (in metaDEBASS training/calibration),
 "t": [mjd or null], "x": {classifier: [[call, score] or null, ...]}, "lab": {classifier: label},
 "cats": [CATS class code or null],          // Fink CATS: 11 SN-like, 12 Fast, 13 Long, 21 Periodic, 22 Non-periodic
 "mdb": {"sn": [P(supernova)], "ia": [P(SN Ia)]},   // metaDEBASS fusion v13f confidences; "ia" for ZTF only
 "q": {classifier: [metaDEBASS trust in that call or null]}}   // empty in this release (trust not yet calibrated for this catalogue)
```

metaDEBASS is a meta-layer, not a classifier: it has no call here, only calibrated confidences (used
for follow-up ranking) and trust in broker calls. It is not graded in the scorecard.

Calls: `I` SN Ia, `S` SN other than Ia, `N` SN (subtype not given), `O` not a supernova, `n` not Ia
(EarlySNIa below 0.5). `lab` holds the label of classifiers whose output is fixed (stamp classifiers,
Sherlock context) or object-level (ALeRCE lightcurve classifiers, shown at the last detection only).

Download files (`data/download/`, all public, rebuilt with the site): `catalog.csv` (one row per object),
`photometry.csv.gz` (every public point: name, source, mjd, band, flux_njy, flux_err_njy, kind, lim_mag,
note), `classifiers.csv.gz` (TRACK rows in long form) and `MANIFEST.json` (version, per-file rows,
bytes, SHA-256 and column descriptions). check_public.py allows only these names there, decompresses the
.gz files and scans them like every other data file.

`catalog.meta`:

```
{"mode": "public"|"private", "built": ISO timestamp, "n_objects": int,
 "window": {"mjd_start": 60790.117, "mjd_end": 61047.155},
 "sources": {key: {"label", "desc", "survey", "n_objects", "n_points"}},  // only sources present
 "stats": {...aggregate cross-match numbers, from summary.json...},
 "notes": [strings shown on the About page],
 "team_access": true,   // only when the build ships the encrypted layer, data/edp2/
 "regions": ["WFD", DDF field names...],
 "spectra": {"n_objects", "n_spectra"},
 "debass": {"n", "statuses", "updated"},
 "hosts": {"n_rows", "n_images", "fits_withheld", "validation"?},   // only when host products exist
 "lead": {"alert_start_mjd", "counts": {rubin, earlier, later, none, pre}, "median_earlier_days"},
 "stamps": {"alert": int, "dp2": int (private)},
 "cite": {"site", "repo", "doi" (null until a Zenodo DOI exists)},
 "classifiers": {"checkpoints": [3,5,10], "experts": [{key,label,sub,surveys,kind,timing,ref}],
                 "surveys": {sv: {classifier: {"sn"|"ia": {"3"|"5"|"10"|"latest": {n, k, ci, base, n_pos}}}}},
                 "n_typed", "n_objects", "n_in_sample"},
 "download": {file: {"rows", "bytes", "columns": {col: description}}}}
```

`catalog.hosts` (optional): a sparse host-galaxy table, `{"cols": ["name", "host_*"...], "rows": [[...], ...]}`,
one row per object that has a public host row (see "Host galaxies" below). The site
merges it into catalogue columns at load (null where an object has none).

`catalog.cols` and `rows`: one row per object, in catalog order. Public columns:

| col | meaning |
|---|---|
| name | `2025abc` |
| prefix | `SN` or `AT` |
| ra, dec | deg (TNS) |
| type | TNS type or null |
| z | TNS redshift or null |
| group | TNS reporting group |
| disc_mjd, disc_mag, disc_filter | TNS discovery |
| internal | TNS internal names, comma separated |
| n_visits | dp2.Visit centres within 2.1 deg, any time |
| n_visits_active | same, within [disc-30, disc+100] d |
| n_<source> | number of measurements (kind 0 or 1; limits excluded) per public source (0 if none) |
| t0_<source>, t1_<source> | first and last MJD per public source (null if none) |
| alert_ids | Rubin alert-stream diaObjectIds (via Fink LSST), comma separated ("" if none); searchable by exact value or a prefix of 6+ digits, and `#/object/<id>` resolves them |
| n_spec | number of TNS-reported spectra (0 if none) |
| n_spec_plot | number of those in data/spec/ (public, file parsed) |
| spec_types | TNS spectra as "date instrument (group)", semicolon separated ("" if none); TNS gives no per-spectrum class, the object class is `type` |
| region | `WFD`, or the LSST Deep Drilling Field (`COSMOS`, `ECDFS`, `EDFS`, `ELAIS-S1`, `XMM-LSS`) when a dp2.Visit aimed within 1 deg of that field's centre (common.DDF_FIELDS) has its centre within 1.75 deg of the object. dp2.Visit has no survey-programme column, so `WFD` also holds commissioning science-validation fields |
| debass | `FINISHED` or `YES` from the DEBASS sheet's `Following?` column (build/fetch_debass.py; TNS name, else position <= 2"), null otherwise |
| rubin_first | `rubin` (TNS discovery made in Rubin data: Rubin group, an LSST internal name, or discovery within 0.01 d of the first positive Rubin alert), `earlier` / `later` (first positive Rubin alert detection more than 0.01 d before / after TNS discovery), `none` (discovered while the public alert stream ran, no positive alert detection), `pre` (discovered before the alert stream) |
| lead_alert | TNS discovery MJD − first positive Rubin alert detection MJD, days (> 0: Rubin earlier); null for `pre` |
| stamp | `band|mjd|snr|neg` of the Rubin alert whose cutouts are in `data/stamps/<name>.webp` (highest-S/N positive detection, else the strongest negative one, `neg` = 1), null if none |
| mdb_psn, mdb_pia, mdb_ndet, mdb_sv, mdb_ins | metaDEBASS fusion v13f calibrated P(supernova) and P(SN Ia) (ZTF only) at its latest scored detection, that detection number, the survey of the scored ID, and whether that ID was in metaDEBASS training/calibration; null if not scored. No class call: metaDEBASS is a meta-layer |
| clf_n | number of broker classifiers with output for any of the object's IDs |
| shard | lightcurve shard index |

Private builds add `n_edp2_dia, n_edp2_fp, t0_edp2_dia, t1_edp2_dia,
edp2_id, edp2_sep, edp2_ndia, edp2_lead, edp2_tc, edp2_coadd, edp2_coadd_bands, edp2_stamp` (the unlocked
public site adds the same columns from section 3). `edp2_coadd` is true when the TNS position lies
inside a dp2.CoaddPatches patch polygon and `edp2_coadd_bands` lists that patch's ObsCore
deep_coadd bands in ugrizy order (build/fetch_edp2_coadd.py). `edp2_stamp` lists the bands of the
DP2 deep-coadd stamp (build/fetch_edp2_stamps.py; bluest to reddest mapped to B, G, R). `edp2_id` is the DP2 catalogue
diaObjectId, a different ID space from `alert_ids`. IDs are always strings:
~1e17 integers do not survive float64 or JS Number.

### Host galaxies

From the independent host pipeline (`common.HOSTS_DIR`, read by `build/hosts.py`);
diagnostic only. Since 2026-09-28 the association is the v2 candidate posterior
(`host_candidates_v2.py` in the host run): every candidate galaxy gets a probability
P proportional to its model surface brightness at the SN position (Tractor Sérsic
profile, or a circular exponential for PS1-only sources; 20% of it in a 3 × r_e
exponential for extended disks), times the star/galaxy prior and, when both exist, a
redshift-consistency term, with a hostless term for an uncatalogued host
(mu_0 = 29.5 mag/arcsec^2). P is a heuristic, not calibrated. Columns of the `hosts` table:

| col | meaning |
|---|---|
| host_status | `associated` (leading P >= 0.5), `ambiguous` (two or more candidates, none at 0.5), `no-host` (hostless term wins) or `failed` (not searched) |
| host_conf | `high` (P >= 0.9), `medium` (0.7-0.9), `low` (0.5-0.7), `split` (< 0.5), `none` (hostless favoured) |
| host_p, host_pnone | P of the leading candidate; P(hostless) |
| host_tier | the tier of the v1 fail-closed ranking (kept for reference) |
| host_id, host_cat, host_xid | leading candidate (`LS:<release>:<brick>:<objid>` in `LS_DR10`, or `PS1:<objID>` in `PS1_DR2`) and its PS1 counterpart when merged |
| host_ra, host_dec | host position (deg) |
| host_sep, host_dlr, host_ddlr | separation (arcsec); directional light radius (arcsec): the half-light radius along the SN direction (elliptical for Tractor shapes); d_DLR = separation / DLR |
| host_morph, host_mag, host_magband | Tractor type (`EXP`, `DEV`, `SER`, `REX`, `PSF`) or `PS1`; AB magnitude and its band (the one used for P) |
| host_catz, host_catztype | the candidate's LS DR10 catalogue redshift (`spec` or `photo`) |
| host_z, host_ztype, host_zsrc, host_zcat | fitted (fixed) redshift, `spec`/`photo`, its source, host catalogue spec-z |
| host_nbands, host_bands, host_phot, host_arm | photometry used in the fit |
| host_fit | fit status: `qc_pass`, `qc_fail` (values withheld), `pending`, `not_attempted_*` (`_low_probability`: P < 0.2), ... |
| host_{logm,logsfr,logssfr,age,av}_{p16,p50,p84} | Bagpipes posterior quantiles (qc_pass only) |
| host_2_* | the second candidate when its P >= 0.1: `id, cat, ra, dec, sep, dlr, ddlr, p, morph, mag, catz, catztype`, its fit (`fit, z, ztype, zsrc, arm, bands`, fitted when P >= 0.2 and the leading host is not `high`) and posteriors `host_2_{logm,...}_{p16,p50,p84}` |
| host_cands | up to 4 candidates, `[[id, cat, ra, dec, sep, ddlr, p, morph, r_e, q, pa], ...]` (`cat` = `legacy`/`ps1`, r_e in arcsec, q = b/a, pa in deg E of N) |
| host_notes | pipeline notes, minus the boilerplate and the tier |
| host_imgsrc | the imaging behind the figure (Legacy Surveys DR10, Pan-STARRS1 or DSS2) |
| host_img | `"file"`: `data/hosts/<name>.webp`; `"shard"`: a data URI in the encrypted shard; null: none |

`meta.hosts.validation` (when present): `{"n", "lead", "top2"}`, the fraction of the shown
objects whose TNS report names a host galaxy with a position (a coordinate designation, or a
name resolved with CDS Sesame) for which that galaxy is the leading candidate / in the top two.

Public rows are only those with `in_snia_list` that this site shows as TNS-typed
`SN Ia*`; `in_good_edp2_list` is never written. While any public row's fit is
pending (leading or second host), public rows show `host_fit`/`host_2_fit = "pending"` with the fit columns null (their
real values are in the encrypted `hosts` table). `data/hosts/` holds only
`<name>.webp` files for public rows with `host_img == "file"`.

### Candidate-galaxy redshift audit

`data/host_photoz.js` calls `TNSX.onHostPhotoz` with a strict aggregate-only
schema: version, release label, completion status, final manifest SHA-256,
whitelisted counts, validation metrics and limited training-lineage declarations.
It contains no object rows, IDs, fluxes, PDFs, local paths or credentials.
`build/host_photoz_schema.py` is authoritative; `check_public.py` rejects any
additional public field or unsupported independence declaration.

The encrypted catalogue may contain `host_photoz: {cols, rows}`. Its exact
columns are defined by `TEAM_COLS` in that module. It stores selected candidate
identity, spectroscopy and catalog photo-z status, plus source-separated SED
diagnostics. `sed_adopted_as_hostz` and `science_usable` must remain false.
The v9 diagnostics include source-separated 68%/95% profile intervals,
likelihood temperature, calibration availability, fresh source-validation
status and review flags. Expanded Legacy intervals have separate fields and
a development-support flag; they never replace the original catalog point z.
Three optional JSON-text fields retain whitelisted supplemental survey fits,
photometry-query outcomes and published catalog references inside the encrypted
table only. Raw photometry, local paths and extra source IDs are excluded;
their compact disclosures remain diagnostic and unadopted.
The new page shows SED values only in a diagnostic disclosure, preserving old
catalog photo-z measurements and separating galaxy redshift from host identity.
Nothing is added to the old `hosts` table or the bulk public downloads.
Public count aliases are explicit. An unknown `n_*` count key fails the export
instead of silently disappearing; other private metadata is excluded.

## 3. Encrypted EDP2 layer (team access)

Written by `build/assemble.py --mode public --encrypt-edp2` through
`build/crypto_layer.py` and read by `docs/team.js`. Nothing else may sit in
`docs/data/edp2/`, and `build/check_public.py` enforces these exact shapes
(base64 fields only):

```
docs/data/edp2/keyinfo.js   TNSX.onKeyInfo({"v":1,"kdf":"PBKDF2-SHA256","iter":600000,"salt":B64,"check":{"iv":B64,"ct":B64}});
docs/data/edp2/catalog.js   TNSX.onEnc("catalog",{"iv":B64,"ct":B64});
docs/data/edp2/NNN.js       TNSX.onEnc("lc-NNN",{"iv":B64,"ct":B64});   one per data/lc/NNN.js, empty shards included
docs/data/edp2/xNNN.js      TNSX.onEnc("lc-xNNN",{"iv":B64,"ct":B64});  team-only rows (x000 ... without gaps), optional
```

Crypto:

- key = PBKDF2-HMAC-SHA256(password, salt, iter, 32 bytes). The password is
  `TNSX_SITE_PASSWORD` from the rubin_hackathon `.env`, trimmed, Unicode NFC,
  UTF-8. `salt` is 16 random bytes (see "Key lifetime and rotation"); `iter` is
  at least 600,000.
- Each blob is AES-256-GCM with a random 12-byte `iv` that is never used for a
  second plaintext under the same key. `ct` is the ciphertext
  with the 16-byte tag appended (the WebCrypto layout). The additional data is
  the ASCII string `tnsx-edp2/v1/<name>`, with `name` being `check`, `catalog`
  or `lc-NNN`, so a blob cannot be passed off under another name.
- The `check` plaintext is the constant `tnsx-edp2 key check v1`; decrypting it
  verifies a password quickly.
- Every other plaintext is UTF-8 JSON followed by spaces up to a multiple of
  4096 bytes.

Key lifetime and rotation:

- While the password still opens the existing `keyinfo.js` check blob, a build
  keeps that salt, key and `keyinfo.js`. A file whose padded plaintext is
  unchanged keeps its existing bytes (same `iv` and `ct`), so a no-change
  rebuild leaves `docs/data/edp2/` byte-identical, which the build checks
  before it finishes. A changed plaintext is sealed again with a new random
  `iv` that is not in the key's used-IV list.
- A new password, or `assemble.py --rotate`, draws a new salt and re-encrypts
  every file. Stored browser keys then no longer match `keyinfo.salt` and are
  forgotten.
- Build state lives outside the repo in `PRIVATE/crypto_state.json` (mode
  600): `{"v":1, "salt", "iter", "files": {file: {"sha256": padded-plaintext
  hash, "file_sha256": ciphertext-file hash}}, "ivs": [every IV used under
  the key]}`. A file is reused only when both hashes match. If the state is
  missing or its salt differs from `keyinfo.js`, the build decrypts the
  existing files to rebuild the manifest. Builds to another `--out` keep a
  separate `crypto_state.<hash>.json`.

Plaintexts (no timestamps, so unchanged data gives an unchanged plaintext):

```
catalog  {"v":1,
          "names":[name, ...],                     // public catalogue order
          "cols":["edp2_id","edp2_sep","edp2_ndia","edp2_lead","edp2_tc",
                  "n_edp2_dia","t0_edp2_dia","t1_edp2_dia","n_edp2_fp",...],
          "rows":[[...], ...],                     // one per name, aligned with names
          "sources":{"edp2_dia":{label,desc,survey,n_objects,n_points}, "edp2_fp":{...}},
          "notes":[private-build About notes], "match_radius_arcsec":2.0,
          "hosts":{"cols":[...], "rows":[...]},   // optional: encrypted-only host rows, plus the
                                                  // full values of public rows while fits are withheld
          "extra":{"cols":["name","prefix","ra","dec","disc_mjd","region","shard","edp2_id",...],
                   "rows":[[...], ...]},          // optional: rows with no public row (DP2 SALT list below)
          "salt":{n, tiers, nested, in_catalogue, dp2_only, tns_outside, new_fits, mi621, hosts, xshard_base},
          "followup":{n, levels, classes, by_cls, by_level, n_samples, by_status, n_hubble, n_hubble_public, by_old, by_origin, by_fit,
                      by_img, n_new, n_specz, n_zalt, n_on_tns, n_new_tns, n_new_rows, n_with_fit, gallery, n_tmpl, n_anim, anim0, texts, s_pass, s_sp_pass,
                      source, date, ... (all keys: dp2_followup.meta)}}   // optional: sample list below
lc-NNN   {"2025abc": {"edp2_dia": LC, "edp2_fp": LC}, ...,  // LC as in section 2; {} if none
          "_hosts": {"2025xyz": "data:image/webp;base64,..."},   // optional: figures of encrypted-only host rows
          "_stamps": {"2025abc": "data:image/webp;base64,..."}}  // optional: DP2 deep-coadd stamps (edp2_stamp)
lc-xNNN  the same shape for the team-only rows of catalogue shard 10000 + NNN
```

### DP2 SALT candidates (team only)

`build/dp2_salt.py` adds the SALT-pass candidates of the whole-DP2 supernova search
(`recall_salt_completion_v1_20260928` on NERSC; export in `PRIVATE/dp2_salt/`): 2,857 broad
⊇ 2,316 good ⊇ 564 strict. These are SALT3 fit-quality tiers, not classifications. All of it is
DP2-derived, so it exists only in this encrypted layer and in the private build.

- A candidate within 2" of a TNS object in the catalogue puts its values on that row (one
  candidate per row, the higher tier first). The others are `extra` rows: `name` = the DP2
  diaObjectId (a string), `prefix` = `DP2`, `disc_mjd` = the first nightly forced point with
  S/N >= 5 (list events with a fit: of the points the fit uses, from 20 rest-frame days before its peak on), `shard` = 10000 + k (docs/app.js `K.XSHARD_BASE`), lightcurves in `xNNN.js` (the
  private build writes `data/lc/xNNN.js` with `TNSX.onShard(10000 + NNN, ...)`).
- Columns: `edp2_salt` (tightest tier: `strict`, `good`, `broad`), `edp2_salt_id` (the fitted
  diaObjectId), `edp2_salt_{z,zerr,t0,t0err,x1,x1err,c,cerr,x0,rchi2,dof}`, `edp2_salt_nsig5`
  (nights with S/N >= 5), `edp2_salt_nights`, `edp2_salt_new` (passed only after the completion
  run fitted it), `edp2_salt_mi` (in Mi's 621 list), `edp2_salt_iac` / `edp2_salt_dmu` (Hubble
  residual at its own z and Δμ > -0.6; information only), `edp2_salt_alt`, `edp2_salt_mwebv`, and
  for extra rows `edp2_salt_tns{,sep,type}` (a TNS object within 2" that is not in the catalogue).
- Shard entries: `edp2_night` (extra rows: the nightly inverse-variance points the fit used, an
  LC with kind 1 and note `n=<visits>`) and `edp2_salt` = `{"t0", "dt", "m": {band: [nJy]},
  "bl": {band: nJy}}`, the SALT3 model plus its fitted per-band baseline on the grid t0 + k dt.
- Hosts: the DP2 run of the host pipeline (`HOSTS_DP2`), for rows the TNS run does not cover;
  the SALT z is never used to choose a host.

### DP2 supernova samples (team only)

`build/dp2_followup.py` adds the Type Ia supernova samples from the whole DP2 release
(the export in `PRIVATE/dp2_samples_v5/`, written to its `CONTRACT.md`; another directory can be named with
`TNSX_FOLLOWUP_DIR`). Since 2026-12-22 this is the sample list, version 5; it replaced the follow-up priorities of
2026-12-18 (classes P1a to Nhold, kept in `edp2_fu_old`). The samples are not classifications. The
layer is used only when the five files (`list`, `lc`, `model`, `overlap` parquet, `meta.json`) are there
and the export's `README.md` reports a passed audit; otherwise the build is exactly as without it. It
refuses untranslated text, `diaObjectId`s that are not 15-20-digit strings, unknown classes, origins or
fits, a mark that disagrees with the label in `specz_src`, and a `meta.json`
whose counts disagree with the list.

- Placement: an event of the September list keeps that candidate's row. A new event goes on the TNS row
  `overlap.parquet` names when no other candidate holds it, else on a new `extra` row (`prefix` `DP2`,
  ordered by diaObjectId after the September rows, in the same `xNNN` scheme; earlier shards keep their
  rows). Rows of the September list that are not on the sample list are unchanged.
- Columns (all rows of the list; null elsewhere): `edp2_fu` (class = `level-status` for gold, gold_R and wide, else
  the level: `gold-ok` ... `wide-hold`, `supplement`, `unselected`), `edp2_fu_lvl`, `edp2_fu_st` (ok, look, hold),
  `edp2_fu_hub` (Hubble set: gold, not on hold, spectroscopic host redshift), `edp2_fu_old` (class on the December 18 list),
  `edp2_fu_orig` (how it was found, as text), `edp2_fu_nid`,
  `edp2_fu_id` (diaObjectId), `edp2_fu_fit` (`free`, or `specz` = redshift fixed at the spectroscopic z; null = no fit),
  `edp2_fu_zfree` (redshift of the free fit), `edp2_fu_zalt` (another redshift that fits about as well or better),
  `edp2_fu_s` / `edp2_fu_ssp` (typing score at free z, passes above 2.79; at the spectroscopic z, passes above 6.38),
  `edp2_fu_cc` (best core-collapse alternative), `edp2_fu_img` (clean, nuclear, inconclusive, artifact), `edp2_fu_specz`,
  `edp2_fu_szsrc` (label of its source), `edp2_fu_szmark` (text on its use, shown wherever the redshift is; null for most), `edp2_fu_sztier` (S1, S2, SN), `edp2_fu_pz`, `_pzlo`, `_pzhi`, `_pzsrc`, `_pzq` (host
  photo-z, 68% range, source, quality: `screened` or `poor or not screened`), `edp2_fu_pre` (days with signal before peak: 0, 1, 2+), `edp2_fu_fail` (first gold rule not
  met), `edp2_fu_why` (reasons of the status), `edp2_fu_note`, `edp2_fu_nochk` (checks not made), `edp2_fu_recheck` and
  `edp2_fu_flags` (failed check and minor flags of the December 18 list), `edp2_fu_snr` (highest S/N near peak),
  `edp2_fu_sptype` (type from a spectrum; its text is `followup.texts.sptype_note`),
  `edp2_fu_hflag` (`host` or `no host found`), `_hra`, `_hdec`, `_hcat`, `_hconf`, `_hnote`, `_hr`, `_hrsrc` (host of the list: position, catalogue, confidence,
  note, r magnitude and its source), `edp2_fu_tides` (tier among the TiDES additions), `edp2_fu_dmuerr` (error of `edp2_salt_dmu`), `edp2_fu_mb`, `_mberr`,
  `edp2_fu_tmpl` (bands with a template without supernova light, e.g. `gri`; `build/dp2_extras.py`).
- For list rows the SALT columns `edp2_salt_{z,zerr,t0,t0err,x1,x1err,c,cerr,x0,rchi2,dof,nights,nsig5,
  dmu,iac,mwebv}` hold the list's fit (all null when `edp2_fu_fit` is null); `edp2_salt` stays the
  September tier (null for new events), `edp2_salt_alt` and `edp2_salt_iac` are null. For these rows `nights` = nightly points in the fit, `nsig5` = those
  more than 5 sigma above the zero level, `dmu` = distance residual from the median of Gold; more than 0.5 mag and 3 sigma gives the status look.
- Shard entries for list rows (TNS rows too): `edp2_night` = the nightly points that fit took as input,
  with note `n=<visits>; not used by the fit (outlier clip)` where its clip dropped the point, and
  `edp2_salt` = that fit's model (absent when there is no fit). Its `bl` is the zero level of the fit per band, `ble`
  the 1-sigma error where the fit has one (fits at a fixed redshift), and `pre` the nights before the supernova.
- Zero-level table (events of the three samples, `docs/object.js` `zeroRows`): zero level, its share of the highest model
  flux of the band, nightly points the fit used, and how many of them come before the supernova. "Before" = earlier than
  20 rest-frame days before peak, `mjd < t0 - 20 (1 + z)` with t0 and z of the shown fit; the SALT3 model is zero there.
  With none, the zero level rests on the fit alone. A negative value means supernova light in the DP2 template.
- Templates without supernova light (`build/dp2_extras.py`; input `PRIVATE/dp2_templates/` or `TNSX_TEMPLATES_DIR`, used
  only with a passed audit): shard key `_templates`, `{row name: {band: {im, n, w, f, e, s}}}`. `im` = DP2 template, own
  template and DP2 minus own side by side (30", WebP data URI), all at the common PSF of FWHM `s` [arcsec] and with one
  stretch; `n` = DP2 visits before the supernova in the own template, `w` = weight of the heaviest one; `f`, `e` =
  supernova light left in the DP2 template and its error [nJy].
  Further folders in the same format can follow (`TNSX_TEMPLATES_MORE`, default the batch in the campaign folder); each is
  used once its audit has passed.
- Animations (`build/dp2_anim.py`, `docs/anim.js`; input `PRIVATE/dp2_anim/` or `TNSX_ANIM_DIR`): extra shards after the
  gallery's, 24 events each in gallery order, with one key `_anim`: `{row name: {im, b, t, n, w, o}}`. `im` = WebP strip of
  120 px squares (0.2", north up; one grid, PSF width `w` [arcsec] and stretch): the DP2 template of band `b`, one square
  per night `t` [MJD] with `n` visits, and with `o` = 1 the template without supernova light. Only real nights; `t` is empty
  when fewer than four were good. Both layers have the same images; the days from peak are computed in the browser from the
  fit the layer shows. Column `edp2_fu_anim` counts these shards from 0, `followup.anim0` is the shard number of the first,
  `followup.n_anim` the number of animated events. The GIF of an object page is made in the browser (`docs/gif.js`).
- Host of a sample event: the page shows the host of the list and nothing else as its host. The automatic search (`hosts`) may hold another galaxy; the team layer
  shows it below, closed and labelled, the group layer does not have it (rows of the public table are hidden in the browser).
- Wording: the sample section of About, class and tier labels and the texts on marked redshifts come with the export (`texts.json`) as `followup.texts`; the public
  code has none of them. `label_end` in that file is the ending of source labels that need a mark, and stays in the build.
- A TNS name of a list event with a row of its own is in `edp2_salt_tns`, in the search, and as an address (`#/object/<TNS name>`).
- Home gallery (`build/dp2_followup.py` `gallery_shards`, `docs/samples.js`): extra shards after the last one that
  holds rows carry no objects but one key, `_gallery`: `{row name: {t0, dt, p, m, im}}`. `t0` = MJD of the first
  model night, `m` = `{band: [model flux every dt days]}`, `p` = `{band: [[days after t0, flux, error, used 1|0]]}`
  for nights within 15 d of the model, both in nJy with the fit's per-band baseline removed and rounded to 2-3
  significant digits; `im` = the DP2 stamp as a WebP data URI. `followup.gallery` = `{level: [shard numbers]}`
  (10000 + NNN). A row without a fit has only `im`.
- Source labels: object pages show a redshift with the label of its source and any condition on its use.
- URL parameters (Explore): `fu=<class>` (repeatable; `fu=__none__` = not on the list), `fuhub=1|0`, `futmpl=1|0`,
  `fuold=<December 18 class|new>`, `fuorig=<origin>`, `fus=<lo>..<hi>` (typing score), `sort=edp2_fu` (gold first) and `sort=edp2_fu_s`.

### The group layer (`data/edp2g/`)

`assemble.py --mode public --encrypt-edp2 --encrypt-group` also writes a second, reduced layer for a wider group of
Rubin data-rights holders (`build/group_layer.py`). It has the same files and shapes as `data/edp2/` and the same
site address and unlock button; the password decides which layer opens. It holds DP2 data and published data.

- Crypto: password `TNSX_GROUP_PASSWORD` from the same `.env`, additional data `tnsx-edp2g/v1/<name>`, build state
  `PRIVATE/crypto_state_group.json`, `--rotate-group` for a new key. The build refuses one password for both layers and
  checks that the password of one does not open the other. `check_public.py` applies the rules of `data/edp2/` to the
  folder and refuses a salt or a file that both folders share. Without `--encrypt-group` the folder is deleted.
- Samples: an export of its own, `PRIVATE/dp2_samples_v5_group/` (or `TNSX_FOLLOWUP_GROUP_DIR`), with its own fits, light
  curves, status and counts. `TNSX_GROUP_LEVELS` (default `gold,gold_R,wide`) chooses the samples; the others leave no
  trace, and the front end adapts its texts to one sample. Other rows carry no sample information. Columns:
  `dp2_followup.GROUP_COLS`; counts: `dp2_followup.GROUP_META_OUT`.
- Hosts of encrypted-only rows: identification, photometry and published redshifts, no SED fits. Sample events have
  no row and no figure here. There is no `host_photoz`, and the menu item Host redshifts is hidden. September list: without `edp2_salt_mi`.
- `group_layer.restrict()` works from lists of what is allowed, so a new column of the team layer stays out until it is
  added there. It stops the build on unknown sources and on wording that matches `PRIVATE/dp2_samples_v5_group/refused_words.txt`.
- File sizes: the shard of a public shard number is padded to the same size in both layers (`crypto_layer.common_sizes`; `check_public.py` refuses a difference).
- Public catalogue: `meta.group_access` = true makes the dialog try both layers. After unlocking, `meta.group` = true.
  The front end otherwise follows the data: a filter, fact or sentence whose column or count is missing is not shown.

The site merges the encrypted `hosts` rows into the host columns by name. Rows
that only the encrypted table has are marked "team access" on their cards.

Browser side: the derived key's raw bytes are stored with the salt as
`{"v":1,"salt":B64,"key":B64}` (plus `"layer":"edp2g"` for a group key) under `tnsx-team-key` in `sessionStorage`
(default) or `localStorage` ("Remember on this device"). At boot, a stored key
whose salt equals `keyinfo.salt` must decrypt the check blob and `catalog`
before the catalogue is initialised. The columns are then merged by name,
sources are merged with EDP2 first, `meta.notes` is replaced and `meta.mode`
becomes `"private"` (plus `meta.team = true`). Each shard load also decrypts
`data/edp2/NNN.js` and adds its sources to the shard's objects. Any failure
forgets the key and falls back to the public site.
