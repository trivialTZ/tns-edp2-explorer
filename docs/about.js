/* TNS x EDP2 Explorer — About (editorial long-form page). */
(function () {
  'use strict';
  var X = window.TNSXApp, S = X.S, U = X.U, K = X.K;
  var esc = U.esc;

  function fmtStat(v) {
    if (v === true) return 'yes';
    if (v === false) return 'no';
    if (v == null) return '—';
    if (typeof v === 'number') return Number.isInteger(v) ? U.fint(v) : Math.abs(v) < 1 ? v.toFixed(3) : v.toFixed(2);
    if (Array.isArray(v)) return v.map(fmtStat).join(', ');
    return esc(v);
  }
  function statRows(obj, depth) {
    var out = '';
    Object.keys(obj || {}).forEach(function (k) {
      var v = obj[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out += '<tr class="stat-group"><td colspan="2"' + (depth ? ' class="stat-indent"' : '') + '>' + esc(k) + '</td></tr>' + statRows(v, depth + 1);
      } else {
        out += '<tr><td' + (depth ? ' class="stat-indent"' : '') + '><span class="' + (/[\s]/.test(k) ? '' : 'stat-key') + '">' + esc(k) + '</span></td><td class="num">' + fmtStat(v) + '</td></tr>';
      }
    });
    return out;
  }
  // Host galaxies: an independent, diagnostic pipeline (build/hosts.py, SCHEMA.md).
  function hostSection() {
    var H = S.meta.hosts || {}, n = 0;
    for (var i = 0; i < S.N; i++) if (U.V(i, 'host_status') != null) n++;
    return '<h2>Host galaxies</h2>' +
      '<p><span class="pill diag">Diagnostic — not for science use</span></p>' +
      '<p>' + U.fint(n) + ' transients here have a host-galaxy card. It comes from an independent pipeline that uses only public catalogues and imaging: ' +
      'Legacy Surveys DR10 for most objects, with Pan-STARRS1 DR2. It uses no TITAN code or products. Association weights are uncalibrated heuristics, and the fits depend on the model, ' +
      'so treat every number as a diagnostic.</p><ul>' +
      '<li><strong>Association.</strong> Candidates come from the Pan-STARRS1 stack catalogue (north of −30°) and the Legacy Surveys DR10 Tractor catalogue, merged within 1.5″. ' +
      'Every candidate gets a probability: P is proportional to the galaxy’s model surface brightness at the SN position (its Tractor Sérsic profile, or an exponential for Pan-STARRS1-only sources), ' +
      'times a star/galaxy prior and, when the SN and the galaxy both have a redshift, a redshift-consistency term. This is the “supernovae follow light” picture: a bright galaxy whose outskirts cover the SN can beat a faint one close by. ' +
      'A hostless term stands for a host too faint to be catalogued. The probabilities are heuristics, not calibrated.</li>' +
      '<li><strong>d_DLR.</strong> The SN separation divided by the galaxy’s directional light radius: its half-light radius along the direction to the SN, from the Tractor shape (elliptical). d_DLR = 1 means the SN sits on the half-light ellipse; the figures draw the d_DLR = 2 contour.</li>' +
      '<li><strong>Confidence.</strong> <em>High</em>: the leading host has P ≥ 0.9; <em>medium</em>: 0.7–0.9; <em>low</em>: 0.5–0.7; <em>two candidates</em> (split): no candidate reaches 0.5. ' +
      'Any other candidate with P ≥ 0.1 is shown as a second candidate, and gets its own SED fit when P ≥ 0.2. <em>Probably hostless</em>: the hostless term wins. <em>Not searched</em>: no catalogue covers the position. ' +
      'The card also gives the tier of the earlier fail-closed ranking (v1), which left objects with competing candidates without a host.' +
      (H.validation ? ' As a check, for ' + U.fint(H.validation.n) + ' objects here whose TNS report names a host galaxy with a position (searched objects, Magellanic Clouds excluded), the leading candidate is that galaxy in ' +
        U.fx(100 * H.validation.lead, 0) + '% of cases, and one of the top two in ' + U.fx(100 * H.validation.top2, 0) + '%.' : '') + '</li>' +
      '<li><strong>SED fits.</strong> Bagpipes with a delayed-τ star-formation history, Calzetti dust with free A_V, nebular emission and free metallicity, at a fixed redshift, on Pan-STARRS1 grizy aperture photometry or Legacy grz plus unWISE W1/W2 fluxes. ' +
      'A fit that fails the numerical checks (sampler target, residuals, posteriors piled at a prior edge) is withheld. The card shows the median and 16–84% range.</li>' +
      '<li><strong>What is public.</strong> Only hosts of the SN Ia list, spectroscopically classified SNe Ia with a TNS redshift, are public: that selection uses public TNS data only. ' +
      'The pipeline also covers a second list selected with proprietary Rubin DP2 detections, so those hosts appear only with team access.' +
      (H.fits_withheld && !S.isPrivate ? ' While the host run is still going, public fit results show as pending until every public object is done.' : '') + '</li></ul>' +
      '<p class="note">Figures use public imaging only: Legacy Surveys DR10 colour cutouts, or Pan-STARRS1 DR1 (via CDS hips2fits) or DSS2 colour where DR10 has no pixels. No Rubin pixels are used.</p>';
  }
  function render() {
    var M = S.meta, src = M.sources || {}, win = M.window || {};
    var srcRows = Object.keys(src).map(function (k) {
      var s = src[k];
      return '<tr><td><span class="src-mark">' + U.symbolSvg(U.srcSymbol(k), 'currentColor') + esc(U.srcShort(k)) + '</span></td>' +
        '<td>' + esc(s.label || k) + '<br><span class="muted">' + esc(s.desc || '') + '</span></td><td>' + esc(s.survey || '') + '</td>' +
        '<td class="num">' + U.fint(s.n_objects) + '</td><td class="num">' + U.fint(s.n_points) + '</td></tr>';
    }).join('');
    var notes = (M.notes || []).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
    var stats = M.stats && Object.keys(M.stats).length ? statRows(M.stats, 0) : '';
    var span = U.isNum(S.discMin) ? U.monthYear(S.discMin) + ' and ' + U.monthYear(S.discMax) : 'the survey period';
    var built = U.fmtBuilt(M.built);
    document.getElementById('view-about').innerHTML = '<article class="wrap"><div class="prose">' +
      '<p class="eyebrow">About</p><h1>' + (X.hasSamples() ? 'DP2 supernova samples and the TNS catalogue' : 'A lightcurve browser for the Rubin EDP2 footprint') + '</h1>' +
      '<p class="lede">' + (X.hasSamples() ? '<a href="#/">Samples</a> shows our Type Ia supernova candidates from Rubin DP2, sorted by priority for spectroscopic follow-up. The <a href="#/tns">TNS catalogue</a> gathers the ' :
        'This site gathers the ') + U.fint(S.nTns) + ' transients reported to the Transient Name Server between ' + esc(span) +
      ' whose positions fall inside the Rubin EDP2 visit footprint, and overlays every lightcurve we could find for them.</p>' +
      '<p class="note">' + (M.team ? 'Public build with the team-access layer unlocked in this browser' : S.isPrivate ? 'Private build' : 'Public build') +
      (built ? ', made ' + esc(built) : '') + '.</p>' +
      (M.fixture ? '<div class="callout"><strong>Synthetic fixture.</strong> Every name, position and lightcurve in this build is randomly generated for testing.</div>' : '') +
      (X.hasSamples() ? fuAbout() + saltAbout() : '') +

      '<h2>How to use it</h2>' +
      '<p><a href="#/explore">Explore</a> is a faceted browser in the style of single-cell data portals: pick values in the rail on the left, drag the range sliders, and the counts beside every other value update to show what remains. Active filters sit above the results as chips, and the whole state lives in the page URL, so a filtered list can be bookmarked or shared.</p>' +
      '<p>Each transient has its own page with the TNS record, links to other archives, the lightcurve, sky images, broker classifications with metaDEBASS confidences, and any public TNS spectra. Search from anywhere with <span class="kbd">⌘K</span> or <span class="kbd">/</span>, and step through the current list with ← and →.</p>' +
      '<p><a href="#/classifiers">Classifiers</a> shows how often each broker classifier was right on the spectroscopically typed transients. <a href="#/data">Data</a> has the catalogue and every public photometry point as plain files, a Python example, and how to cite the site and its sources.</p>' +
      '<h3>Did Rubin see it first?</h3>' +
      '<p>Each transient is compared with Rubin’s first positive alert detection. “Discovered in Rubin data” means the TNS discovery itself came from Rubin: reported by the Rubin group, under an LSST internal name, or timed at the first Rubin alert (brokers and teams that report from the alert stream). The public alert stream began in late October 2025, so earlier discoveries cannot be compared in public data' +
      (M.team_access || S.isPrivate ? '; the DP2 catalogue, available with team access, covers the whole EDP2 window' : '') + '.</p>' +
      '<h3>Images</h3>' +
      '<p>Every page shows a 60″ sky image from the Legacy Surveys DR10 viewer, or Pan-STARRS1 and DSS2 through CDS hips2fits, loaded from those services when you open the page. Transients with Rubin alerts also show the science, template and difference cutouts of their strongest alert (6″, from the public alert packet via Fink)' +
      (S.isPrivate ? ', and DP2-matched transients show a DP2 deep-coadd colour stamp (40″, proprietary)' : '') + '.</p>' +
      '<h3>Rubin identifiers</h3>' +
      '<p>Rubin names each difference-image object with a <span class="mono">diaObjectId</span>. The alert stream and the DP2 catalogue use separate ID spaces, so one transient has unrelated IDs in each, and this site links both to TNS by position (within ' + S.matchR + '″). ' +
      'Search takes a full ID or any prefix of ' + K.RID_MIN_PREFIX + ' or more digits' + (S.isPrivate ? '' : ' (alert-stream IDs here' + (M.team_access ? '; DP2 catalogue IDs only with team access' : '') + ')') + ', and <span class="mono">#/object/&lt;id&gt;</span> opens the transient. ' +
      'An <span class="mono">objectId</span> is something else: it labels a deep-coadd Object row, usually the host galaxy, not the transient.</p>' +

      '<h2>Photometry sources</h2>' +
      '<div class="card table-card"><div class="table-wrap"><table class="data"><thead><tr><th>Marker</th><th>Source</th><th>Survey</th><th class="num">Transients</th><th class="num">Points</th></tr></thead>' +
      '<tbody>' + (srcRows || '<tr><td colspan="5">No sources in this build.</td></tr>') + '</tbody></table></div></div>' +
      '<h3>Reading a lightcurve</h3><ul>' +
      '<li>Fluxes are in nJy with an AB zero point of 31.4, so m = 31.4 − 2.5 log<sub>10</sub> f. Magnitudes are shown only for positive flux, and upper limits appear as down-pointing triangles at the limiting magnitude.</li>' +
      '<li>Filled markers are detections; open markers of the same shape are forced photometry from the same survey. Every source keeps epochs from 150 days before to 400 days after the TNS discovery.</li>' +
      '<li>Colours follow the band: u g r i z y use Rubin-like hues, and ZTF and TNS filters share the colour of the matching band. Broad white-light filters (w, L, Clear) are neutral, and anything unrecognised is grey.</li>' +
      '<li>Ticks along the bottom are dp2.Visit pointings whose centre lies within ' + K.TICK_RADIUS_DEG + '° of the transient. A tick means LSSTCam pointed nearby, not that the transient landed on a detector: coverage is not guaranteed.</li>' +
      (U.isNum(win.mjd_start) ? '<li>The shaded band is the EDP2 visit window, ' + esc(U.niceDate(win.mjd_start)) + ' to ' + esc(U.niceDate(win.mjd_end)) + ' (MJD ' + U.fx(win.mjd_start, 3) + '–' + U.fx(win.mjd_end, 3) + ').</li>' : '') +
      '</ul>' +

      (X.hasSamples() ? '' : saltAbout()) +
      (U.has('host_status') ? hostSection() : '') +
      (notes ? '<h2>Method notes</h2><ul>' + notes + '</ul>' : '') +
      (stats ? '<h2>Cross-match statistics</h2><p>Aggregate numbers from the TNS × EDP2 cross-match. They are derived data products and contain no catalogue rows.</p>' +
        '<div class="card table-card"><div class="table-wrap"><table class="data"><tbody>' + stats + '</tbody></table></div></div>' : '') +

      '<h2>Data policy</h2>' +
      (M.team
        ? '<div class="callout private"><strong>' + esc(K.PRIVATE_BANNER) + '</strong><br>You unlocked the Rubin DP2 catalogue layer (DiaObject, DiaSource and forced photometry, plus match results) with the team password. ' +
          'It is proprietary under the Rubin Data Policy: this site holds it only as ciphertext, and it was decrypted in this browser. Share it only with Rubin data-rights holders. Lock, in the top bar, forgets the key.</div>'
        : S.isPrivate
        ? '<div class="callout private"><strong>' + esc(K.PRIVATE_BANNER) + '</strong><br>This build contains Rubin DP2 catalogue data (DiaObject, DiaSource and forced photometry, plus match results), which is proprietary under the Rubin Data Policy. Share it only with Rubin data-rights holders.</div>'
        : '<p>This public build contains only public data: TNS reports, ZTF photometry served by ALeRCE, public Rubin alerts served by Fink, and dp2.Visit pointing metadata. Rubin DP2 catalogue photometry is proprietary under the Rubin Data Policy and is not included; the statistics above are aggregate numbers only.</p>' +
          (M.team_access ? '<p class="note">Rubin data-rights holders can unlock an encrypted copy of that photometry with the team password, under Team access in the top bar. It is decrypted only in your browser.</p>' : '')) +

      '<h2>Credits</h2><ul>' +
      '<li><strong>Transient Name Server (TNS)</strong>, the IAU mechanism for reporting new transients: names, positions, discovery data, classifications, redshifts, reported photometry and public spectra. Discovery, classification and spectrum credit belongs to the reporting groups listed on each transient; spectra are shown resampled and median-normalised, with a link to each original file. <a href="https://www.wis-tns.org/" target="_blank" rel="noopener">wis-tns.org</a></li>' +
      '<li><strong>Zwicky Transient Facility</strong> alert and forced photometry served by the <strong>ALeRCE</strong> broker (Förster et al. 2021, AJ 161, 242). ZTF is supported by the NSF and a collaboration including Caltech, IPAC and partner institutions (Bellm et al. 2019, PASP 131, 018002). <a href="https://alerce.online/" target="_blank" rel="noopener">alerce.online</a></li>' +
      '<li><strong>Rubin alerts</strong> via the <strong>Fink</strong> broker (Möller et al. 2021, MNRAS 501, 3272). <a href="https://lsst.fink-portal.org/" target="_blank" rel="noopener">lsst.fink-portal.org</a></li>' +
      '<li><strong>NSF–DOE Vera C. Rubin Observatory</strong> Data Preview 2: dp2.Visit pointing metadata' + (S.isPrivate ? ' and DP2 DiaObject, DiaSource and forced-photometry catalogues (proprietary)' : '') +
      ' (Ivezić et al. 2019, ApJ 873, 111). <a href="https://rubinobservatory.org/" target="_blank" rel="noopener">rubinobservatory.org</a></li>' +
      (U.has('host_status') ? '<li><strong>Host imaging and catalogues</strong>: the Legacy Surveys (Dey et al. 2019, AJ 157, 168; <a href="https://www.legacysurvey.org/acknowledgment/" target="_blank" rel="noopener">acknowledgment</a>), ' +
        'queried through the NOIRLab Astro Data Lab; the Pan-STARRS1 Surveys and PS1 public science archive (Chambers et al. 2016, arXiv:1612.05560; Flewelling et al. 2020, ApJS 251, 7) via MAST and CDS hips2fits; ' +
        'and the Digitized Sky Surveys, produced at the Space Telescope Science Institute under U.S. Government grant NAG W-2166. SED fits use Bagpipes (Carnall et al. 2018, MNRAS 480, 4379) with Nautilus (Lange 2023, MNRAS 525, 3181); ' +
        'host photometry uses HostPhot (Müller-Bravo et al. 2022, JOSS 7, 4508).</li>' : '') +
      '<li><strong>Classifiers</strong>: Fink SuperNNova (Möller &amp; de Boissière 2020, MNRAS 491, 4277), CATS (Fraga et al. 2024, A&amp;A 692, A208) and EarlySNIa (Leoni et al. 2022, A&amp;A 663, A13); ' +
        'ALeRCE stamp (Carrasco-Davis et al. 2021, AJ 162, 231) and lightcurve classifiers (Sánchez-Sáez et al. 2021, AJ 161, 141); Lasair Sherlock (Williams et al. 2024, RASTI 3, 362). ' +
        '<a href="https://github.com/trivialTZ/rubin_hackathon" target="_blank" rel="noopener">metaDEBASS</a> is a research meta-layer over these broker outputs and early lightcurves: it reports calibrated confidences for follow-up ranking and how far to trust each broker, not a classification.</li>' +
      '<li><strong>Sky images</strong>: Legacy Surveys DR10 cutouts, and Pan-STARRS1 and DSS2 through the CDS hips2fits service. Rubin alert cutouts come from the public alert packets via Fink.</li>' +
      '<li>Link-outs to <a href="https://www.wiserep.org/" target="_blank" rel="noopener">WISeREP</a> (Yaron &amp; Gal-Yam 2012, PASP 124, 668) and the <a href="https://www.legacysurvey.org/" target="_blank" rel="noopener">DESI Legacy Imaging Surveys</a> viewer. Charts use <a href="https://plotly.com/javascript/" target="_blank" rel="noopener">Plotly.js</a>; the browsing flow follows LSST DESC FASTDB.</li>' +
      '</ul><p>To cite the site and these sources, see <a href="#/data">Data &amp; citation</a>.</p></div></article>';
  }
  // Team only: the December follow-up of the DP2 candidates (build/dp2_followup.py). Every number comes from meta.followup.
  function fuAbout() {
    var m = S.meta.followup;
    if (!m || !m.by_level) return '';
    var L = m.by_level, n = function (v) { return U.fint(v || 0); };
    var lvl = function (k, cls) { return '<strong>' + esc(k) + '</strong> (' + n(L[k]) + (cls ? '; ' + cls : '') + ')'; };
    var bc = m.by_cls || {}, cl = function (ks) { return ks.filter(function (k) { return bc[k]; }).map(function (k) { return esc(k) + ' ' + n(bc[k]); }).join(', '); };
    return '<h2>DP2 follow-up priorities <span class="pill private" style="vertical-align:middle">team only</span></h2>' +
      '<p>In December 2026 the DP2 SALT candidates (next section) were revisited with the full DP2 release, and ' + n(m.n) + ' events were ranked for spectroscopic follow-up. ' +
      'Each was refitted with SALT3 after bad exposures and streaks were removed, and again with a corrected search code (v11), with the redshift held fixed where the host has a spectroscopic redshift. ' +
      'A typing score S compares the SN Ia fit with fits of 48 core-collapse templates on the same nightly points. It passes above ' + esc(m.s_pass) + ', a threshold fixed on simulations before the real results were read (above ' + esc(m.s_sp_pass) +
      ' when the redshift is held at a spectroscopic value). DP2 single-visit and template images were checked for artefacts and for events at the host nucleus. ' +
      'New searches (the corrected code over the whole of DP2, a search for faint events in the deep fields, and searches at known or photometric host redshifts) added ' + n(m.n_new) +
      ' events that are not in the September list; their classes start with N.</p><ul>' +
      '<li>' + lvl('P1', cl(['P1a', 'P1b', 'P1u', 'NP1a', 'NP1b'])) + ', top priority: a gold light curve, the typing passes, the two SALT fits agree on the redshift, at least one model fits, no serious flag, and no TNS report long before the event. ' +
        'P1a has no minor concern and a clean image check; P1b has a minor concern; P1u reached the gold level only after the refits or at a fixed spectroscopic redshift. ' +
        n(m.n_core_p1 || m.n_core) + ' P1 events are <em>core</em>: they also reach the gold level in the independent v11 refit, so start with those.</li>' +
      '<li>' + lvl('P2', cl(['P2', 'NP2'])) + ', recheck first: gold and the typing passes, but one of the list checks fails; the page gives the reason.</li>' +
      '<li>' + lvl('P3', cl(['P3', 'NP3'])) + ', silver reserve: a silver light curve that passes the same checks.</li>' +
      '<li>' + lvl('P4', cl(['P4', 'NP4'])) + ', extended reserve: passes the extended standard of the v11 refit and the typing. A reserve, not a recommendation.</li>' +
      '<li>' + lvl('hold', cl(['hold', 'Nhold'])) + ', not recommended: the typing fails, or other evidence speaks against a SN Ia. This is not “certainly not a SN Ia”: in simulations about 0.2% to 5% of normal SNe Ia, and most peculiar ones, end up here.</li></ul>' +
      '<p>These are light-curve-based priorities for spectroscopic follow-up, not classifications. The estimate of core-collapse contamination comes from simulations, which contain no AGN, TDE or SLSN: ' +
      'after the typing cut it is about 0.5% to 4.4% of the gold class, depending on whether real core-collapse supernovae look like the template library. ' +
      'The Hubble residual on each SALT card is information only and was never used to select or rank. The image check’s “near the host nucleus” also flags about one real supernova in six, and “inconclusive” usually means too faint to test.</p>' +
      '<p>' + n(m.n_specz) + ' list events have a spectroscopic redshift: ' + n(m.n_specz_public) + ' from published catalogues or TNS' +
      (m.n_specz_private ? ', and ' + n(m.n_specz_private) + ' that are not public. Those are marked “not public” on their pages and must not be passed on' +
        (K.FU_PRIVATE_Z_IN_TABLES ? '' : '; tables, filters and CSV files here show “on page” in their place') : '') + '. ' +
      n(m.n_on_tns) + ' events are TNS objects on this site and carry the follow-up on their own page; the others have DP2 pages' + (m.n_new_rows ? ' (' + n(m.n_new_rows) + ' of them new)' : '') + '. ' +
      (m.n_sptype ? n(m.n_sptype) + (m.n_sptype === 1 ? ' list event also has' : ' list events also have') + ' a type read from a spectrum of the supernova that is not public; ' +
        'its page shows it as “type from a spectrum”, not to be passed on. It does not change the class, which still rests on the light curve. ' : '') +
      'On a list event’s page the SALT numbers come from the list’s fit, and the lightcurve shows that fit’s nightly input points; points its outlier clip dropped are drawn as ×.</p>';
  }
  // Team only: the DP2 SALT list (build/dp2_salt.py).
  function saltAbout() {
    var m = S.meta.salt;
    if (!m || !m.nested) return '';
    return '<h2>DP2 SALT candidates <span class="pill private" style="vertical-align:middle">team only</span></h2>' +
      '<p>A search of the whole DP2 catalogue fitted SALT3 to the forced difference photometry of every object in its recall pool (' +
      'inverse-variance nightly points in g r i z y, a free baseline per band, the native DP2 passbands and Milky Way dust). ' +
      'This list holds the ' + U.fint(m.nested.broad) + ' fits that pass the search’s complete quality rule (broad), with its nested good (' + U.fint(m.nested.good) +
      ') and strict (' + U.fint(m.nested.strict) + ') subsets. The broad rule asks for a converged fit away from the parameter bounds, |x1| < 3, −0.3 < c < 0.5, ' +
      'x1 error < 1, colour error < 0.15, a peak-time error below 5 (1 + z) days, reduced χ² < 3 and at least five S/N > 5 phase bins in two or more bands; ' +
      'good tightens the peak time and asks for early and late coverage.</p>' +
      '<p>The tiers measure fit quality, not type: a candidate is not a spectroscopically confirmed SN Ia, and the χ² uses the search’s working noise model. ' +
      'The Hubble residual on each SALT card is information only and plays no part in the tiers. ' + U.fint(m.in_catalogue) + ' candidates are TNS objects already on this site and carry the fit on their own page; ' +
      'the other ' + U.fint(m.dp2_only) + ' have DP2 pages named by their diaObjectId, with the nightly points the fit used, the SALT3 model and a DP2 deep-coadd stamp. ' +
      'Their host galaxies come from the same host pipeline, with the search cone of objects without a TNS redshift: the SALT redshift is not used to choose the host, so host properties stay independent of the lightcurve fit.</p>';
  }
  X.views.about = {
    init: function () { render(); },
    show: function () { document.title = 'About · TNS EDP2 Explorer'; }
  };
})();
