(() => {
  'use strict';

  const STORAGE_ROUNDS = 'hillandale_rounds_v2';
  const STORAGE_ACTIVE = 'hillandale_active_round_v2';
  const LEGACY_ROUNDS = 'hillandale_rounds_v1';

  const COURSE = window.HILLANDALE_COURSE;
  const TEES = window.HILLANDALE_TEES;
  const TEE_ORDER = ['Blue', 'White', 'Gold', 'Red'];
  const SEED_ROUNDS = window.HILLANDALE_SEED_ROUNDS;

  const SCORE_OPTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const TEE_SHOT_OPTS = ['Fairway', 'Left', 'Right', 'Up', 'Down'];
  const SECOND_SHOT_OPTS = ['A', 'B', 'C', 'F'];
  const SAND_OPTS = [1, 2, 3];
  const APPROACH_OPTS = ['Up & Down', 'Not'];
  const PUTT_OPTS = [1, 2, 3];
  const PENALTY_OPTS = [1, 2, 3];

  const state = {
    tab: 'scorecard', // 'scorecard' | 'rounds' | 'stats' | 'export'
    nineView: 'both', // 'both' | 'front' | 'back'
    rankSort: 'best', // 'best' | 'worst' | 'hole'
    rounds: loadRounds(),
    activeRound: loadActiveRound(),
  };

  if (!state.activeRound) {
    state.activeRound = createBlankRound('White');
    saveActiveRound();
  }

  // ---------- Storage ----------
  function loadRounds() {
    try {
      const raw = localStorage.getItem(STORAGE_ROUNDS) || localStorage.getItem(LEGACY_ROUNDS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          localStorage.setItem(STORAGE_ROUNDS, JSON.stringify(parsed));
          return parsed;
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
      const raw = localStorage.getItem(STORAGE_ACTIVE);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.holes) {
          if (!TEE_ORDER.includes(parsed.tee)) parsed.tee = 'White';
          return parsed;
        }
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

  function createBlankRound(tee = 'White') {
    const dt = todayIso();
    return {
      id: `${dt}_${Math.random().toString(36).slice(2, 8)}`,
      date: dt,
      tee: TEE_ORDER.includes(tee) ? tee : 'White',
      holes: {},
      isSaved: false,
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
    return val === 'Fairway' ? 'tone-good' : 'tone-warn';
  }

  function secondShotTone(val) {
    if (val === 'A') return 'tone-good';
    if (val === 'B') return 'tone-ok';
    if (val === 'C') return 'tone-warn';
    if (val === 'F') return 'tone-bad';
    return '';
  }

  function approachTone(val) {
    if (val === 'Up & Down') return 'tone-good';
    if (val === 'Not') return 'tone-warn';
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

  function getParForTee(holeObj, tee) {
    return tee === 'Red' ? holeObj.parLadies : holeObj.par;
  }

  function roundSummary(round) {
    const tee = TEE_ORDER.includes(round.tee) ? round.tee : 'White';
    let holes = 0, score = 0, par = 0;
    let f9Score = 0, f9Holes = 0, f9Par = 0;
    let b9Score = 0, b9Holes = 0, b9Par = 0;
    let fwyHit = 0, fwyTot = 0;
    let abCount = 0, secTot = 0;
    let sandSum = 0, sandHoles = 0;
    let udHit = 0, appTot = 0;
    let puttSum = 0, puttHoles = 0;
    let penSum = 0;

    for (const c of COURSE) {
      const e = round.holes?.[String(c.hole)];
      if (!e) continue;
      const holePar = getParForTee(c, tee);
      if (typeof e.score === 'number') {
        holes += 1;
        score += e.score;
        par += holePar;
        if (c.hole <= 9) { f9Holes += 1; f9Score += e.score; f9Par += holePar; }
        else { b9Holes += 1; b9Score += e.score; b9Par += holePar; }
      }
      if (e.teeShot) {
        fwyTot += 1;
        if (e.teeShot === 'Fairway') fwyHit += 1;
      }
      if (e.secondShot) {
        secTot += 1;
        if (e.secondShot === 'A' || e.secondShot === 'B') abCount += 1;
      }
      if (typeof e.sand === 'number') {
        sandSum += e.sand;
        sandHoles += 1;
      }
      if (e.approach) {
        appTot += 1;
        if (e.approach === 'Up & Down') udHit += 1;
      }
      if (typeof e.putt === 'number') {
        puttSum += e.putt;
        puttHoles += 1;
      }
      if (typeof e.penalty === 'number') {
        penSum += e.penalty;
      }
    }

    const teeInfo = TEES[tee] || TEES.White;
    const diff = holes === 18 ? ((score - teeInfo.rating) * 113) / teeInfo.slope : null;

    return {
      tee, holes, score, par, toPar: score - par,
      f9Score, f9Holes, f9Par,
      b9Score, b9Holes, b9Par,
      fwyHit, fwyTot,
      abCount, secTot,
      sandSum, sandHoles,
      udHit, appTot,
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
    // Preserve horizontal scroll offsets on scorecard tables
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
    else if (state.tab === 'export') renderExportTab(main);

    document.querySelectorAll('.sc-scroll[data-scroll-id]').forEach(el => {
      if (scrolls[el.dataset.scrollId] !== undefined) {
        el.scrollLeft = scrolls[el.dataset.scrollId];
      }
    });
  }

  function renderTopbar() {
    const sub = document.getElementById('topbarSub');
    const right = document.getElementById('topbarRight');
    const s = roundSummary(state.activeRound);
    sub.textContent = `Durham, NC · ${state.rounds.length} Saved Rounds`;
    right.innerHTML = s.holes
      ? `<div class="live-pill">${s.score} (${fmtDelta(s.toPar)}) · ${s.holes}/18</div>`
      : `<div class="live-pill">${state.activeRound.tee} Tees</div>`;
  }

  // ---------- SCORECARD TAB ----------
  function renderNineBlock(round, start, end, title, includeTotalCol) {
    const slice = COURSE.slice(start - 1, end);
    const tee = round.tee;
    const totSum = roundSummary(round);
    const outLabel = start === 1 ? 'OUT' : 'IN';

    // Calculate nine totals for each entry row
    let scoreSum = 0, scoreN = 0, parMenSum = 0, parLadSum = 0;
    let fwyHit = 0, fwyN = 0;
    let abHit = 0, secN = 0;
    let sandSum = 0, sandN = 0;
    let udHit = 0, appN = 0;
    let puttSum = 0, puttN = 0;
    let penSum = 0, penN = 0;

    for (const c of slice) {
      parMenSum += c.par;
      parLadSum += c.parLadies;
      const e = round.holes[String(c.hole)] || {};
      if (typeof e.score === 'number') { scoreSum += e.score; scoreN += 1; }
      if (e.teeShot) { fwyN += 1; if (e.teeShot === 'Fairway') fwyHit += 1; }
      if (e.secondShot) { secN += 1; if (e.secondShot === 'A' || e.secondShot === 'B') abHit += 1; }
      if (typeof e.sand === 'number') { sandSum += e.sand; sandN += 1; }
      if (e.approach) { appN += 1; if (e.approach === 'Up & Down') udHit += 1; }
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

    const teeShort = { Fairway: 'FWY', Left: 'Left', Right: 'Right', Up: 'Up', Down: 'Down' };
    const appShort = { 'Up & Down': 'U&D', Not: 'Not' };

    return `
      <div class="scorecard-card">
        <div class="scorecard-banner">
          <span>${title}</span>
          <small>${tee} Tees (${TEES[tee].rating}/${TEES[tee].slope}) · Swipe sideways on phone</small>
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
              ${(() => {
                const nineYds = slice.reduce((a, c) => a + c.yards[tee], 0);
                const tInfo = TEES[tee];
                return `
                  <tr class="row-tee row-tee-${tee.toLowerCase()} selected-tee">
                    <td class="col-label">${tee} <span style="font-weight:500;font-size:10.5px;">${tInfo.rating}/${tInfo.slope}</span></td>
                    ${slice.map(c => `<td>${c.yards[tee]}</td>`).join('')}
                    <td class="col-tot">${nineYds}</td>
                    ${includeTotalCol ? `<td class="col-tot">${tInfo.yards}</td>` : ''}
                  </tr>
                `;
              })()}

              <tr class="row-hcp">
                <td class="col-label">Handicap</td>
                ${slice.map(c => `<td>${c.hcp}</td>`).join('')}
                <td class="col-tot">—</td>
                ${includeTotalCol ? `<td class="col-tot">—</td>` : ''}
              </tr>

              <tr class="row-par-m">
                <td class="col-label">Par (Men's)</td>
                ${slice.map(c => `<td>${c.par}</td>`).join('')}
                <td class="col-tot">${parMenSum}</td>
                ${includeTotalCol ? `<td class="col-tot">71</td>` : ''}
              </tr>

              ${tee === 'Red' ? `
                <tr class="row-par-l">
                  <td class="col-label">Par (Ladies')</td>
                  ${slice.map(c => `<td>${c.parLadies}</td>`).join('')}
                  <td class="col-tot">${parLadSum}</td>
                  ${includeTotalCol ? `<td class="col-tot">72</td>` : ''}
                </tr>
              ` : ''}

              <!-- 7 Player Entry Rows -->
              <tr class="row-entry row-entry-first">
                <td class="col-label">Score (1–10)</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'score', SCORE_OPTS, e.score, scoreToneClass(e.score, getParForTee(c, tee)));
                }).join('')}
                <td class="col-tot">${scoreN ? scoreSum : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.holes ? `${totSum.score}` : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">Tee Shot</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'teeShot', TEE_SHOT_OPTS, e.teeShot, teeShotTone(e.teeShot), teeShort);
                }).join('')}
                <td class="col-tot">${fwyN ? `${fwyHit}/${fwyN}` : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.fwyTot ? `${totSum.fwyHit}/${totSum.fwyTot}` : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">2nd Shot</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'secondShot', SECOND_SHOT_OPTS, e.secondShot, secondShotTone(e.secondShot));
                }).join('')}
                <td class="col-tot">${secN ? `${abHit}/${secN}` : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.secTot ? `${totSum.abCount}/${totSum.secTot}` : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">Sand</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'sand', SAND_OPTS, e.sand, countTone(e.sand));
                }).join('')}
                <td class="col-tot">${sandN ? sandSum : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.sandHoles ? totSum.sandSum : '—'}</td>` : ''}
              </tr>

              <tr class="row-entry">
                <td class="col-label">Approach</td>
                ${slice.map(c => {
                  const e = round.holes[String(c.hole)] || {};
                  return selectCell(c.hole, 'approach', APPROACH_OPTS, e.approach, approachTone(e.approach), appShort);
                }).join('')}
                <td class="col-tot">${appN ? `${udHit}/${appN}` : '—'}</td>
                ${includeTotalCol ? `<td class="col-tot">${totSum.appTot ? `${totSum.udHit}/${totSum.appTot}` : '—'}</td>` : ''}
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
    const s = roundSummary(round);
    const isExisting = state.rounds.some(r => r.id === round.id);

    main.innerHTML = `
      <div class="sc-toolbar">
        <div class="sc-toolbar-group">
          <input class="date-input" id="roundDateInput" type="date" value="${escapeHtml(round.date)}" aria-label="Round date" />
          <div class="tee-pills" role="group" aria-label="Select tee box">
            ${TEE_ORDER.map(t => `
              <button class="tee-btn ${round.tee === t ? 'active' : ''}" data-select-tee="${t}" type="button">
                <span class="tee-swatch ${t.toLowerCase()}"></span>${t}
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
        ? renderNineBlock(round, 1, 9, 'Front Nine (Holes 1–9)', false)
        : ''}

      ${(state.nineView === 'both' || state.nineView === 'back')
        ? renderNineBlock(round, 10, 18, 'Back Nine (Holes 10–18)', true)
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
            <div class="kpi-label">2nd Shot (A / B)</div>
            <div class="kpi-val">${s.secTot ? `${Math.round((s.abCount / s.secTot) * 100)}%` : '—'}</div>
            <div class="kpi-sub">${s.secTot ? `${s.abCount}/${s.secTot} A or B` : 'Grade A / B / C / F'}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Approach / Putts</div>
            <div class="kpi-val">${s.puttHoles ? `${s.puttSum} putts` : '—'}</div>
            <div class="kpi-sub">U&amp;D: ${s.appTot ? `${s.udHit}/${s.appTot}` : '—'} · Sand: ${s.sandSum} · Pen: ${s.penSum}</div>
          </div>
        </div>
      </div>
    `;

    // Wire toolbar events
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

    // Wire dropdown entry cells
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
          const isNumeric = ['score', 'sand', 'putt', 'penalty'].includes(field);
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
        date: round.date,
        tee: round.tee,
        holes: round.holes,
      }));
      const idx = state.rounds.findIndex(r => r.id === copy.id);
      if (idx >= 0) state.rounds[idx] = copy;
      else state.rounds.push(copy);

      state.rounds.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      saveRounds();
      round.isSaved = true;
      saveActiveRound();
      showToast(`Saved ${fmtDate(copy.date)} — ${cur.score} (${fmtDelta(cur.toPar)})`);
      render();
    };

    document.getElementById('newRoundBtn').onclick = () => {
      const cur = roundSummary(round);
      const isAlreadySaved = state.rounds.some(r => r.id === round.id);
      if (cur.holes > 0 && !isAlreadySaved) {
        if (!confirm('Start a new blank scorecard? Unsaved entries on the current card will be cleared.')) {
          return;
        }
      }
      state.activeRound = createBlankRound(round.tee);
      saveActiveRound();
      showToast('Started new blank scorecard');
      render();
    };
  }

  // ---------- ROUNDS TAB ----------
  function renderRoundsTab(main) {
    const sorted = [...state.rounds].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

    if (!sorted.length) {
      main.innerHTML = `<div class="card"><p class="muted">No saved rounds yet. Enter a round on the Scorecard tab!</p></div>`;
      return;
    }

    main.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; padding: 0 2px;">
        <strong>${sorted.length} Saved Rounds</strong>
        <span class="muted">Tap any round to open in Scorecard</span>
      </div>
      <div class="round-list">
        ${sorted.map(r => {
          const s = roundSummary(r);
          const chips = [];
          if (s.f9Holes && s.b9Holes) chips.push(`Out ${s.f9Score} / In ${s.b9Score}`);
          else chips.push(`${s.holes} holes`);
          if (s.fwyTot) chips.push(`FWY ${s.fwyHit}/${s.fwyTot}`);
          if (s.secTot) chips.push(`2nd A/B ${s.abCount}/${s.secTot}`);
          if (s.appTot) chips.push(`U&D ${s.udHit}/${s.appTot}`);
          if (s.puttHoles) chips.push(`${s.puttSum} putts`);
          if (s.sandSum) chips.push(`Sand ${s.sandSum}`);
          if (s.penSum) chips.push(`Pen ${s.penSum}`);

          return `
            <div class="round-item" data-load-round="${escapeHtml(r.id)}">
              <div>
                <div class="round-date">${fmtDate(r.date)}</div>
                <div class="round-meta">${escapeHtml(s.tee)} Tees${s.diff !== null ? ` · Diff ${s.diff.toFixed(1)}` : ''}</div>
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
    `;

    const openRound = id => {
      const found = state.rounds.find(x => x.id === id);
      if (!found) return;
      state.activeRound = JSON.parse(JSON.stringify(found));
      state.activeRound.isSaved = true;
      saveActiveRound();
      state.tab = 'scorecard';
      showToast(`Loaded ${fmtDate(found.date)} into Scorecard`);
      render();
    };

    main.querySelectorAll('[data-open-id]').forEach(btn => {
      btn.onclick = ev => {
        ev.stopPropagation();
        openRound(btn.dataset.openId);
      };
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
        if (!confirm(`Delete ${fmtDate(found.date)} (${s.score})?`)) return;
        state.rounds = state.rounds.filter(x => x.id !== found.id);
        saveRounds();
        showToast('Round deleted');
        render();
      };
    });
  }

  function calculateWhsHandicap(r18) {
    // Official World Handicap System (WHS) table over most recent 20 18-hole rounds
    const recent = r18.slice(-20).map((r, idx) => ({
      ...r,
      idx,
      roundedDiff: Math.round(r.diff * 10) / 10,
      counting: false,
    }));

    const n = recent.length;
    if (n < 3) {
      return {
        index: null,
        countUsed: 0,
        adjustment: 0,
        recent,
        courseHandicaps: null,
        ruleText: `Need ${3 - n} more 18-hole round(s) for WHS Index`,
      };
    }

    let countUsed = 8;
    let adjustment = 0;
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
    const rawIndex = Math.min(54.0, avgDiff + adjustment);
    const index = Math.round(rawIndex * 10) / 10;

    // WHS Course Handicap = round(Index * (Slope / 113) + (Rating - Par))
    const courseHandicaps = {};
    for (const tName of TEE_ORDER) {
      const t = TEES[tName];
      const par = tName === 'Red' ? 72 : 71;
      courseHandicaps[tName] = Math.round(index * (t.slope / 113) + (t.rating - par));
    }

    const adjText = adjustment !== 0 ? ` (${adjustment.toFixed(1)} adj)` : '';
    const ruleText = `Lowest ${countUsed} of ${n} recent rounds${adjText} · WHS`;

    return { index, countUsed, adjustment, recent, courseHandicaps, ruleText };
  }

  function fmtHandicap(val, decimals = 1) {
    if (val === null || val === undefined || Number.isNaN(val)) return '—';
    if (val < 0) return `+${Math.abs(val).toFixed(decimals)}`;
    return val.toFixed(decimals);
  }

  // ---------- STATS TAB ----------
  function computeAllStats() {
    const r18 = [];
    let f9Sum = 0, f9N = 0, b9Sum = 0, b9N = 0;

    const parBuckets = { 3: [], 4: [], 5: [] };
    const dist = { birdie: 0, par: 0, bogey: 0, double: 0, total: 0 };

    const teeShot = Object.fromEntries(TEE_SHOT_OPTS.map(k => [k, []]));
    const secondShot = Object.fromEntries(SECOND_SHOT_OPTS.map(k => [k, []]));
    const sand = { hits: [], sum: 0 };
    const approach = Object.fromEntries(APPROACH_OPTS.map(k => [k, []]));
    const putt = { all: [], byCount: { 1: [], 2: [], 3: [] } };
    const penalty = { hits: [], sum: 0 };

    const holeMap = {};
    for (const c of COURSE) {
      holeMap[c.hole] = {
        hole: c.hole, par: c.par, hcp: c.hcp,
        scores: [], toPars: [], birdie: 0, parC: 0, bogey: 0, dbl: 0,
      };
    }

    const chronological = [...state.rounds].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    for (const r of chronological) {
      const s = roundSummary(r);
      if (s.holes === 18) r18.push({ id: r.id, date: r.date, tee: s.tee, score: s.score, toPar: s.toPar, diff: s.diff });
      if (s.f9Holes === 9) { f9Sum += s.f9Score; f9N += 1; }
      if (s.b9Holes === 9) { b9Sum += s.b9Score; b9N += 1; }

      for (const c of COURSE) {
        const e = r.holes?.[String(c.hole)];
        if (!e || typeof e.score !== 'number') continue;
        const holePar = getParForTee(c, s.tee);
        const tp = e.score - holePar;

        parBuckets[c.par].push(tp);
        dist.total += 1;
        if (tp <= -1) dist.birdie += 1;
        else if (tp === 0) dist.par += 1;
        else if (tp === 1) dist.bogey += 1;
        else dist.double += 1;

        const hm = holeMap[c.hole];
        hm.scores.push(e.score);
        hm.toPars.push(tp);
        if (tp <= -1) hm.birdie += 1;
        else if (tp === 0) hm.parC += 1;
        else if (tp === 1) hm.bogey += 1;
        else hm.dbl += 1;

        if (e.teeShot && teeShot[e.teeShot]) teeShot[e.teeShot].push(tp);
        if (e.secondShot && secondShot[e.secondShot]) secondShot[e.secondShot].push(tp);
        if (typeof e.sand === 'number') { sand.hits.push(tp); sand.sum += e.sand; }
        if (e.approach && approach[e.approach]) approach[e.approach].push(tp);
        if (typeof e.putt === 'number') {
          putt.all.push(e.putt);
          if (putt.byCount[e.putt]) putt.byCount[e.putt].push(tp);
        }
        if (typeof e.penalty === 'number') { penalty.hits.push(tp); penalty.sum += e.penalty; }
      }
    }

    const avg18 = r18.length ? r18.reduce((a, b) => a + b.score, 0) / r18.length : null;
    const best18 = r18.length ? Math.min(...r18.map(x => x.score)) : null;
    const whs = calculateWhsHandicap(r18);

    const holeStats = Object.values(holeMap).map(h => {
      const n = h.scores.length;
      const avgScore = n ? h.scores.reduce((a, b) => a + b, 0) / n : null;
      const avgToPar = n ? h.toPars.reduce((a, b) => a + b, 0) / n : null;
      return { ...h, n, avgScore, avgToPar };
    });

    return {
      nRounds: state.rounds.length,
      r18, avg18, best18, whs,
      f9Avg: f9N ? f9Sum / f9N : null,
      b9Avg: b9N ? b9Sum / b9N : null,
      parBuckets, dist,
      teeShot, secondShot, sand, approach, putt, penalty,
      holeStats,
    };
  }

  function renderTrendSvg(r18) {
    if (r18.length < 2) {
      return `<p class="muted">Save at least 2 full rounds to see your trend chart.</p>`;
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
    const teeTot = Object.values(st.teeShot).reduce((a, b) => a + b.length, 0);
    const secTot = Object.values(st.secondShot).reduce((a, b) => a + b.length, 0);
    const appTot = Object.values(st.approach).reduce((a, b) => a + b.length, 0);
    const puttTot = st.putt.all.length;

    if (!teeTot && !secTot && !appTot && !puttTot && !st.sand.hits.length && !st.penalty.hits.length) {
      return `
        <div class="card">
          <h2 class="card-title">Shot Breakdown &amp; Score Impact</h2>
          <div class="callout">
            Your 12 imported Hole19 rounds contain scores only. Once you log a round on the
            <strong>Scorecard</strong> tab using the <strong>Tee Shot</strong>, <strong>2nd Shot (A/B/C/F)</strong>,
            <strong>Sand</strong>, <strong>Approach (Up &amp; Down)</strong>, <strong>Putt</strong>, and
            <strong>Penalty</strong> dropdowns, exact strokes-saved impact will appear here automatically!
          </div>
        </div>
      `;
    }

    const fwyHit = st.teeShot.Fairway;
    const fwyMiss = [...st.teeShot.Left, ...st.teeShot.Right, ...st.teeShot.Up, ...st.teeShot.Down];
    const udArr = st.approach['Up & Down'];
    const notUdArr = st.approach.Not;

    const secColors = { A: '#16a34a', B: '#0284c7', C: '#d97706', F: '#dc2626' };

    return `
      <div class="card">
        <h2 class="card-title">Shot Breakdown &amp; Score Impact</h2>

        ${teeTot ? `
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
          ${TEE_SHOT_OPTS.map(opt => {
            const arr = st.teeShot[opt];
            if (!arr.length) return '';
            const pct = (arr.length / teeTot) * 100;
            return `
              <div class="bar-row">
                <div class="bar-label">${opt} (${arr.length})</div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:${opt === 'Fairway' ? '#16a34a' : '#d97706'};"></div></div>
                <div class="bar-val">${pct.toFixed(0)}% · ${fmtDelta(avg(arr), 2)}</div>
              </div>
            `;
          }).join('')}
        ` : ''}

        ${secTot ? `
          <div class="entry-divider"></div>
          <div class="section-label">2nd Shot Excellence (${secTot} holes)</div>
          ${SECOND_SHOT_OPTS.map(grade => {
            const arr = st.secondShot[grade];
            if (!arr.length) return '';
            const pct = (arr.length / secTot) * 100;
            return `
              <div class="bar-row">
                <div class="bar-label">Grade ${grade} (${arr.length})</div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:${secColors[grade]};"></div></div>
                <div class="bar-val">${pct.toFixed(0)}% · ${fmtDelta(avg(arr), 2)}</div>
              </div>
            `;
          }).join('')}
        ` : ''}

        ${appTot ? `
          <div class="entry-divider"></div>
          <div class="section-label">Approach — Up &amp; Down (${appTot} holes)</div>
          <div class="kpi-grid">
            <div class="kpi-box">
              <div class="kpi-label">Up &amp; Down %</div>
              <div class="kpi-val">${((udArr.length / appTot) * 100).toFixed(0)}%</div>
              <div class="kpi-sub">${udArr.length}/${appTot} converted</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">Score Impact</div>
              <div class="kpi-val">${avg(udArr) !== null ? fmtDelta(avg(udArr), 2) : '—'}</div>
              <div class="kpi-sub">When Not: ${avg(notUdArr) !== null ? fmtDelta(avg(notUdArr), 2) : '—'}</div>
            </div>
          </div>
        ` : ''}

        ${puttTot ? `
          <div class="entry-divider"></div>
          <div class="section-label">Putting (${puttTot} holes)</div>
          <div class="kpi-grid" style="margin-bottom:8px;">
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
        ` : ''}

        ${(st.sand.hits.length || st.penalty.hits.length) ? `
          <div class="entry-divider"></div>
          <div class="section-label">Sand &amp; Penalties</div>
          <div class="kpi-grid">
            <div class="kpi-box">
              <div class="kpi-label">Sand Shots</div>
              <div class="kpi-val">${st.sand.sum}</div>
              <div class="kpi-sub">${st.sand.hits.length ? `${st.sand.hits.length} holes · avg ${fmtDelta(avg(st.sand.hits), 2)}` : 'None logged'}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">Penalties</div>
              <div class="kpi-val">${st.penalty.sum}</div>
              <div class="kpi-sub">${st.penalty.hits.length ? `${st.penalty.hits.length} holes · avg ${fmtDelta(avg(st.penalty.hits), 2)}` : 'None logged'}</div>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderStatsTab(main) {
    const st = computeAllStats();
    if (!st.nRounds) {
      main.innerHTML = `<div class="card"><p class="muted">No rounds saved yet.</p></div>`;
      return;
    }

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

    main.innerHTML = `
      <div class="card">
        <h2 class="card-title">
          <span>WHS Handicap</span>
          <span class="muted">${st.whs.ruleText}</span>
        </h2>
        ${st.whs.index !== null ? `
          <div class="kpi-grid" style="margin-bottom:10px;">
            <div class="kpi-box" style="background:#dcfce7; border-color:#86efac;">
              <div class="kpi-label" style="color:#14532d;">Handicap Index</div>
              <div class="kpi-val" style="color:#14532d; font-size:26px;">${fmtHandicap(st.whs.index, 1)}</div>
              <div class="kpi-sub" style="color:#166534;">Based on ${st.whs.countUsed} lowest of ${st.whs.recent.length}</div>
            </div>
            ${TEE_ORDER.map(tName => {
              const ch = st.whs.courseHandicaps[tName];
              const t = TEES[tName];
              return `
                <div class="kpi-box">
                  <div class="kpi-label"><span class="tee-swatch ${tName.toLowerCase()}" style="display:inline-block;margin-right:4px;vertical-align:middle;"></span>${tName} Course Hcp</div>
                  <div class="kpi-val">${fmtHandicap(ch, 0)}</div>
                  <div class="kpi-sub">${t.rating} / ${t.slope}</div>
                </div>
              `;
            }).join('')}
          </div>
          <details>
            <summary class="muted" style="cursor:pointer; font-weight:700;">
              View Score Differentials (${st.whs.recent.length} recent rounds · ★ = counting)
            </summary>
            <table class="rank-table" style="margin-top:8px;">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Tee</th>
                  <th>Score</th>
                  <th>Diff</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${[...st.whs.recent].reverse().map(r => `
                  <tr style="${r.counting ? 'background:#f0fdf4;' : ''}">
                    <td>${fmtDate(r.date)}</td>
                    <td>${escapeHtml(r.tee)}</td>
                    <td><strong>${r.score}</strong></td>
                    <td><strong>${r.roundedDiff.toFixed(1)}</strong></td>
                    <td>${r.counting ? '<span class="delta-good">★ Counting</span>' : '<span class="muted">—</span>'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </details>
        ` : `
          <div class="callout">${st.whs.ruleText}.</div>
        `}
      </div>

      <div class="card">
        <h2 class="card-title">
          <span>Overview</span>
          <span class="muted">${st.nRounds} rounds · ${st.dist.total} holes</span>
        </h2>
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">18-Hole Avg</div>
            <div class="kpi-val">${st.avg18 ? st.avg18.toFixed(1) : '—'}</div>
            <div class="kpi-sub">${st.avg18 ? fmtDelta(st.avg18 - 71, 1) + ' vs Par 71' : ''}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Best Round</div>
            <div class="kpi-val">${st.best18 ?? '—'}</div>
            <div class="kpi-sub">${st.r18.filter(x => x.score < 80).length} rounds in the 70s</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Front 9 Avg</div>
            <div class="kpi-val">${st.f9Avg ? st.f9Avg.toFixed(1) : '—'}</div>
            <div class="kpi-sub">${st.f9Avg ? fmtDelta(st.f9Avg - 35, 2) + ' vs Par 35' : ''}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Back 9 Avg</div>
            <div class="kpi-val">${st.b9Avg ? st.b9Avg.toFixed(1) : '—'}</div>
            <div class="kpi-sub">${st.b9Avg ? fmtDelta(st.b9Avg - 36, 2) + ' vs Par 36' : ''}</div>
          </div>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Score Trend</h2>
        ${renderTrendSvg(st.r18)}
      </div>

      ${renderShotAnalytics(st)}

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

      <div class="card">
        <h2 class="card-title">
          <span>Hillandale 18-Hole Ranking</span>
          <div class="sort-pills">
            <button class="sort-pill ${state.rankSort === 'best' ? 'active' : ''}" data-sort="best" type="button">Best</button>
            <button class="sort-pill ${state.rankSort === 'worst' ? 'active' : ''}" data-sort="worst" type="button">Worst</button>
            <button class="sort-pill ${state.rankSort === 'hole' ? 'active' : ''}" data-sort="hole" type="button">1–18</button>
          </div>
        </h2>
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
                  <td><strong>H${h.hole}</strong> <span class="muted">P${h.par} · HCP ${h.hcp}</span></td>
                  <td>${h.avgScore !== null ? h.avgScore.toFixed(2) : '—'}</td>
                  <td class="${cls}">${h.avgToPar !== null ? fmtDelta(h.avgToPar, 2) : '—'}</td>
                  <td class="muted">${h.birdie}/${h.parC}/${h.bogey}/${h.dbl}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    main.querySelectorAll('[data-sort]').forEach(btn => {
      btn.onclick = () => {
        state.rankSort = btn.dataset.sort;
        render();
      };
    });
  }

  // ---------- EXPORT TAB ----------
  function buildCsv() {
    const cols = [
      'round_id','date','course','tee','hole','par_mens','par_ladies','handicap',
      'score','to_par','tee_shot','second_shot','sand','approach','putt','penalty',
    ];
    const esc = v => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [cols.join(',')];
    const sorted = [...state.rounds].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    for (const r of sorted) {
      const tee = TEE_ORDER.includes(r.tee) ? r.tee : 'White';
      for (const c of COURSE) {
        const e = r.holes?.[String(c.hole)];
        if (!e || typeof e.score !== 'number') continue;
        const holePar = getParForTee(c, tee);
        const row = [
          r.id,
          r.date,
          'Hillandale Golf Course (18)',
          tee,
          c.hole,
          c.par,
          c.parLadies,
          c.hcp,
          e.score,
          e.score - holePar,
          e.teeShot || '',
          e.secondShot || '',
          typeof e.sand === 'number' ? e.sand : '',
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
        <h2 class="card-title">Export Your Hillandale Data</h2>
        <p class="muted" style="margin-top:0;">
          Download all <strong>${state.rounds.length} rounds</strong> as a hole-by-hole CSV
          (with Score, Tee Shot, 2nd Shot, Sand, Approach, Putt, and Penalty columns) or JSON backup.
        </p>
        <div style="display:flex; flex-direction:column; gap:8px; max-width:420px;">
          <button class="btn btn-primary btn-block" id="exportCsvBtn" type="button">
            Download CSV (hillandale_scores.csv)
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
        <h2 class="card-title">Use Offline on Your Phone</h2>
        <ol class="muted" style="padding-left:18px; margin:0; display:flex; flex-direction:column; gap:6px;">
          <li>Host <code>hillandale-app/</code> (free on <strong>Netlify Drop</strong> or <strong>GitHub Pages</strong>, or locally via <code>python3 -m http.server 8080</code>).</li>
          <li>Open in <strong>Safari (iPhone)</strong> → <strong>Share → Add to Home Screen</strong> (or <strong>Chrome → Install App</strong> on Android).</li>
          <li>Works 100% offline on the golf course; every dropdown selection auto-saves locally.</li>
        </ol>
      </div>

      <div class="card">
        <h2 class="card-title">Reset Data</h2>
        <button class="btn btn-danger" id="resetSeedBtn" type="button">
          Reset to Original 12 Imported Rounds
        </button>
      </div>
    `;

    document.getElementById('exportCsvBtn').onclick = () => {
      triggerDownload(`hillandale_scores_${todayIso()}.csv`, buildCsv(), 'text/csv;charset=utf-8');
      showToast('CSV downloaded');
    };

    document.getElementById('exportJsonBtn').onclick = () => {
      triggerDownload(
        `hillandale_backup_${todayIso()}.json`,
        JSON.stringify(state.rounds, null, 2),
        'application/json'
      );
      showToast('JSON backup downloaded');
    };

    document.getElementById('importJsonInput').onchange = async ev => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!Array.isArray(parsed)) throw new Error('Expected array');
        const map = new Map(state.rounds.map(r => [r.id, r]));
        let added = 0;
        for (const r of parsed) {
          if (r && r.id && r.holes) {
            if (!map.has(r.id)) added += 1;
            map.set(r.id, r);
          }
        }
        state.rounds = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
        saveRounds();
        showToast(`Imported ${parsed.length} rounds (${added} new)`);
        render();
      } catch (_) {
        showToast('Invalid JSON file');
      }
    };

    document.getElementById('resetSeedBtn').onclick = () => {
      if (confirm('Replace all saved rounds with the original 12 imported Hole19 rounds?')) {
        state.rounds = JSON.parse(JSON.stringify(SEED_ROUNDS));
        saveRounds();
        showToast('Reset to 12 seed rounds');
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
