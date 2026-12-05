(() => {
  'use strict';

  const STORAGE_ROUNDS = 'golf_rounds_v3';
  const STORAGE_ACTIVE = 'golf_active_round_v3';
  const STORAGE_CUSTOM_COURSES = 'golf_custom_courses_v1';
  const STORAGE_API_KEY = 'golf_gemini_api_key_v1';
  const LEGACY_ROUNDS_KEYS = ['hillandale_rounds_v2', 'hillandale_rounds_v1'];
  const LEGACY_ACTIVE_KEY = 'hillandale_active_round_v2';

  const BUILT_IN_COURSES = window.BUILT_IN_COURSES;
  const SEED_ROUNDS = window.SEED_ROUNDS;

  const SCORE_OPTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const TEE_SHOT_OPTS = ['Fairway', 'Left', 'Right', 'Up', 'Down'];
  const TEE_SHOT_PAR3_OPTS = ['Green', 'Left', 'Right', 'Up', 'Down'];
  const TEE_SHOT_ALL_OPTS = ['Fairway', 'Green', 'Left', 'Right', 'Up', 'Down'];
  const GRADE_OPTS = ['A', 'B', 'C', 'F'];
  const PUTT_OPTS = [1, 2, 3];
  const PENALTY_OPTS = [1, 2, 3];

  const state = {
    tab: 'scorecard',       // 'scorecard' | 'rounds' | 'stats' | 'courses' | 'export'
    nineView: 'both',       // 'both' | 'front' | 'back'
    rankSort: 'best',       // 'best' | 'worst' | 'hole'
    roundsFilter: 'all',    // 'all' | courseId
    statsFilter: 'all',     // 'all' | courseId
    hcpCourseId: 'hillandale',
    rankCourseId: 'hillandale',
    customCourses: loadCustomCourses(),
    rounds: [],
    activeRound: null,
    scanBusy: false,
    scanStatusText: '',
    scanError: '',
    scannedCourse: null,
    editingApiKey: false,
  };

  state.rounds = loadRounds();
  state.activeRound = loadActiveRound();
  if (!state.activeRound) {
    state.activeRound = createBlankRound('hillandale');
    saveActiveRound();
  }
  state.hcpCourseId = state.activeRound.courseId;

  // ---------- Course Helpers ----------
  function allCourses() {
    const map = new Map();
    for (const c of BUILT_IN_COURSES) map.set(c.id, c);
    for (const c of state.customCourses) map.set(c.id, c);
    return [...map.values()];
  }

  function getCourse(courseId) {
    const courses = allCourses();
    return courses.find(c => c.id === courseId) || BUILT_IN_COURSES[0];
  }

  function getTeeObj(course, teeName) {
    return course.tees.find(t => t.name === teeName)
      || course.tees.find(t => t.name === course.defaultTee)
      || course.tees[0];
  }

  function getHolePar(holeObj, teeObj) {
    return (teeObj && teeObj.isLadies && holeObj.parLadies) ? holeObj.parLadies : holeObj.par;
  }

  function courseParTotals(course, isLadies = false) {
    const key = isLadies ? 'parLadies' : 'par';
    const out = course.holes.slice(0, 9).reduce((a, h) => a + (h[key] || h.par), 0);
    const inn = course.holes.slice(9).reduce((a, h) => a + (h[key] || h.par), 0);
    return { out, in: inn, total: out + inn };
  }

  // ---------- Storage & Migration ----------
  function loadCustomCourses() {
    try {
      const raw = localStorage.getItem(STORAGE_CUSTOM_COURSES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return [];
  }

  function saveCustomCourses() {
    localStorage.setItem(STORAGE_CUSTOM_COURSES, JSON.stringify(state.customCourses));
  }

  function normalizeRound(r) {
    const cid = r.courseId || 'hillandale';
    const course = getCourse(cid);
    const teeObj = getTeeObj(course, r.tee);
    return {
      id: r.id,
      courseId: course.id,
      date: r.date || todayIso(),
      tee: teeObj.name,
      holes: r.holes || {},
    };
  }

  function loadRounds() {
    try {
      let raw = localStorage.getItem(STORAGE_ROUNDS);
      if (!raw) {
        for (const k of LEGACY_ROUNDS_KEYS) {
          const leg = localStorage.getItem(k);
          if (leg) { raw = leg; break; }
        }
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          const normalized = parsed.map(normalizeRound);
          localStorage.setItem(STORAGE_ROUNDS, JSON.stringify(normalized));
          return normalized;
        }
      }
    } catch (_) {}
    const seeded = JSON.parse(JSON.stringify(SEED_ROUNDS));
    localStorage.setItem(STORAGE_ROUNDS, JSON.stringify(seeded));
    return seeded;
  }

  function saveRounds() {
    localStorage.setItem(STORAGE_ROUNDS, JSON.stringify(state.rounds));
  }

  function loadActiveRound() {
    try {
      const raw = localStorage.getItem(STORAGE_ACTIVE) || localStorage.getItem(LEGACY_ACTIVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.holes) return normalizeRound(parsed);
      }
    } catch (_) {}
    return null;
  }

  function saveActiveRound() {
    if (state.activeRound) {
      localStorage.setItem(STORAGE_ACTIVE, JSON.stringify(state.activeRound));
    } else {
      localStorage.removeItem(STORAGE_ACTIVE);
    }
  }

  function createBlankRound(courseId = 'hillandale', teeName = null) {
    const course = getCourse(courseId);
    const teeObj = getTeeObj(course, teeName || course.defaultTee);
    const dt = todayIso();
    return {
      id: `${dt}_${course.id}_${Math.random().toString(36).slice(2, 7)}`,
      courseId: course.id,
      date: dt,
      tee: teeObj.name,
      holes: {},
    };
  }

  // ---------- Helpers ----------
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function fmtDate(iso) {
    if (!iso) return 'Unknown';
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${months[m - 1]} ${d}, ${y}`;
  }

  function fmtDelta(n, decimals = 0) {
    if (n === null || n === undefined || Number.isNaN(n)) return '—';
    const rounded = decimals > 0 ? Number(n.toFixed(decimals)) : Math.round(n);
    if (rounded === 0) return 'E';
    const str = decimals > 0 ? Math.abs(n).toFixed(decimals) : String(Math.abs(rounded));
    return rounded > 0 ? `+${str}` : `-${str}`;
  }

  function fmtHandicap(val, decimals = 1) {
    if (val === null || val === undefined || Number.isNaN(val)) return '—';
    if (val < 0) return `+${Math.abs(val).toFixed(decimals)}`;
    return val.toFixed(decimals);
  }

  function teeCssKey(name) {
    const low = String(name || '').toLowerCase();
    if (['black', 'blue', 'white', 'gold', 'green', 'red'].includes(low)) return low;
    return 'white';
  }

  function scoreToneClass(score, par) {
    if (typeof score !== 'number') return '';
    const d = score - par;
    if (d <= -2) return 'sc-eagle';
    if (d === -1) return 'sc-birdie';
    if (d === 0) return 'sc-par';
    if (d === 1) return 'sc-bogey';
    return 'sc-double';
  }

  function teeShotTone(val) {
    if (!val) return '';
    return (val === 'Fairway' || val === 'Green') ? 'tone-good' : 'tone-warn';
  }

  function gradeTone(val) {
    if (val === 'A') return 'tone-good';
    if (val === 'B') return 'tone-ok';
    if (val === 'C') return 'tone-warn';
    if (val === 'F') return 'tone-bad';
    return '';
  }

  function puttTone(val) {
    if (val === 1) return 'tone-good';
    if (val === 3) return 'tone-bad';
    return '';
  }

  function countTone(val) {
    if (!val) return '';
    return val >= 2 ? 'tone-bad' : 'tone-warn';
  }

  function roundSummary(round) {
    const course = getCourse(round.courseId);
    const teeObj = getTeeObj(course, round.tee);
    let holes = 0, score = 0, par = 0;
    let f9Score = 0, f9Holes = 0, f9Par = 0;
    let b9Score = 0, b9Holes = 0, b9Par = 0;
    let fwyHit = 0, fwyTot = 0;
    let secAB = 0, secTot = 0;
    let thirdAB = 0, thirdTot = 0;
    let sandAB = 0, sandTot = 0;
    let appAB = 0, appTot = 0;
    let puttSum = 0, puttHoles = 0;
    let penSum = 0;

    for (const c of course.holes) {
      const e = round.holes?.[String(c.hole)];
      if (!e) continue;
      const holePar = getHolePar(c, teeObj);
      if (typeof e.score === 'number') {
        holes += 1;
        score += e.score;
        par += holePar;
        if (c.hole <= 9) { f9Holes += 1; f9Score += e.score; f9Par += holePar; }
        else { b9Holes += 1; b9Score += e.score; b9Par += holePar; }
      }
      if (e.teeShot) { fwyTot += 1; if (e.teeShot === 'Fairway' || e.teeShot === 'Green') fwyHit += 1; }
      if (holePar >= 4 && GRADE_OPTS.includes(e.secondShot)) {
        secTot += 1; if (e.secondShot === 'A' || e.secondShot === 'B') secAB += 1;
      }
      if (holePar === 5 && GRADE_OPTS.includes(e.thirdShot)) {
        thirdTot += 1; if (e.thirdShot === 'A' || e.thirdShot === 'B') thirdAB += 1;
      }
      if (GRADE_OPTS.includes(e.sand)) {
        sandTot += 1; if (e.sand === 'A' || e.sand === 'B') sandAB += 1;
      }
      if (GRADE_OPTS.includes(e.approach)) {
        appTot += 1; if (e.approach === 'A' || e.approach === 'B') appAB += 1;
      }
      if (typeof e.putt === 'number') { puttSum += e.putt; puttHoles += 1; }
      if (typeof e.penalty === 'number') { penSum += e.penalty; }
    }

    const diff = (holes === 18 && teeObj.rating && teeObj.slope)
      ? ((score - teeObj.rating) * 113) / teeObj.slope
      : null;

    return {
      course, teeObj, tee: teeObj.name,
      holes, score, par, toPar: score - par,
      f9Score, f9Holes, f9Par,
      b9Score, b9Holes, b9Par,
      fwyHit, fwyTot,
      secAB, secTot,
      thirdAB, thirdTot,
      sandAB, sandTot,
      appAB, appTot,
      puttSum, puttHoles,
      penSum, diff,
    };
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  // ---------- Render Shell ----------
  function render() {
    const scrolls = {};
    document.querySelectorAll('.sc-scroll[data-scroll-id]').forEach(el => {
      scrolls[el.dataset.scrollId] = el.scrollLeft;
    });

    renderTopbar();
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === state.tab);
    });

    const main = document.getElementById('mainContent');
    if (state.tab === 'scorecard') renderScorecardTab(main);
    else if (state.tab === 'rounds') renderRoundsTab(main);
    else if (state.tab === 'stats') renderStatsTab(main);
    else if (state.tab === 'courses') renderCoursesTab(main);
    else if (state.tab === 'export') renderExportTab(main);

    document.querySelectorAll('.sc-scroll[data-scroll-id]').forEach(el => {
      if (scrolls[el.dataset.scrollId] !== undefined) {
        el.scrollLeft = scrolls[el.dataset.scrollId];
      }
    });
  }

  function renderTopbar() {
    const title = document.getElementById('topbarTitle');
    const sub = document.getElementById('topbarSub');
    const right = document.getElementById('topbarRight');
    const s = roundSummary(state.activeRound);
    const parTots = courseParTotals(s.course, false);

    title.textContent = s.course.name;
    sub.textContent = `${s.course.city || 'Golf Course'} · Par ${parTots.total} · ${state.rounds.length} Rounds`;
    right.innerHTML = s.holes
      ? `<div class="live-pill">${s.score} (${fmtDelta(s.toPar)}) · ${s.holes}/18</div>`
      : `<div class="live-pill">${escapeHtml(s.tee)} Tees</div>`;
  }

  // ---------- SCORECARD TAB ----------
  function renderNineBlock(round, start, end, title, includeTotalCol) {
    const course = getCourse(round.courseId);
    const teeObj = getTeeObj(course, round.tee);
    const slice = course.holes.slice(start - 1, end);
    const totSum = roundSummary(round);
    const outLabel = start === 1 ? 'OUT' : 'IN';
    const parMenTots = courseParTotals(course, false);
    const parLadTots = courseParTotals(course, true);

    let scoreSum = 0, scoreN = 0, parMenSum = 0, parLadSum = 0;
    let fwyHit = 0, fwyN = 0;
    let secAB = 0, secN = 0;
    let thirdAB = 0, thirdN = 0;
    let sandAB = 0, sandN = 0;
    let appAB = 0, appN = 0;
    let puttSum = 0, puttN = 0;
    let penSum = 0, penN = 0;

    for (const c of slice) {
      parMenSum += c.par;
      parLadSum += (c.parLadies || c.par);
      const holePar = getHolePar(c, teeObj);
      const e = round.holes[String(c.hole)] || {};
      if (typeof e.score === 'number') { scoreSum += e.score; scoreN += 1; }
      if (e.teeShot) { fwyN += 1; if (e.teeShot === 'Fairway' || e.teeShot === 'Green') fwyHit += 1; }
      if (holePar >= 4 && GRADE_OPTS.includes(e.secondShot)) {
        secN += 1; if (e.secondShot === 'A' || e.secondShot === 'B') secAB += 1;
      }
      if (holePar === 5 && GRADE_OPTS.includes(e.thirdShot)) {
        thirdN += 1; if (e.thirdShot === 'A' || e.thirdShot === 'B') thirdAB += 1;
      }
      if (GRADE_OPTS.includes(e.sand)) {
        sandN += 1; if (e.sand === 'A' || e.sand === 'B') sandAB += 1;
      }
      if (GRADE_OPTS.includes(e.approach)) {
        appN += 1; if (e.approach === 'A' || e.approach === 'B') appAB += 1;
      }
      if (typeof e.putt === 'number') { puttSum += e.putt; puttN += 1; }
      if (typeof e.penalty === 'number') { penSum += e.penalty; penN += 1; }
    }

    const selectCell = (holeNum, field, options, currentVal, toneClass, shortLabels) => {
      const valStr = currentVal === undefined || currentVal === null ? '' : String(currentVal);
      return `
        <td>
          <select class="cell-select ${toneClass}" data-hole="${holeNum}" data-field="${field}" aria-label="Hole ${holeNum} ${field}">
            <option value="">—</option>
            ${options.map(opt => {
              const s = String(opt);
              const lbl = shortLabels?.[s] || s;
              return `<option value="${escapeHtml(s)}" ${valStr === s ? 'selected' : ''}>${escapeHtml(lbl)}</option>`;
            }).join('')}
          </select>
        </td>
      `;
    };

    const naCell = () => `<td class="cell-na" aria-label="Not applicable">—</td>`;

    const teeShort = { Fairway: 'FWY', Green: 'Green', Left: 'Left', Right: 'Right', Up: 'Up', Down: 'Down' };
    const nineYds = slice.reduce((a, c) => a + (c.yards?.[teeObj.name] || 0), 0);
    const hasYards = slice.some(c => c.yards?.[teeObj.name]);
    const showLadiesPar = Boolean(teeObj.isLadies);

    return `
      <div class="scorecard-card">
        <div class="scorecard-banner">
          <span>${escapeHtml(course.name)} · ${title}</span>
          <small>${escapeHtml(teeObj.name)} Tees (${teeObj.rating}/${teeObj.slope})</small>
        </div>
        <div class="sc-scroll" data-scroll-id="nine-${start}">
          <table class="sc-table">
            <thead>
              <tr>
                <th class="col-label">HOLE</th>
                ${slice.map(c => `<th>${c.hole}</th>`).join('')}
                <th class="col-tot">${outLabel}</th>
                ${includeTotalCol ? `<th class="col-tot">TOT</th>` : ''}
              </tr>
            </thead>
            <tbody>
              <tr class="row-tee row-tee-${teeCssKey(teeObj.name)} selected-tee">
                <td class="col-label">${escapeHtml(teeObj.name)} <span style="font-weight:500;font-size:10.5px;">${teeObj.rating}/${teeObj.slope}</span></td>
                ${slice.map(c => `<td>${c.yards?.[teeObj.name] || '—'}</td>`).join('')}
                <td class="col-tot">${hasYards ? nineYds : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${teeObj.yards || '—'}</td>` : ''}
              </tr>

              <tr class="row-hcp">
                <td class="col-label">Handicap</td>
                ${slice.map(c => `<td>${c.hcp || '—'}</td>`).join('')}
                <td class="col-tot">—</td>
                ${includeTotalCol ? `<td class="col-tot">—</td>` : ''}
              </tr>

              <tr class="row-par-m">
                <td class="col-label">Par (Men's)</td>
                ${slice.map(c => `<td>${c.par}</td>`).join('')}
                <td class="col-tot">${parMenSum}</td>
                ${includeTotalCol ? `<td class="col-tot">${parMenTots.total}</td>` : ''}
              </tr>

              ${showLadiesPar ? `
                <tr class="row-par-l">
                  <td class="col-label">Par (Ladies')</td>
                  ${slice.map(c => `<td>${c.parLadies || c.par}</td>`).join('')}
                  <td class="col-tot">${parLadSum}</td>
                  ${includeTotalCol ? `<td class="col-tot">${parLadTots.total}</td>` : ''}
                </tr>
              ` : ''}

              <tr class="row-entry row-entry-first">
                <td class="col-label">Score (1–10)</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'score', SCORE_OPTS, e.score, scoreToneClass(e.score, getHolePar(c, teeObj)));
                }).join('')}
                <td class="col-tot">${scoreN ? scoreSum : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.holes ? totSum.score : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">Tee Shot</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  const opts = getHolePar(c, teeObj) === 3 ? TEE_SHOT_PAR3_OPTS : TEE_SHOT_OPTS;
                  return selectCell(c.hole, 'teeShot', opts, e.teeShot, teeShotTone(e.teeShot), teeShort);
                }).join('')}
                <td class="col-tot">${fwyN ? `${fwyHit}/${fwyN}` : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.fwyTot ? `${totSum.fwyHit}/${totSum.fwyTot}` : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">2nd Shot</td>
                ${slice.map(c => {
                  if (getHolePar(c, teeObj) === 3) return naCell();
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'secondShot', GRADE_OPTS, e.secondShot, gradeTone(e.secondShot));
                }).join('')}
                <td class="col-tot">${secN ? `${secAB}/${secN}` : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.secTot ? `${totSum.secAB}/${totSum.secTot}` : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">3rd Shot (P5)</td>
                ${slice.map(c => {
                  if (getHolePar(c, teeObj) !== 5) return naCell();
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'thirdShot', GRADE_OPTS, e.thirdShot, gradeTone(e.thirdShot));
                }).join('')}
                <td class="col-tot">${thirdN ? `${thirdAB}/${thirdN}` : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.thirdTot ? `${totSum.thirdAB}/${totSum.thirdTot}` : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">Sand</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'sand', GRADE_OPTS, e.sand, gradeTone(e.sand));
                }).join('')}
                <td class="col-tot">${sandN ? `${sandAB}/${sandN}` : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.sandTot ? `${totSum.sandAB}/${totSum.sandTot}` : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">Approach</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'approach', GRADE_OPTS, e.approach, gradeTone(e.approach));
                }).join('')}
                <td class="col-tot">${appN ? `${appAB}/${appN}` : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.appTot ? `${totSum.appAB}/${totSum.appTot}` : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">Putt</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'putt', PUTT_OPTS, e.putt, puttTone(e.putt));
                }).join('')}
                <td class="col-tot">${puttN ? puttSum : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.puttHoles ? totSum.puttSum : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">Penalty</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'penalty', PENALTY_OPTS, e.penalty, countTone(e.penalty));
                }).join('')}
                <td class="col-tot">${penN ? penSum : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.penSum ? totSum.penSum : '—'}</td>` : ''}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderScorecardTab(main) {
    const round = state.activeRound;
    const course = getCourse(round.courseId);
    const s = roundSummary(round);
    const isExisting = state.rounds.some(r => r.id === round.id);
    const courses = allCourses();

    main.innerHTML = `
      <div class="sc-toolbar">
        <div class="sc-toolbar-group">
          <select class="course-select" id="scorecardCourseSelect" aria-label="Select golf course">
            ${courses.map(c => `
              <option value="${escapeHtml(c.id)}" ${c.id === course.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>
            `).join('')}
          </select>
          <input class="date-input" id="roundDateInput" type="date" value="${escapeHtml(round.date)}" aria-label="Round date" />
          <div class="tee-pills" role="group" aria-label="Select tee box">
            ${course.tees.map(t => `
              <button class="tee-btn ${round.tee === t.name ? 'active' : ''}" data-select-tee="${escapeHtml(t.name)}" type="button">
                <span class="tee-swatch" style="background:${escapeHtml(t.color || '#94a3b8')};"></span>${escapeHtml(t.name)}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="sc-toolbar-group">
          <div class="nine-tabs">
            <button class="nine-tab ${state.nineView === 'both' ? 'active' : ''}" data-nine="both" type="button">All 18</button>
            <button class="nine-tab ${state.nineView === 'front' ? 'active' : ''}" data-nine="front" type="button">Front 9</button>
            <button class="nine-tab ${state.nineView === 'back' ? 'active' : ''}" data-nine="back" type="button">Back 9</button>
          </div>
          <button class="btn btn-primary" id="saveRoundBtn" type="button">
            ${isExisting ? 'Update Round' : 'Save Round'}${s.holes ? ` (${s.score})` : ''}
          </button>
          <button class="btn" id="newRoundBtn" type="button">New</button>
        </div>
      </div>

      ${(state.nineView === 'both' || state.nineView === 'front')
        ? renderNineBlock(round, 1, 9, 'Front Nine', false)
        : ''}

      ${(state.nineView === 'both' || state.nineView === 'back')
        ? renderNineBlock(round, 10, 18, 'Back Nine', true)
        : ''}

      <div class="card">
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">Total Score</div>
            <div class="kpi-val">${s.holes ? `${s.score} <span style="font-size:14px;color:#52635a;">(${fmtDelta(s.toPar)})</span>` : '—'}</div>
            <div class="kpi-sub">${s.f9Holes ? `Out ${s.f9Score}` : 'Out —'} · ${s.b9Holes ? `In ${s.b9Score}` : 'In —'}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Fairways (Tee)</div>
            <div class="kpi-val">${s.fwyTot ? `${Math.round((s.fwyHit / s.fwyTot) * 100)}%` : '—'}</div>
            <div class="kpi-sub">${s.fwyTot ? `${s.fwyHit}/${s.fwyTot} fairway` : 'Select Tee Shot'}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">2nd / 3rd Shot (A·B)</div>
            <div class="kpi-val">${s.secTot ? `${Math.round((s.secAB / s.secTot) * 100)}%` : '—'}</div>
            <div class="kpi-sub">2nd: ${s.secTot ? `${s.secAB}/${s.secTot}` : '—'} · 3rd(P5): ${s.thirdTot ? `${s.thirdAB}/${s.thirdTot}` : '—'}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Approach / Sand / Putts</div>
            <div class="kpi-val">${s.puttHoles ? `${s.puttSum} putts` : '—'}</div>
            <div class="kpi-sub">App A/B: ${s.appTot ? `${s.appAB}/${s.appTot}` : '—'} · Sand A/B: ${s.sandTot ? `${s.sandAB}/${s.sandTot}` : '—'} · Pen: ${s.penSum}</div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('scorecardCourseSelect').onchange = ev => {
      const nextId = ev.target.value;
      if (nextId === round.courseId) return;
      const cur = roundSummary(round);
      const alreadySaved = state.rounds.some(r => r.id === round.id);
      if (cur.holes > 0 && !alreadySaved) {
        if (!confirm('Switch course and start a fresh blank scorecard? Unsaved entries will be cleared.')) {
          ev.target.value = round.courseId;
          return;
        }
      }
      state.activeRound = createBlankRound(nextId);
      state.hcpCourseId = nextId;
      saveActiveRound();
      showToast(`Switched to ${getCourse(nextId).name}`);
      render();
    };

    document.getElementById('roundDateInput').onchange = ev => {
      round.date = ev.target.value || todayIso();
      saveActiveRound();
      renderTopbar();
    };

    main.querySelectorAll('[data-select-tee]').forEach(el => {
      el.onclick = () => {
        round.tee = el.dataset.selectTee;
        saveActiveRound();
        render();
      };
    });

    main.querySelectorAll('[data-nine]').forEach(btn => {
      btn.onclick = () => {
        state.nineView = btn.dataset.nine;
        render();
      };
    });

    main.querySelectorAll('.cell-select').forEach(sel => {
      sel.onchange = () => {
        const holeKey = String(sel.dataset.hole);
        const field = sel.dataset.field;
        const raw = sel.value;

        if (!round.holes[holeKey]) round.holes[holeKey] = {};
        if (raw === '') {
          delete round.holes[holeKey][field];
          if (Object.keys(round.holes[holeKey]).length === 0) {
            delete round.holes[holeKey];
          }
        } else {
          const isNumeric = ['score', 'putt', 'penalty'].includes(field);
          round.holes[holeKey][field] = isNumeric ? Number(raw) : raw;
        }
        saveActiveRound();
        render();
      };
    });

    document.getElementById('saveRoundBtn').onclick = () => {
      const cur = roundSummary(round);
      if (cur.holes === 0) {
        showToast('Enter at least one hole score first');
        return;
      }
      const copy = JSON.parse(JSON.stringify({
        id: round.id,
        courseId: round.courseId,
        date: round.date,
        tee: round.tee,
        holes: round.holes,
      }));
      const idx = state.rounds.findIndex(r => r.id === copy.id);
      if (idx >= 0) state.rounds[idx] = copy;
      else state.rounds.push(copy);

      state.rounds.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      saveRounds();
      saveActiveRound();
      showToast(`Saved ${course.name} — ${cur.score} (${fmtDelta(cur.toPar)})`);
      render();
    };

    document.getElementById('newRoundBtn').onclick = () => {
      const cur = roundSummary(round);
      const alreadySaved = state.rounds.some(r => r.id === round.id);
      if (cur.holes > 0 && !alreadySaved) {
        if (!confirm('Start a new blank scorecard? Unsaved entries will be cleared.')) return;
      }
      state.activeRound = createBlankRound(round.courseId, round.tee);
      saveActiveRound();
      showToast(`New blank ${course.name} card`);
      render();
    };
  }

  // ---------- ROUNDS TAB ----------
  function renderRoundsTab(main) {
    const courses = allCourses();
    const filtered = state.rounds.filter(r => state.roundsFilter === 'all' || r.courseId === state.roundsFilter);
    const sorted = [...filtered].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

    main.innerHTML = `
      <div class="sc-toolbar">
        <div class="sc-toolbar-group">
          <strong>${sorted.length} Saved Round${sorted.length === 1 ? '' : 's'}</strong>
        </div>
        <div class="sc-toolbar-group">
          <select class="course-select" id="roundsCourseFilter" aria-label="Filter rounds by course">
            <option value="all" ${state.roundsFilter === 'all' ? 'selected' : ''}>All Courses</option>
            ${courses.map(c => `
              <option value="${escapeHtml(c.id)}" ${state.roundsFilter === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>
            `).join('')}
          </select>
        </div>
      </div>

      ${!sorted.length ? `<div class="card"><p class="muted">No rounds saved for this selection yet.</p></div>` : `
        <div class="round-list">
          ${sorted.map(r => {
            const s = roundSummary(r);
            const chips = [];
            if (s.f9Holes && s.b9Holes) chips.push(`Out ${s.f9Score} / In ${s.b9Score}`);
            else chips.push(`${s.holes} holes`);
            if (s.fwyTot) chips.push(`FWY ${s.fwyHit}/${s.fwyTot}`);
            if (s.secTot) chips.push(`2nd A/B ${s.secAB}/${s.secTot}`);
            if (s.thirdTot) chips.push(`3rd A/B ${s.thirdAB}/${s.thirdTot}`);
            if (s.appTot) chips.push(`App A/B ${s.appAB}/${s.appTot}`);
            if (s.sandTot) chips.push(`Sand A/B ${s.sandAB}/${s.sandTot}`);
            if (s.puttHoles) chips.push(`${s.puttSum} putts`);
            if (s.penSum) chips.push(`Pen ${s.penSum}`);

            return `
              <div class="round-item" data-load-round="${escapeHtml(r.id)}">
                <div>
                  <div class="round-date">${fmtDate(r.date)}</div>
                  <div class="round-meta"><strong>${escapeHtml(s.course.name)}</strong> · ${escapeHtml(s.tee)} Tees${s.diff !== null ? ` · Diff ${s.diff.toFixed(1)}` : ''}</div>
                  <div class="round-chips">
                    ${chips.map((c, i) => `<span class="chip ${i > 0 ? 'good' : ''}">${c}</span>`).join('')}
                  </div>
                  <div style="margin-top:8px; display:flex; gap:6px;">
                    <button class="btn btn-sm" data-open-id="${escapeHtml(r.id)}" type="button">Open / Edit</button>
                    <button class="btn btn-sm btn-danger" data-del-id="${escapeHtml(r.id)}" type="button">Delete</button>
                  </div>
                </div>
                <div>
                  <div class="round-score">${s.score}</div>
                  <div class="round-topar">${fmtDelta(s.toPar)}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;

    document.getElementById('roundsCourseFilter').onchange = ev => {
      state.roundsFilter = ev.target.value;
      render();
    };

    const openRound = id => {
      const found = state.rounds.find(x => x.id === id);
      if (!found) return;
      state.activeRound = JSON.parse(JSON.stringify(found));
      state.hcpCourseId = found.courseId;
      saveActiveRound();
      state.tab = 'scorecard';
      showToast(`Loaded ${fmtDate(found.date)} into Scorecard`);
      render();
    };

    main.querySelectorAll('[data-open-id]').forEach(btn => {
      btn.onclick = ev => { ev.stopPropagation(); openRound(btn.dataset.openId); };
    });

    main.querySelectorAll('[data-load-round]').forEach(card => {
      card.onclick = () => openRound(card.dataset.loadRound);
    });

    main.querySelectorAll('[data-del-id]').forEach(btn => {
      btn.onclick = ev => {
        ev.stopPropagation();
        const found = state.rounds.find(x => x.id === btn.dataset.delId);
        if (!found) return;
        const s = roundSummary(found);
        if (!confirm(`Delete ${s.course.name} — ${fmtDate(found.date)} (${s.score})?`)) return;
        state.rounds = state.rounds.filter(x => x.id !== found.id);
        saveRounds();
        showToast('Round deleted');
        render();
      };
    });
  }

  // ---------- WHS HANDICAP & STATS TAB ----------
  function calculateWhsHandicap(all18Rounds, targetCourse) {
    const valid = all18Rounds.filter(r => r.diff !== null);
    const recent = valid.slice(-20).map((r, idx) => ({
      ...r,
      idx,
      roundedDiff: Math.round(r.diff * 10) / 10,
      counting: false,
    }));

    const n = recent.length;
    if (n < 3) {
      return {
        index: null, countUsed: 0, adjustment: 0, recent, courseHandicaps: null,
        ruleText: `Need ${3 - n} more 18-hole round(s) for WHS Index`,
      };
    }

    let countUsed = 8, adjustment = 0;
    if (n === 3) { countUsed = 1; adjustment = -2.0; }
    else if (n === 4) { countUsed = 1; adjustment = -1.0; }
    else if (n === 5) { countUsed = 1; adjustment = 0; }
    else if (n === 6) { countUsed = 2; adjustment = -1.0; }
    else if (n <= 8) { countUsed = 2; adjustment = 0; }
    else if (n <= 11) { countUsed = 3; adjustment = 0; }
    else if (n <= 14) { countUsed = 4; adjustment = 0; }
    else if (n <= 16) { countUsed = 5; adjustment = 0; }
    else if (n <= 18) { countUsed = 6; adjustment = 0; }
    else if (n === 19) { countUsed = 7; adjustment = 0; }

    const ranked = [...recent].sort((a, b) => a.roundedDiff - b.roundedDiff || b.idx - a.idx);
    const used = ranked.slice(0, countUsed);
    const usedIds = new Set(used.map(x => x.idx));
    recent.forEach(r => { r.counting = usedIds.has(r.idx); });

    const avgDiff = used.reduce((a, b) => a + b.roundedDiff, 0) / countUsed;
    const index = Math.round(Math.min(54.0, avgDiff + adjustment) * 10) / 10;

    const courseHandicaps = targetCourse.tees.map(t => {
      const par = courseParTotals(targetCourse, Boolean(t.isLadies)).total;
      const ch = Math.round(index * (t.slope / 113) + (t.rating - par));
      return { ...t, par, ch };
    });

    const adjText = adjustment !== 0 ? ` (${adjustment.toFixed(1)} adj)` : '';
    const ruleText = `Lowest ${countUsed} of ${n} recent rounds across all courses${adjText} · WHS`;

    return { index, countUsed, adjustment, recent, courseHandicaps, ruleText };
  }

  function computeStatsForFilter(filterCourseId) {
    const chronologicalAll = [...state.rounds].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

    // All-courses 18h rounds for unified WHS Index + per-course comparison
    const all18 = [];
    const byCourse = {};
    for (const r of chronologicalAll) {
      const s = roundSummary(r);
      if (s.holes === 18) {
        all18.push({
          id: r.id, date: r.date, courseId: s.course.id, courseName: s.course.name,
          tee: s.tee, score: s.score, par: s.par, toPar: s.toPar, diff: s.diff,
        });
      }
      if (!byCourse[s.course.id]) {
        byCourse[s.course.id] = { course: s.course, rounds: 0, scores18: [], toPars18: [], diffs: [] };
      }
      byCourse[s.course.id].rounds += 1;
      if (s.holes === 18) {
        byCourse[s.course.id].scores18.push(s.score);
        byCourse[s.course.id].toPars18.push(s.toPar);
        if (s.diff !== null) byCourse[s.course.id].diffs.push(s.diff);
      }
    }

    const filteredRounds = filterCourseId === 'all'
      ? chronologicalAll
      : chronologicalAll.filter(r => r.courseId === filterCourseId);

    const r18 = [];
    let f9ToParSum = 0, f9ScoreSum = 0, f9N = 0;
    let b9ToParSum = 0, b9ScoreSum = 0, b9N = 0;
    const parBuckets = { 3: [], 4: [], 5: [] };
    const dist = { birdie: 0, par: 0, bogey: 0, double: 0, total: 0 };

    const teeShot = Object.fromEntries(TEE_SHOT_ALL_OPTS.map(k => [k, []]));
    const secondShot = Object.fromEntries(GRADE_OPTS.map(k => [k, []]));
    const thirdShot = Object.fromEntries(GRADE_OPTS.map(k => [k, []]));
    const sand = Object.fromEntries(GRADE_OPTS.map(k => [k, []]));
    const approach = Object.fromEntries(GRADE_OPTS.map(k => [k, []]));
    const putt = { all: [], byCount: { 1: [], 2: [], 3: [] } };
    const penalty = { hits: [], sum: 0 };

    for (const r of filteredRounds) {
      const s = roundSummary(r);
      if (s.holes === 18) {
        r18.push({
          id: r.id, date: r.date, courseName: s.course.name,
          tee: s.tee, score: s.score, par: s.par, toPar: s.toPar, diff: s.diff,
        });
      }
      if (s.f9Holes === 9) { f9ScoreSum += s.f9Score; f9ToParSum += (s.f9Score - s.f9Par); f9N += 1; }
      if (s.b9Holes === 9) { b9ScoreSum += s.b9Score; b9ToParSum += (s.b9Score - s.b9Par); b9N += 1; }

      for (const c of s.course.holes) {
        const e = r.holes?.[String(c.hole)];
        if (!e || typeof e.score !== 'number') continue;
        const holePar = getHolePar(c, s.teeObj);
        const tp = e.score - holePar;

        if (parBuckets[c.par]) parBuckets[c.par].push(tp);
        dist.total += 1;
        if (tp <= -1) dist.birdie += 1;
        else if (tp === 0) dist.par += 1;
        else if (tp === 1) dist.bogey += 1;
        else dist.double += 1;

        if (e.teeShot && teeShot[e.teeShot]) teeShot[e.teeShot].push(tp);
        if (holePar >= 4 && e.secondShot && secondShot[e.secondShot]) secondShot[e.secondShot].push(tp);
        if (holePar === 5 && e.thirdShot && thirdShot[e.thirdShot]) thirdShot[e.thirdShot].push(tp);
        if (e.sand && sand[e.sand]) sand[e.sand].push(tp);
        if (e.approach && approach[e.approach]) approach[e.approach].push(tp);
        if (typeof e.putt === 'number') {
          putt.all.push(e.putt);
          if (putt.byCount[e.putt]) putt.byCount[e.putt].push(tp);
        }
        if (typeof e.penalty === 'number') { penalty.hits.push(tp); penalty.sum += e.penalty; }
      }
    }

    // Hole ranking for selected rank course
    const rankCourse = getCourse(filterCourseId !== 'all' ? filterCourseId : state.rankCourseId);
    const holeMap = {};
    for (const c of rankCourse.holes) {
      holeMap[c.hole] = {
        hole: c.hole, par: c.par, hcp: c.hcp,
        scores: [], toPars: [], birdie: 0, parC: 0, bogey: 0, dbl: 0,
      };
    }
    for (const r of chronologicalAll) {
      if (r.courseId !== rankCourse.id) continue;
      const teeObj = getTeeObj(rankCourse, r.tee);
      for (const c of rankCourse.holes) {
        const e = r.holes?.[String(c.hole)];
        if (!e || typeof e.score !== 'number') continue;
        const tp = e.score - getHolePar(c, teeObj);
        const hm = holeMap[c.hole];
        hm.scores.push(e.score);
        hm.toPars.push(tp);
        if (tp <= -1) hm.birdie += 1;
        else if (tp === 0) hm.parC += 1;
        else if (tp === 1) hm.bogey += 1;
        else hm.dbl += 1;
      }
    }
    const holeStats = Object.values(holeMap).map(h => {
      const n = h.scores.length;
      return {
        ...h, n,
        avgScore: n ? h.scores.reduce((a, b) => a + b, 0) / n : null,
        avgToPar: n ? h.toPars.reduce((a, b) => a + b, 0) / n : null,
      };
    });

    const avg18 = r18.length ? r18.reduce((a, b) => a + b.score, 0) / r18.length : null;
    const avgToPar18 = r18.length ? r18.reduce((a, b) => a + b.toPar, 0) / r18.length : null;
    const best18 = r18.length ? Math.min(...r18.map(x => x.score)) : null;

    const hcpCourse = getCourse(filterCourseId !== 'all' ? filterCourseId : state.hcpCourseId);
    const whs = calculateWhsHandicap(all18, hcpCourse);

    return {
      nFiltered: filteredRounds.length,
      r18, avg18, avgToPar18, best18,
      f9Avg: f9N ? f9ScoreSum / f9N : null,
      f9ToPar: f9N ? f9ToParSum / f9N : null,
      b9Avg: b9N ? b9ScoreSum / b9N : null,
      b9ToPar: b9N ? b9ToParSum / b9N : null,
      parBuckets, dist,
      teeShot, secondShot, thirdShot, sand, approach, putt, penalty,
      whs, hcpCourse,
      rankCourse, holeStats,
      courseComparison: Object.values(byCourse),
    };
  }

  function renderTrendSvg(r18) {
    if (r18.length < 2) {
      return `<p class="muted">Save at least 2 full 18-hole rounds to see your trend chart.</p>`;
    }
    const W = 680, H = 190, padL = 36, padR = 18, padT = 22, padB = 28;
    const scores = r18.map(r => r.score);
    const minY = Math.min(...scores) - 2;
    const maxY = Math.max(...scores) + 2;
    const spanY = Math.max(4, maxY - minY);

    const xOf = i => padL + (i / (r18.length - 1)) * (W - padL - padR);
    const yOf = val => padT + ((maxY - val) / spanY) * (H - padT - padB);

    const pts = r18.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r.score).toFixed(1)}`).join(' ');
    const maPts = r18.map((_, i) => {
      const slice = r18.slice(Math.max(0, i - 2), i + 1);
      const avg = slice.reduce((a, b) => a + b.score, 0) / slice.length;
      return `${xOf(i).toFixed(1)},${yOf(avg).toFixed(1)}`;
    }).join(' ');

    const ticks = [];
    const step = spanY <= 8 ? 2 : 3;
    for (let v = Math.ceil(minY / step) * step; v <= maxY; v += step) ticks.push(v);

    return `
      <div class="chart-wrap">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Round score trend chart">
          ${ticks.map(v => `
            <line x1="${padL}" y1="${yOf(v)}" x2="${W - padR}" y2="${yOf(v)}" stroke="#e2ebe5" stroke-width="1" />
            <text x="${padL - 7}" y="${yOf(v) + 3.5}" text-anchor="end" font-size="10.5" fill="#64748b">${v}</text>
          `).join('')}
          ${minY < 80 && maxY > 80 ? `
            <line x1="${padL}" y1="${yOf(80)}" x2="${W - padR}" y2="${yOf(80)}" stroke="#16a34a" stroke-dasharray="4 3" stroke-width="1" opacity="0.6" />
          ` : ''}
          <polyline fill="none" stroke="#d97706" stroke-width="2" stroke-dasharray="4 3" points="${maPts}" opacity="0.85" />
          <polyline fill="none" stroke="#166534" stroke-width="2.5" points="${pts}" />
          ${r18.map((r, i) => {
            const x = xOf(i), y = yOf(r.score);
            const lbl = r.date.slice(5).replace('-', '/');
            return `
              <circle cx="${x}" cy="${y}" r="4.2" fill="#14532d" stroke="#fff" stroke-width="1.5" />
              <text x="${x}" y="${y - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#0f172a">${r.score}</text>
              <text x="${x}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="#64748b">${lbl}</text>
            `;
          }).join('')}
        </svg>
      </div>
      <div class="muted" style="display:flex; gap:14px; font-size:11.5px; margin-top:4px;">
        <span><strong style="color:#166534;">—</strong> Round Score</span>
        <span><strong style="color:#d97706;">- -</strong> 3-Round Moving Avg</span>
      </div>
    `;
  }

  function renderShotAnalytics(st) {
    const avg = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
    const sumCounts = obj => Object.values(obj).reduce((a, b) => a + b.length, 0);

    const teeTot = sumCounts(st.teeShot);
    const secTot = sumCounts(st.secondShot);
    const thirdTot = sumCounts(st.thirdShot);
    const sandTot = sumCounts(st.sand);
    const appTot = sumCounts(st.approach);
    const puttTot = st.putt.all.length;

    if (!teeTot && !secTot && !thirdTot && !sandTot && !appTot && !puttTot && !st.penalty.hits.length) {
      return `
        <div class="card">
          <h2 class="card-title">Shot Breakdown &amp; Score Impact</h2>
          <div class="callout">
            Once you log a round on the <strong>Scorecard</strong> tab with <strong>Tee Shot</strong>,
            <strong>2nd / 3rd Shot</strong>, <strong>Sand</strong>, <strong>Approach (A/B/C/F)</strong>,
            <strong>Putt</strong>, and <strong>Penalty</strong>, exact strokes-saved impact will appear here automatically.
          </div>
        </div>
      `;
    }

    const fwyHit = [...st.teeShot.Fairway, ...st.teeShot.Green];
    const fwyMiss = [...st.teeShot.Left, ...st.teeShot.Right, ...st.teeShot.Up, ...st.teeShot.Down];
    const gradeColors = { A: '#16a34a', B: '#2563eb', C: '#eab308', F: '#dc2626' };

    const renderGradeBlock = (title, bucket, total, withDivider) => {
      if (!total) return '';
      return `
        ${withDivider ? '<div class="entry-divider"></div>' : ''}
        <div class="section-label">${title} (${total} shots)</div>
        ${GRADE_OPTS.map(grade => {
          const arr = bucket[grade];
          if (!arr.length) return '';
          const pct = (arr.length / total) * 100;
          return `
            <div class="bar-row">
              <div class="bar-label">Grade ${grade} (${arr.length})</div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:${gradeColors[grade]};"></div></div>
              <div class="bar-val">${pct.toFixed(0)}% · ${fmtDelta(avg(arr), 2)}</div>
            </div>
          `;
        }).join('')}
      `;
    };

    let hasPrev = false;
    const nextDivider = () => { const d = hasPrev; hasPrev = true; return d; };

    return `
      <div class="card">
        <h2 class="card-title">Shot Breakdown &amp; Score Impact</h2>

        ${teeTot ? (() => {
          const d = nextDivider();
          return `
            ${d ? '<div class="entry-divider"></div>' : ''}
            <div class="section-label">Tee Shot (${teeTot} holes)</div>
            <div class="kpi-grid" style="margin-bottom:8px;">
              <div class="kpi-box">
                <div class="kpi-label">Fairway Hit %</div>
                <div class="kpi-val">${((fwyHit.length / teeTot) * 100).toFixed(0)}%</div>
                <div class="kpi-sub">${fwyHit.length}/${teeTot} fairways</div>
              </div>
              <div class="kpi-box">
                <div class="kpi-label">Fairway vs. Miss</div>
                <div class="kpi-val">${avg(fwyHit) !== null ? fmtDelta(avg(fwyHit), 2) : '—'}</div>
                <div class="kpi-sub">Miss avg: ${avg(fwyMiss) !== null ? fmtDelta(avg(fwyMiss), 2) : '—'}</div>
              </div>
            </div>
            ${TEE_SHOT_ALL_OPTS.map(opt => {
              const arr = st.teeShot[opt];
              if (!arr.length) return '';
              const pct = (arr.length / teeTot) * 100;
              const isHit = opt === 'Fairway' || opt === 'Green';
              return `
                <div class="bar-row">
                  <div class="bar-label">${opt} (${arr.length})</div>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:${isHit ? '#16a34a' : '#eab308'};"></div></div>
                  <div class="bar-val">${pct.toFixed(0)}% · ${fmtDelta(avg(arr), 2)}</div>
                </div>
              `;
            }).join('')}
          `;
        })() : ''}

        ${secTot ? renderGradeBlock('2nd Shot (Par 4 &amp; 5)', st.secondShot, secTot, nextDivider()) : ''}
        ${thirdTot ? renderGradeBlock('3rd Shot (Par 5)', st.thirdShot, thirdTot, nextDivider()) : ''}
        ${appTot ? renderGradeBlock('Approach', st.approach, appTot, nextDivider()) : ''}
        ${sandTot ? renderGradeBlock('Sand', st.sand, sandTot, nextDivider()) : ''}

        ${puttTot ? (() => {
          const d = nextDivider();
          return `
            ${d ? '<div class="entry-divider"></div>' : ''}
            <div class="section-label">Putting (${puttTot} holes)</div>
            <div class="kpi-grid">
              <div class="kpi-box">
                <div class="kpi-label">Avg Putts / 18 Eq.</div>
                <div class="kpi-val">${((st.putt.all.reduce((a, b) => a + b, 0) / puttTot) * 18).toFixed(1)}</div>
                <div class="kpi-sub">${(st.putt.all.reduce((a, b) => a + b, 0) / puttTot).toFixed(2)} per hole</div>
              </div>
              <div class="kpi-box">
                <div class="kpi-label">1-Putt / 3-Putt</div>
                <div class="kpi-val">${((st.putt.byCount[1].length / puttTot) * 100).toFixed(0)}% / ${((st.putt.byCount[3].length / puttTot) * 100).toFixed(0)}%</div>
                <div class="kpi-sub">2-Putts: ${((st.putt.byCount[2].length / puttTot) * 100).toFixed(0)}%</div>
              </div>
            </div>
          `;
        })() : ''}

        ${st.penalty.hits.length ? (() => {
          const d = nextDivider();
          return `
            ${d ? '<div class="entry-divider"></div>' : ''}
            <div class="section-label">Penalties</div>
            <div class="kpi-grid">
              <div class="kpi-box">
                <div class="kpi-label">Total Penalties</div>
                <div class="kpi-val">${st.penalty.sum}</div>
                <div class="kpi-sub">${st.penalty.hits.length} holes · avg ${fmtDelta(avg(st.penalty.hits), 2)}</div>
              </div>
            </div>
          `;
        })() : ''}
      </div>
    `;
  }

  function renderStatsTab(main) {
    const courses = allCourses();
    const st = computeStatsForFilter(state.statsFilter);

    const sortedHoles = [...st.holeStats];
    if (state.rankSort === 'best') {
      sortedHoles.sort((a, b) => (a.avgToPar ?? 99) - (b.avgToPar ?? 99) || b.birdie - a.birdie || a.hole - b.hole);
    } else if (state.rankSort === 'worst') {
      sortedHoles.sort((a, b) => (b.avgToPar ?? -99) - (a.avgToPar ?? -99) || b.dbl - a.dbl || a.hole - b.hole);
    } else {
      sortedHoles.sort((a, b) => a.hole - b.hole);
    }

    const distRows = [
      { label: 'Birdie+', count: st.dist.birdie, color: '#16a34a' },
      { label: 'Par', count: st.dist.par, color: '#22c55e' },
      { label: 'Bogey', count: st.dist.bogey, color: '#d97706' },
      { label: 'Double+', count: st.dist.double, color: '#dc2626' },
    ];

    const hasRankData = st.holeStats.some(h => h.n > 0);

    main.innerHTML = `
      <div class="card">
        <h2 class="card-title">
          <span>WHS Handicap</span>
          ${state.statsFilter === 'all' ? `
            <select class="course-select" id="hcpCourseSelect" style="font-size:12px;padding:4px 8px;" aria-label="Course for Course Handicap">
              ${courses.map(c => `<option value="${escapeHtml(c.id)}" ${c.id === st.hcpCourse.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
            </select>
          ` : `<span class="muted">${escapeHtml(st.hcpCourse.name)}</span>`}
        </h2>
        <div class="muted" style="margin-bottom:8px;">${st.whs.ruleText}</div>
        ${st.whs.index !== null ? `
          <div class="kpi-grid" style="margin-bottom:10px;">
            <div class="kpi-box" style="background:#dcfce7; border-color:#86efac;">
              <div class="kpi-label" style="color:#14532d;">Handicap Index</div>
              <div class="kpi-val" style="color:#14532d; font-size:26px;">${fmtHandicap(st.whs.index, 1)}</div>
              <div class="kpi-sub" style="color:#166534;">Lowest ${st.whs.countUsed} of ${st.whs.recent.length}</div>
            </div>
            ${st.whs.courseHandicaps.map(t => `
              <div class="kpi-box">
                <div class="kpi-label">
                  <span class="tee-swatch" style="background:${escapeHtml(t.color || '#94a3b8')};display:inline-block;margin-right:4px;vertical-align:middle;"></span>${escapeHtml(t.name)} Hcp
                </div>
                <div class="kpi-val">${fmtHandicap(t.ch, 0)}</div>
                <div class="kpi-sub">${t.rating} / ${t.slope} · Par ${t.par}</div>
              </div>
            `).join('')}
          </div>
          <details>
            <summary class="muted" style="cursor:pointer; font-weight:700;">
              View Score Differentials (${st.whs.recent.length} recent rounds · ★ = counting)
            </summary>
            <table class="rank-table" style="margin-top:8px;">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Course / Tee</th>
                  <th>Score</th>
                  <th>Diff</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${[...st.whs.recent].reverse().map(r => `
                  <tr style="${r.counting ? 'background:#f0fdf4;' : ''}">
                    <td>${fmtDate(r.date)}</td>
                    <td>${escapeHtml(r.courseName)} <span class="muted">(${escapeHtml(r.tee)})</span></td>
                    <td><strong>${r.score}</strong></td>
                    <td><strong>${r.roundedDiff.toFixed(1)}</strong></td>
                    <td>${r.counting ? '<span class="delta-good">★ Counting</span>' : '<span class="muted">—</span>'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </details>
        ` : `<div class="callout">${st.whs.ruleText}.</div>`}
      </div>

      <div class="sc-toolbar">
        <div class="sc-toolbar-group"><strong>Stats Filter</strong></div>
        <div class="sc-toolbar-group">
          <select class="course-select" id="statsCourseFilter" aria-label="Filter stats by course">
            <option value="all" ${state.statsFilter === 'all' ? 'selected' : ''}>All Courses (${state.rounds.length} rds)</option>
            ${courses.map(c => {
              const cnt = state.rounds.filter(r => r.courseId === c.id).length;
              return `<option value="${escapeHtml(c.id)}" ${state.statsFilter === c.id ? 'selected' : ''}>${escapeHtml(c.name)} (${cnt})</option>`;
            }).join('')}
          </select>
        </div>
      </div>

      ${state.statsFilter === 'all' && st.courseComparison.length > 1 ? `
        <div class="card">
          <h2 class="card-title">By Course Comparison</h2>
          <table class="rank-table">
            <thead>
              <tr>
                <th>Course</th>
                <th>Rds</th>
                <th>Avg Score</th>
                <th>Avg vs Par</th>
                <th>Best</th>
              </tr>
            </thead>
            <tbody>
              ${st.courseComparison.map(cc => {
                const avgS = cc.scores18.length ? (cc.scores18.reduce((a,b)=>a+b,0)/cc.scores18.length).toFixed(1) : '—';
                const avgTp = cc.toPars18.length ? fmtDelta(cc.toPars18.reduce((a,b)=>a+b,0)/cc.toPars18.length, 1) : '—';
                const best = cc.scores18.length ? Math.min(...cc.scores18) : '—';
                return `
                  <tr>
                    <td><strong>${escapeHtml(cc.course.name)}</strong></td>
                    <td>${cc.rounds}</td>
                    <td>${avgS}</td>
                    <td>${avgTp}</td>
                    <td>${best}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : ''}

      <div class="card">
        <h2 class="card-title">
          <span>Overview</span>
          <span class="muted">${st.nFiltered} rounds · ${st.dist.total} holes</span>
        </h2>
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">18-Hole Avg</div>
            <div class="kpi-val">${st.avg18 ? st.avg18.toFixed(1) : '—'}</div>
            <div class="kpi-sub">${st.avgToPar18 !== null ? fmtDelta(st.avgToPar18, 1) + ' vs par' : 'No 18h rounds yet'}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Best Round</div>
            <div class="kpi-val">${st.best18 ?? '—'}</div>
            <div class="kpi-sub">${st.r18.filter(x => x.score < 80).length} rounds in the 70s</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Front 9 Avg</div>
            <div class="kpi-val">${st.f9Avg ? st.f9Avg.toFixed(1) : '—'}</div>
            <div class="kpi-sub">${st.f9ToPar !== null ? fmtDelta(st.f9ToPar, 2) + ' vs par' : ''}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Back 9 Avg</div>
            <div class="kpi-val">${st.b9Avg ? st.b9Avg.toFixed(1) : '—'}</div>
            <div class="kpi-sub">${st.b9ToPar !== null ? fmtDelta(st.b9ToPar, 2) + ' vs par' : ''}</div>
          </div>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Score Trend</h2>
        ${renderTrendSvg(st.r18)}
      </div>

      ${renderShotAnalytics(st)}

      ${st.dist.total ? `
        <div class="card">
          <h2 class="card-title">Scoring by Par &amp; Distribution</h2>
          ${[3, 4, 5].map(p => {
            const arr = st.parBuckets[p];
            if (!arr.length) return '';
            const avgTp = arr.reduce((a, b) => a + b, 0) / arr.length;
            const dblPct = (arr.filter(x => x >= 2).length / arr.length) * 100;
            const pctBar = Math.min(100, Math.max(8, ((avgTp + 0.5) / 1.8) * 100));
            const col = avgTp <= 0.3 ? '#16a34a' : avgTp <= 0.6 ? '#d97706' : '#dc2626';
            return `
              <div class="bar-row">
                <div class="bar-label">Par ${p} (${(p + avgTp).toFixed(2)})</div>
                <div class="bar-track"><div class="bar-fill" style="width:${pctBar}%; background:${col};"></div></div>
                <div class="bar-val">${fmtDelta(avgTp, 2)} · ${dblPct.toFixed(0)}% D+</div>
              </div>
            `;
          }).join('')}
          <div class="entry-divider"></div>
          ${distRows.map(d => {
            const pct = st.dist.total ? (d.count / st.dist.total) * 100 : 0;
            return `
              <div class="bar-row">
                <div class="bar-label">${d.label}</div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:${d.color};"></div></div>
                <div class="bar-val">${pct.toFixed(1)}% (${d.count})</div>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}

      <div class="card">
        <h2 class="card-title">
          <span>18-Hole Ranking</span>
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            ${state.statsFilter === 'all' ? `
              <select class="course-select" id="rankCourseSelect" style="font-size:11.5px;padding:3px 7px;" aria-label="Course for hole ranking">
                ${courses.map(c => `<option value="${escapeHtml(c.id)}" ${c.id === st.rankCourse.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
              </select>
            ` : ''}
            <div class="sort-pills">
              <button class="sort-pill ${state.rankSort === 'best' ? 'active' : ''}" data-sort="best" type="button">Best</button>
              <button class="sort-pill ${state.rankSort === 'worst' ? 'active' : ''}" data-sort="worst" type="button">Worst</button>
              <button class="sort-pill ${state.rankSort === 'hole' ? 'active' : ''}" data-sort="hole" type="button">1–18</button>
            </div>
          </div>
        </h2>
        ${hasRankData ? `
          <table class="rank-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Hole</th>
                <th>Avg</th>
                <th>vs Par</th>
                <th>B / P / Bg / D+</th>
              </tr>
            </thead>
            <tbody>
              ${sortedHoles.map((h, i) => {
                const cls = h.avgToPar <= 0.25 ? 'delta-good' : h.avgToPar >= 0.75 ? 'delta-bad' : 'delta-mid';
                return `
                  <tr>
                    <td>${state.rankSort === 'hole' ? h.hole : i + 1}</td>
                    <td><strong>H${h.hole}</strong> <span class="muted">P${h.par} · HCP ${h.hcp || '—'}</span></td>
                    <td>${h.avgScore !== null ? h.avgScore.toFixed(2) : '—'}</td>
                    <td class="${cls}">${h.avgToPar !== null ? fmtDelta(h.avgToPar, 2) : '—'}</td>
                    <td class="muted">${h.birdie}/${h.parC}/${h.bogey}/${h.dbl}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        ` : `<p class="muted">No rounds logged at ${escapeHtml(st.rankCourse.name)} yet.</p>`}
      </div>
    `;

    const hcpSel = document.getElementById('hcpCourseSelect');
    if (hcpSel) hcpSel.onchange = ev => { state.hcpCourseId = ev.target.value; render(); };

    document.getElementById('statsCourseFilter').onchange = ev => {
      state.statsFilter = ev.target.value;
      if (state.statsFilter !== 'all') {
        state.hcpCourseId = state.statsFilter;
        state.rankCourseId = state.statsFilter;
      }
      render();
    };

    const rankSel = document.getElementById('rankCourseSelect');
    if (rankSel) rankSel.onchange = ev => { state.rankCourseId = ev.target.value; render(); };

    main.querySelectorAll('[data-sort]').forEach(btn => {
      btn.onclick = () => { state.rankSort = btn.dataset.sort; render(); };
    });
  }

  // ---------- SCORECARD PHOTO SCANNER (GEMINI API) ----------
  function getApiKey() {
    return (localStorage.getItem(STORAGE_API_KEY) || '').trim();
  }

  function setApiKey(key) {
    const clean = (key || '').trim();
    if (clean) localStorage.setItem(STORAGE_API_KEY, clean);
    else localStorage.removeItem(STORAGE_API_KEY);
  }

  function inferTeeColor(name) {
    const n = String(name || '').toLowerCase();
    if (n.includes('black') || n.includes('champ') || n.includes('tip')) return '#1e293b';
    if (n.includes('blue')) return '#2563eb';
    if (n.includes('white')) return '#94a3b8';
    if (n.includes('gold') || n.includes('yellow') || n.includes('senior')) return '#eab308';
    if (n.includes('green')) return '#16a34a';
    if (n.includes('red') || n.includes('lad') || n.includes('forward')) return '#dc2626';
    if (n.includes('silver') || n.includes('gray') || n.includes('grey')) return '#64748b';
    return '#475569';
  }

  function fileToBase64Jpeg(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read image file'));
      reader.onload = () => {
        const dataUrl = reader.result;
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 1800;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              const scale = maxDim / Math.max(w, h);
              w = Math.round(w * scale);
              h = Math.round(h * scale);
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            const jpegUrl = canvas.toDataURL('image/jpeg', 0.86);
            resolve({ data: jpegUrl.split(',')[1], mime_type: 'image/jpeg' });
          } catch (_) {
            const b64 = String(dataUrl).split(',')[1];
            resolve({ data: b64, mime_type: file.type || 'image/jpeg' });
          }
        };
        img.onerror = () => {
          const b64 = String(dataUrl).split(',')[1];
          resolve({ data: b64, mime_type: file.type || 'image/jpeg' });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function extractInteractionText(respJson) {
    if (respJson && respJson.output_text) return respJson.output_text;
    const steps = Array.isArray(respJson?.steps) ? respJson.steps : [];
    const parts = [];
    for (let i = steps.length - 1; i >= 0; i -= 1) {
      const step = steps[i];
      if (step.type === 'user_input') break;
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (let j = step.content.length - 1; j >= 0; j -= 1) {
          const item = step.content[j];
          if (item.type === 'text' && item.text) parts.push(item.text);
        }
      }
    }
    return parts.reverse().join('');
  }

  const COURSE_SCAN_SCHEMA = {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Golf course name.' },
      city: { type: 'string', description: 'City and state if visible, otherwise empty string.' },
      defaultTee: { type: 'string', description: 'Recommended standard men tee name (e.g. White or Blue).' },
      tees: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Tee color/name (e.g. Blue, White, Gold, Red).' },
            rating: { type: 'number', description: 'Course rating (e.g. 70.2). Estimate ~par if not shown.' },
            slope: { type: 'integer', description: 'Slope rating (e.g. 124). Estimate 120 if not shown.' },
            isLadies: { type: 'boolean', description: 'True if this is the forward/ladies/red tee box.' },
          },
          required: ['name', 'rating', 'slope', 'isLadies'],
        },
      },
      holes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            hole: { type: 'integer', description: 'Hole number 1 to 18.' },
            par: { type: 'integer', description: 'Mens par (3, 4, or 5).' },
            parLadies: { type: 'integer', description: 'Ladies par if shown, else same as mens par.' },
            hcp: { type: 'integer', description: 'Mens handicap/stroke index (1-18).' },
            yards: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  tee: { type: 'string' },
                  yards: { type: 'integer' },
                },
                required: ['tee', 'yards'],
              },
            },
          },
          required: ['hole', 'par', 'parLadies', 'hcp', 'yards'],
        },
      },
    },
    required: ['name', 'city', 'defaultTee', 'tees', 'holes'],
  };

  const COURSE_SCAN_PROMPT = `Extract the complete 18-hole golf course scorecard layout from the provided image(s).
Read:
1. Course name and city/state (if printed).
2. Up to 5 main tee boxes (e.g., Black, Blue, White, Gold, Red, Green) with their Course Rating and Slope (if Rating/Slope isn't printed on the image, use sensible defaults like rating = par, slope = 120).
3. All 18 holes (1 through 18) with:
   - hole (1-18)
   - par (Men's par: 3, 4, or 5)
   - parLadies (Ladies' par if printed separately, otherwise same as Men's par)
   - hcp (Men's stroke index / handicap 1-18)
   - yards: array of { tee, yards } matching the exact tee names in the tees array.
If multiple images are provided (e.g. front 9 and back 9, or yardage side and rating side), merge them into one complete 18-hole course.`;

  async function scanScorecardImages(fileList) {
    const apiKey = getApiKey();
    if (!apiKey) {
      state.scanError = 'Please save your Gemini API key above first.';
      state.editingApiKey = true;
      render();
      return;
    }

    const files = Array.from(fileList || []).filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|webp|heic|heif)$/i.test(f.name));
    if (!files.length) {
      showToast('Please select an image file');
      return;
    }

    state.scanBusy = true;
    state.scanStatusText = 'Reading scorecard with Gemini (gemini-4-hydrogen)... usually 5–10 seconds.';
    state.scanError = '';
    state.scannedCourse = null;
    render();

    try {
      const imgBlocks = [];
      for (const f of files) {
        const b = await fileToBase64Jpeg(f);
        imgBlocks.push({ type: 'image', data: b.data, mime_type: b.mime_type });
      }

      const attempts = [
        { model: 'gemini-4-hydrogen', delayMs: 0 },
        { model: 'gemini-4-hydrogen', delayMs: 2000 },
        { model: 'gemini-4-argon', delayMs: 1000 },
        { model: 'gemini-3.5-flash-lite', delayMs: 1000 },
      ];

      let respJson = null;
      let lastError = null;

      for (let i = 0; i < attempts.length; i += 1) {
        const { model, delayMs } = attempts[i];
        if (delayMs > 0) {
          state.scanStatusText = `Server busy (503) — retrying with ${model}...`;
          render();
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }

        const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            model,
            store: false,
            input: [
              { type: 'text', text: COURSE_SCAN_PROMPT },
              ...imgBlocks,
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: COURSE_SCAN_SCHEMA,
            },
          }),
        });

        const parsed = await resp.json().catch(() => ({}));
        if (resp.ok) {
          respJson = parsed;
          break;
        }

        const msg = parsed?.error?.message || JSON.stringify(parsed) || `HTTP ${resp.status}`;
        lastError = new Error(`HTTP ${resp.status} (${model}): ${msg}`);

        // Only retry/fallback on transient server overload or rate-limit errors
        if (![429, 500, 502, 503, 504].includes(resp.status)) {
          throw lastError;
        }
      }

      if (!respJson) {
        throw lastError || new Error('Gemini servers are temporarily overloaded (HTTP 503). Please try again in a minute.');
      }

      const text = extractInteractionText(respJson);
      if (!text) throw new Error('Empty response from Gemini API.');
      const raw = JSON.parse(text);

      if (!Array.isArray(raw.holes) || raw.holes.length < 9) {
        throw new Error('Could not detect hole data in this image. Try a clearer, flat photo of the scorecard.');
      }

      // Normalize into app course schema
      const holeMap = new Map();
      for (const h of raw.holes) {
        const num = Number(h.hole);
        if (num >= 1 && num <= 18) {
          const yObj = {};
          if (Array.isArray(h.yards)) {
            for (const pair of h.yards) {
              if (pair && pair.tee && pair.yards) yObj[pair.tee] = Number(pair.yards);
            }
          }
          holeMap.set(num, {
            hole: num,
            par: Math.min(6, Math.max(3, Number(h.par) || 4)),
            parLadies: Math.min(6, Math.max(3, Number(h.parLadies) || Number(h.par) || 4)),
            hcp: Math.min(18, Math.max(1, Number(h.hcp) || num)),
            yards: yObj,
          });
        }
      }
      const holes = [];
      for (let i = 1; i <= 18; i += 1) {
        holes.push(holeMap.get(i) || { hole: i, par: 4, parLadies: 4, hcp: i, yards: {} });
      }

      const rawTees = Array.isArray(raw.tees) && raw.tees.length
        ? raw.tees
        : [{ name: 'White', rating: 70.0, slope: 120, isLadies: false }];

      const tees = rawTees.map(t => {
        const tn = String(t.name || 'White').trim();
        const outY = holes.slice(0, 9).reduce((a, h) => a + (h.yards[tn] || 0), 0);
        const inY = holes.slice(9).reduce((a, h) => a + (h.yards[tn] || 0), 0);
        return {
          name: tn,
          color: inferTeeColor(tn),
          rating: Number(t.rating) || 70.0,
          slope: Math.round(Number(t.slope) || 120),
          isLadies: Boolean(t.isLadies) || tn.toLowerCase() === 'red',
          out: outY,
          in: inY,
          yards: outY + inY,
        };
      });

      const name = String(raw.name || 'Scanned Course').trim();
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `course-${Date.now()}`;
      const defTee = tees.some(t => t.name === raw.defaultTee) ? raw.defaultTee : tees[0].name;

      state.scannedCourse = {
        id,
        name,
        city: String(raw.city || '').trim(),
        defaultTee: defTee,
        builtIn: false,
        tees,
        holes,
      };
      showToast(`Scanned ${name}! Review & save below.`);
    } catch (err) {
      state.scanError = `Scan failed: ${err.message || err}`;
    } finally {
      state.scanBusy = false;
      render();
    }
  }

  // ---------- COURSES TAB ----------
  function renderCoursesTab(main) {
    const courses = allCourses();
    const savedKey = getApiKey();
    const showKeyInput = !savedKey || state.editingApiKey;
    const sc = state.scannedCourse;

    main.innerHTML = `
      <div class="card">
        <h2 class="card-title">
          <span>Scan New Course Scorecard</span>
          ${savedKey && !state.editingApiKey ? `
            <span class="muted">
              <strong style="color:#166534;">✓ Key Saved</strong> ·
              <button class="btn btn-sm" id="changeKeyBtn" type="button">Key</button>
            </span>
          ` : ''}
        </h2>

        ${showKeyInput ? `
          <div style="margin-bottom:10px;">
            <div class="muted" style="margin-bottom:6px;">
              Paste your <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Gemini API key</a> once
              (stored privately on this device only, never uploaded to GitHub):
            </div>
            <div class="key-row">
              <input id="geminiKeyInput" type="password" placeholder="AIza..." value="${escapeHtml(savedKey)}" autocomplete="off" />
              <button class="btn btn-sm btn-primary" id="saveKeyBtn" type="button">Save Key</button>
              ${savedKey ? `<button class="btn btn-sm btn-danger" id="clearKeyBtn" type="button">Clear</button>` : ''}
            </div>
          </div>
        ` : ''}

        <label class="scan-dropzone" id="scanDropzone">
          <strong style="font-size:14.5px; color:#14532d;">📷 Drop or Tap to Scan Scorecard Photo(s)</strong>
          <span class="muted">Opens Camera / Photo Library on iPhone · Select 1 photo (full card) or 2 photos (Front 9 + Back 9)</span>
          <input id="scanPhotoInput" type="file" accept="image/*" multiple style="display:none;" ${state.scanBusy ? 'disabled' : ''} />
        </label>

        ${state.scanBusy ? `
          <div class="scan-status loading">${escapeHtml(state.scanStatusText || 'Reading scorecard with Gemini...')}</div>
        ` : ''}

        ${state.scanError ? `
          <div class="scan-status error">${escapeHtml(state.scanError)}</div>
        ` : ''}

        ${sc ? `
          <div class="scan-preview">
            <div class="section-label" style="color:#14532d;">Scanned Course Preview — Verify Before Saving</div>
            <div class="form-grid">
              <div class="form-field">
                <label for="scPreviewName">Course Name</label>
                <input id="scPreviewName" type="text" value="${escapeHtml(sc.name)}" />
              </div>
              <div class="form-field">
                <label for="scPreviewCity">City / State</label>
                <input id="scPreviewCity" type="text" value="${escapeHtml(sc.city)}" />
              </div>
            </div>
            <div class="round-chips" style="margin-bottom:10px;">
              ${sc.tees.map(t => `
                <span class="chip good">
                  <span class="tee-swatch" style="background:${escapeHtml(t.color)};display:inline-block;margin-right:3px;vertical-align:middle;"></span>${escapeHtml(t.name)} ${t.yards ? t.yards + 'y' : ''} (${t.rating}/${t.slope})
                </span>
              `).join('')}
            </div>
            <div class="sc-scroll">
              <table class="rank-table" style="min-width:520px; font-size:11.5px;">
                <thead>
                  <tr>
                    <th>Holes</th>
                    ${sc.holes.slice(0, 9).map(h => `<th>${h.hole}</th>`).join('')}
                    <th>Out</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Par</strong></td>
                    ${sc.holes.slice(0, 9).map(h => `<td>${h.par}</td>`).join('')}
                    <td><strong>${sc.holes.slice(0, 9).reduce((a, b) => a + b.par, 0)}</strong></td>
                  </tr>
                  <tr>
                    <td class="muted">HCP</td>
                    ${sc.holes.slice(0, 9).map(h => `<td class="muted">${h.hcp}</td>`).join('')}
                    <td>—</td>
                  </tr>
                </tbody>
              </table>
              <table class="rank-table" style="min-width:520px; font-size:11.5px; margin-top:6px;">
                <thead>
                  <tr>
                    <th>Holes</th>
                    ${sc.holes.slice(9).map(h => `<th>${h.hole}</th>`).join('')}
                    <th>In (Tot)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Par</strong></td>
                    ${sc.holes.slice(9).map(h => `<td>${h.par}</td>`).join('')}
                    <td><strong>${sc.holes.slice(9).reduce((a, b) => a + b.par, 0)} (${sc.holes.reduce((a, b) => a + b.par, 0)})</strong></td>
                  </tr>
                  <tr>
                    <td class="muted">HCP</td>
                    ${sc.holes.slice(9).map(h => `<td class="muted">${h.hcp}</td>`).join('')}
                    <td>—</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-primary" id="savePlayScannedBtn" type="button">Save &amp; Play Course</button>
              <button class="btn" id="saveScannedBtn" type="button">Save to Library</button>
              <button class="btn btn-danger" id="discardScannedBtn" type="button">Discard</button>
            </div>
          </div>
        ` : ''}
      </div>

      <div class="card">
        <h2 class="card-title">
          <span>Your Golf Courses (${courses.length})</span>
          <label class="btn btn-sm" style="cursor:pointer;">
            Import Course JSON
            <input id="importCourseInput" type="file" accept="application/json" style="display:none;" />
          </label>
        </h2>
        <div class="round-list">
          ${courses.map(c => {
            const parT = courseParTotals(c, false);
            const rds = state.rounds.filter(r => r.courseId === c.id).length;
            return `
              <div class="round-item" style="cursor:default;">
                <div>
                  <div class="round-date">${escapeHtml(c.name)}</div>
                  <div class="round-meta">${escapeHtml(c.city || '')} · Par ${parT.total} (Out ${parT.out} / In ${parT.in}) · ${rds} round${rds === 1 ? '' : 's'}</div>
                  <div class="round-chips">
                    ${c.tees.map(t => `
                      <span class="chip">
                        <span class="tee-swatch" style="background:${escapeHtml(t.color || '#94a3b8')};display:inline-block;margin-right:3px;vertical-align:middle;"></span>${escapeHtml(t.name)} ${t.yards ? t.yards + 'y' : ''} (${t.rating}/${t.slope})
                      </span>
                    `).join('')}
                  </div>
                  <div style="margin-top:8px; display:flex; gap:6px; flex-wrap:wrap;">
                    <button class="btn btn-sm btn-primary" data-play-course="${escapeHtml(c.id)}" type="button">Play Course</button>
                    <button class="btn btn-sm" data-export-course="${escapeHtml(c.id)}" type="button">Export JSON</button>
                    ${!c.builtIn ? `<button class="btn btn-sm btn-danger" data-del-course="${escapeHtml(c.id)}" type="button">Delete</button>` : ''}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card">
        <details id="addCourseDetails">
          <summary style="cursor:pointer; font-weight:700; font-size:14.5px; color:#14532d;">
            + Add New Custom Course (Quick 18-Hole Builder)
          </summary>
          <form id="addCourseForm" style="margin-top:12px;">
            <div class="form-grid">
              <div class="form-field">
                <label for="ncName">Course Name *</label>
                <input id="ncName" type="text" required placeholder="e.g. Duke University GC" />
              </div>
              <div class="form-field">
                <label for="ncCity">City / State</label>
                <input id="ncCity" type="text" placeholder="e.g. Durham, NC" />
              </div>
              <div class="form-field">
                <label for="ncTee">Tee Box</label>
                <select id="ncTee">
                  <option value="Blue">Blue</option>
                  <option value="White" selected>White</option>
                  <option value="Gold">Gold</option>
                  <option value="Red">Red</option>
                  <option value="Black">Black</option>
                  <option value="Green">Green</option>
                </select>
              </div>
              <div class="form-field">
                <label for="ncRating">Course Rating *</label>
                <input id="ncRating" type="number" step="0.1" value="70.5" required />
              </div>
              <div class="form-field">
                <label for="ncSlope">Slope Rating *</label>
                <input id="ncSlope" type="number" step="1" value="125" required />
              </div>
            </div>

            <div class="section-label">18 Holes — Par &amp; Optional Yards</div>
            <div class="hole-builder-grid">
              ${Array.from({ length: 18 }, (_, i) => `
                <div class="hb-cell">
                  <div class="hb-head">Hole ${i + 1}</div>
                  <div class="hb-inputs">
                    <select data-hb-par="${i + 1}" aria-label="Hole ${i + 1} Par">
                      <option value="3">P3</option>
                      <option value="4" selected>P4</option>
                      <option value="5">P5</option>
                    </select>
                    <input type="number" data-hb-yds="${i + 1}" placeholder="Yds" min="50" max="750" aria-label="Hole ${i + 1} Yards" />
                  </div>
                </div>
              `).join('')}
            </div>
            <button class="btn btn-primary" type="submit">Save Course to Library</button>
          </form>
        </details>
      </div>
    `;

    const changeKeyBtn = document.getElementById('changeKeyBtn');
    if (changeKeyBtn) {
      changeKeyBtn.onclick = () => { state.editingApiKey = !state.editingApiKey; render(); };
    }
    const saveKeyBtn = document.getElementById('saveKeyBtn');
    if (saveKeyBtn) {
      saveKeyBtn.onclick = () => {
        const val = document.getElementById('geminiKeyInput').value.trim();
        setApiKey(val);
        state.editingApiKey = false;
        state.scanError = '';
        showToast(val ? 'Gemini API key saved on this device' : 'API key cleared');
        render();
      };
    }
    const clearKeyBtn = document.getElementById('clearKeyBtn');
    if (clearKeyBtn) {
      clearKeyBtn.onclick = () => {
        setApiKey('');
        state.editingApiKey = true;
        showToast('API key removed');
        render();
      };
    }

    const scanInput = document.getElementById('scanPhotoInput');
    if (scanInput) {
      scanInput.onchange = ev => {
        if (ev.target.files && ev.target.files.length) scanScorecardImages(ev.target.files);
      };
    }

    const dropzone = document.getElementById('scanDropzone');
    if (dropzone) {
      dropzone.ondragover = ev => { ev.preventDefault(); dropzone.classList.add('dragover'); };
      dropzone.ondragleave = () => dropzone.classList.remove('dragover');
      dropzone.ondrop = ev => {
        ev.preventDefault();
        dropzone.classList.remove('dragover');
        if (ev.dataTransfer?.files?.length) scanScorecardImages(ev.dataTransfer.files);
      };
    }

    const commitScanned = playNow => {
      if (!state.scannedCourse) return;
      const nameInput = document.getElementById('scPreviewName');
      const cityInput = document.getElementById('scPreviewCity');
      const updated = { ...state.scannedCourse };
      if (nameInput && nameInput.value.trim()) {
        updated.name = nameInput.value.trim();
        updated.id = updated.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || updated.id;
      }
      if (cityInput) updated.city = cityInput.value.trim();

      const idx = state.customCourses.findIndex(x => x.id === updated.id);
      if (idx >= 0) state.customCourses[idx] = updated;
      else state.customCourses.push(updated);
      saveCustomCourses();

      state.scannedCourse = null;
      if (playNow) {
        state.activeRound = createBlankRound(updated.id);
        state.hcpCourseId = updated.id;
        saveActiveRound();
        state.tab = 'scorecard';
        showToast(`Saved & opened ${updated.name}!`);
      } else {
        showToast(`Saved ${updated.name} to library!`);
      }
      render();
    };

    const savePlayBtn = document.getElementById('savePlayScannedBtn');
    if (savePlayBtn) savePlayBtn.onclick = () => commitScanned(true);
    const saveScBtn = document.getElementById('saveScannedBtn');
    if (saveScBtn) saveScBtn.onclick = () => commitScanned(false);
    const discardScBtn = document.getElementById('discardScannedBtn');
    if (discardScBtn) {
      discardScBtn.onclick = () => { state.scannedCourse = null; state.scanError = ''; render(); };
    }

    main.querySelectorAll('[data-play-course]').forEach(btn => {
      btn.onclick = () => {
        const cid = btn.dataset.playCourse;
        state.activeRound = createBlankRound(cid);
        state.hcpCourseId = cid;
        saveActiveRound();
        state.tab = 'scorecard';
        showToast(`Ready to play ${getCourse(cid).name}`);
        render();
      };
    });

    main.querySelectorAll('[data-export-course]').forEach(btn => {
      btn.onclick = () => {
        const c = getCourse(btn.dataset.exportCourse);
        triggerDownload(`${c.id}_course.json`, JSON.stringify(c, null, 2), 'application/json');
        showToast(`Exported ${c.name} JSON`);
      };
    });

    main.querySelectorAll('[data-del-course]').forEach(btn => {
      btn.onclick = () => {
        const c = getCourse(btn.dataset.delCourse);
        if (!confirm(`Delete custom course "${c.name}"?`)) return;
        state.customCourses = state.customCourses.filter(x => x.id !== c.id);
        saveCustomCourses();
        showToast('Custom course deleted');
        render();
      };
    });

    document.getElementById('importCourseInput').onchange = async ev => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const list = Array.isArray(parsed) ? parsed : [parsed];
        let count = 0;
        for (const c of list) {
          if (c && c.id && c.name && Array.isArray(c.holes) && c.holes.length === 18 && Array.isArray(c.tees) && c.tees.length) {
            c.builtIn = false;
            const idx = state.customCourses.findIndex(x => x.id === c.id);
            if (idx >= 0) state.customCourses[idx] = c;
            else state.customCourses.push(c);
            count += 1;
          }
        }
        if (!count) throw new Error('Invalid course schema');
        saveCustomCourses();
        showToast(`Imported ${count} course(s)!`);
        render();
      } catch (_) {
        showToast('Invalid course JSON file');
      }
    };

    document.getElementById('addCourseForm').onsubmit = ev => {
      ev.preventDefault();
      const name = document.getElementById('ncName').value.trim();
      if (!name) return;
      const city = document.getElementById('ncCity').value.trim();
      const teeName = document.getElementById('ncTee').value;
      const rating = parseFloat(document.getElementById('ncRating').value) || 70.0;
      const slope = parseInt(document.getElementById('ncSlope').value, 10) || 125;
      const teeColorMap = { Black: '#1e293b', Blue: '#2563eb', White: '#94a3b8', Gold: '#eab308', Green: '#16a34a', Red: '#dc2626' };

      const holes = [];
      let outY = 0, inY = 0;
      for (let i = 1; i <= 18; i += 1) {
        const par = parseInt(main.querySelector(`[data-hb-par="${i}"]`).value, 10) || 4;
        const yds = parseInt(main.querySelector(`[data-hb-yds="${i}"]`).value, 10) || 0;
        if (i <= 9) outY += yds; else inY += yds;
        holes.push({
          hole: i, par, parLadies: par, hcp: i,
          yards: yds ? { [teeName]: yds } : {},
        });
      }

      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `course-${Date.now()}`;
      const newCourse = {
        id, name, city, defaultTee: teeName, builtIn: false,
        tees: [{
          name: teeName,
          color: teeColorMap[teeName] || '#94a3b8',
          rating, slope,
          isLadies: teeName === 'Red',
          out: outY, in: inY, yards: outY + inY,
        }],
        holes,
      };

      const idx = state.customCourses.findIndex(x => x.id === id);
      if (idx >= 0) state.customCourses[idx] = newCourse;
      else state.customCourses.push(newCourse);
      saveCustomCourses();
      showToast(`Added ${name}!`);
      render();
    };
  }

  // ---------- EXPORT TAB ----------
  function buildCsv() {
    const cols = [
      'round_id','date','course','tee','hole','par_mens','par_ladies','handicap',
      'score','to_par','tee_shot','second_shot','third_shot','sand','approach','putt','penalty',
    ];
    const esc = v => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [cols.join(',')];
    const sorted = [...state.rounds].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    for (const r of sorted) {
      const course = getCourse(r.courseId);
      const teeObj = getTeeObj(course, r.tee);
      for (const c of course.holes) {
        const e = r.holes?.[String(c.hole)];
        if (!e || typeof e.score !== 'number') continue;
        const holePar = getHolePar(c, teeObj);
        const row = [
          r.id,
          r.date,
          course.name,
          teeObj.name,
          c.hole,
          c.par,
          c.parLadies || c.par,
          c.hcp || '',
          e.score,
          e.score - holePar,
          e.teeShot || '',
          holePar >= 4 ? (e.secondShot || '') : '',
          holePar === 5 ? (e.thirdShot || '') : '',
          e.sand || '',
          e.approach || '',
          typeof e.putt === 'number' ? e.putt : '',
          typeof e.penalty === 'number' ? e.penalty : '',
        ];
        lines.push(row.map(esc).join(','));
      }
    }
    return lines.join('\n') + '\n';
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderExportTab(main) {
    main.innerHTML = `
      <div class="card">
        <h2 class="card-title">Export Your Golf Data</h2>
        <p class="muted" style="margin-top:0;">
          Download all <strong>${state.rounds.length} rounds</strong> across all courses as a hole-by-hole CSV
          or a complete JSON backup (includes saved rounds &amp; custom courses).
        </p>
        <div style="display:flex; flex-direction:column; gap:8px; max-width:420px;">
          <button class="btn btn-primary btn-block" id="exportCsvBtn" type="button">
            Download CSV (golf_scores.csv)
          </button>
          <button class="btn btn-block" id="exportJsonBtn" type="button">
            Download JSON Backup
          </button>
          <label class="btn btn-block" style="cursor:pointer;">
            Import JSON Backup
            <input id="importJsonInput" type="file" accept="application/json" style="display:none;" />
          </label>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Reset Data</h2>
        <button class="btn btn-danger" id="resetSeedBtn" type="button">
          Reset to Original 12 Hillandale Rounds
        </button>
      </div>
    `;

    document.getElementById('exportCsvBtn').onclick = () => {
      triggerDownload(`golf_scores_${todayIso()}.csv`, buildCsv(), 'text/csv;charset=utf-8');
      showToast('CSV downloaded');
    };

    document.getElementById('exportJsonBtn').onclick = () => {
      const payload = { rounds: state.rounds, customCourses: state.customCourses };
      triggerDownload(`golf_backup_${todayIso()}.json`, JSON.stringify(payload, null, 2), 'application/json');
      showToast('JSON backup downloaded');
    };

    document.getElementById('importJsonInput').onchange = async ev => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const incomingRounds = Array.isArray(parsed) ? parsed : (parsed.rounds || []);
        const incomingCourses = Array.isArray(parsed?.customCourses) ? parsed.customCourses : [];

        const cMap = new Map(state.customCourses.map(c => [c.id, c]));
        for (const c of incomingCourses) if (c && c.id) cMap.set(c.id, c);
        state.customCourses = [...cMap.values()];
        saveCustomCourses();

        const rMap = new Map(state.rounds.map(r => [r.id, r]));
        let added = 0;
        for (const r of incomingRounds) {
          if (r && r.id && r.holes) {
            if (!rMap.has(r.id)) added += 1;
            rMap.set(r.id, normalizeRound(r));
          }
        }
        state.rounds = [...rMap.values()].sort((a, b) => a.date.localeCompare(b.date));
        saveRounds();
        showToast(`Imported ${incomingRounds.length} rounds (${added} new)`);
        render();
      } catch (_) {
        showToast('Invalid JSON file');
      }
    };

    document.getElementById('resetSeedBtn').onclick = () => {
      if (confirm('Replace all saved rounds with the original 12 imported Hillandale rounds?')) {
        state.rounds = JSON.parse(JSON.stringify(SEED_ROUNDS));
        saveRounds();
        showToast('Reset to 12 Hillandale rounds');
        render();
      }
    };
  }

  // ---------- Nav & Service Worker ----------
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.onclick = () => {
      state.tab = btn.dataset.tab;
      render();
    };
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  render();
})();
