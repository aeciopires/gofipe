// gofipe UI: cascading selects, current price and price history chart.
// Self-contained: no framework, no chart library, no CDN.
'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);

  const typeSel = $('typeSelect');
  const brandSel = $('brandSelect');
  const modelSel = $('modelSelect');
  const yearSel = $('yearSelect');
  const progress = $('progress');
  const statusEl = $('status');
  const resultBox = $('resultBox');
  const resPrice = $('resPrice');
  const resDesc = $('resDesc');
  const resRef = $('resRef');
  const fuelCode = $('fuelCode');
  const codeFipeEl = $('codeFipe');
  const btnLoadHistory = $('btnLoadHistory');
  const historyFigure = $('historyFigure');
  const historyChart = $('historyChart');
  const historySummary = $('historySummary');
  const historyTable = $('historyTable');
  const snackbar = $('snackbar');
  const snackbarText = $('snackbarText');

  const placeholders = new Map([
    [brandSel, 'Select a brand'],
    [modelSel, 'Select a model'],
    [yearSel, 'Select a year'],
  ]);

  // ---------- Status, progress and errors ----------

  let pending = 0;
  function busy(on) {
    pending = Math.max(0, pending + (on ? 1 : -1));
    progress.hidden = pending === 0;
    resultBox.setAttribute('aria-busy', String(pending > 0));
  }

  // Polite announcement for screen readers (loading states, results).
  const announce = (msg) => { statusEl.textContent = msg; };

  function showError(msg) {
    snackbarText.textContent = msg;
    snackbar.hidden = false;
  }
  const hideError = () => { snackbar.hidden = true; };
  $('snackbarClose').addEventListener('click', hideError);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideError(); });

  // ---------- API ----------

  // Builds "/api/<endpoint>?a=1&b=2" with every value URL-encoded.
  const apiURL = (endpoint, params) => `/api/${endpoint}?${new URLSearchParams(params)}`;

  const httpMessages = {
    400: 'invalid request',
    404: 'not found in the FIPE table',
    429: 'too many requests to the FIPE API, try again in a minute',
    502: 'the FIPE API is unavailable',
    504: 'the FIPE API took too long to answer',
  };

  // Each step (brands, models, ...) keeps its own AbortController: a new
  // request cancels the previous one of the same step, so a slow, stale
  // answer can never overwrite the data of a newer selection.
  const controllers = {};
  async function fetchJSON(step, url) {
    controllers[step]?.abort();
    const ctrl = new AbortController();
    controllers[step] = ctrl;
    busy(true);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(httpMessages[res.status] || `HTTP ${res.status}`);
      return await res.json();
    } finally {
      busy(false);
      if (controllers[step] === ctrl) delete controllers[step];
    }
  }

  // Cancels in-flight requests of the given steps (their selects were reset).
  const cancel = (...steps) => steps.forEach((s) => controllers[s]?.abort());

  const isAbort = (err) => err?.name === 'AbortError';

  // Wraps an async action: reports errors once, ignores canceled requests.
  const guarded = (fn, what) => async () => {
    hideError();
    try {
      await fn();
    } catch (err) {
      if (isAbort(err)) return;
      showError(`Could not load ${what}: ${err.message}.`);
      announce('');
    }
  };

  // Session cache, so going back and forth does not call the backend again.
  const localCache = new Map();
  async function cachedJSON(step, key, url) {
    if (localCache.has(key)) return localCache.get(key);
    const data = await fetchJSON(step, url);
    localCache.set(key, data);
    return data;
  }

  // ---------- Selects ----------

  function resetSelect(sel) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholders.get(sel);
    sel.replaceChildren(opt);
    sel.disabled = true;
  }

  function populateSelect(sel, items) {
    resetSelect(sel);
    for (const it of Array.isArray(items) ? items : []) {
      const opt = document.createElement('option');
      opt.value = it.code ?? '';
      opt.textContent = it.name ?? '';
      sel.append(opt);
    }
    sel.disabled = sel.options.length <= 1;
  }

  function hideResult() {
    resultBox.hidden = true;
    clearHistory();
  }

  const params = () => ({
    type: typeSel.value,
    brandId: brandSel.value,
    modelId: modelSel.value,
    yearId: yearSel.value,
  });

  async function loadBrands() {
    cancel('brands', 'models', 'years', 'price', 'history');
    [brandSel, modelSel, yearSel].forEach(resetSelect);
    hideResult();
    const { type } = params();
    announce('Loading brands…');
    const data = await cachedJSON('brands', `brands:${type}`, apiURL('brands', { type }));
    if (typeSel.value !== type) return;
    populateSelect(brandSel, data);
    announce(`${brandSel.options.length - 1} brands available.`);
  }

  async function loadModels() {
    cancel('models', 'years', 'price', 'history');
    [modelSel, yearSel].forEach(resetSelect);
    hideResult();
    const { type, brandId } = params();
    if (!brandId) return;
    announce('Loading models…');
    const data = await cachedJSON('models', `models:${type}:${brandId}`, apiURL('models', { type, brandId }));
    if (brandSel.value !== brandId) return;
    populateSelect(modelSel, data);
    announce(`${modelSel.options.length - 1} models available.`);
  }

  async function loadYears() {
    cancel('years', 'price', 'history');
    resetSelect(yearSel);
    hideResult();
    const { type, brandId, modelId } = params();
    if (!modelId) return;
    announce('Loading years…');
    const data = await cachedJSON('years', `years:${type}:${brandId}:${modelId}`, apiURL('years', { type, brandId, modelId }));
    if (modelSel.value !== modelId) return;
    populateSelect(yearSel, data);
    announce(`${yearSel.options.length - 1} years available.`);
  }

  // ---------- Price ----------

  const selectedText = (sel) => sel.options[sel.selectedIndex]?.textContent ?? '';

  async function loadPrice() {
    cancel('price', 'history');
    hideResult();
    const p = params();
    if (!p.yearId) return;
    announce('Loading price…');
    const data = await fetchJSON('price', apiURL('price', p));
    if (yearSel.value !== p.yearId) return;

    resPrice.textContent = data.price || 'N/A';
    resDesc.textContent = `${data.brand || selectedText(brandSel)} – ${data.model || selectedText(modelSel)}${data.modelYear ? ` (${modelYearText(data.modelYear)})` : ''}`;
    fuelCode.textContent = data.fuel ? `${data.fuel}${data.fuelAcronym ? ` (${data.fuelAcronym})` : ''}` : '–';
    codeFipeEl.textContent = data.codeFipe || '–';
    resRef.textContent = data.referenceMonth || '–';
    resultBox.hidden = false;
    announce(`FIPE price: ${resPrice.textContent}, ${resDesc.textContent}.`);
  }

  // FIPE uses model year 32000 for brand-new ("zero km") vehicles.
  const modelYearText = (year) => (year === 32000 ? '0 km' : String(year));

  // ---------- Price history ----------

  // The public FIPE API (no subscription token) only returns the last 3
  // months of history, so the UI always asks for 3 and offers no choice.
  const HISTORY_MONTHS = 3;

  // parsePrice converts "R$ 71.229,00" into 71229, with the same rules as the
  // backend's parseFipePrice: the last of "," or "." is the decimal separator,
  // and "71.229" (dots in groups of three) is a whole number.
  function parsePrice(text) {
    const m = String(text ?? '').match(/[0-9][0-9.,]*/);
    if (!m) return null;
    let s = m[0];
    const dot = s.lastIndexOf('.');
    const comma = s.lastIndexOf(',');
    if (dot >= 0 && comma >= 0) {
      s = comma > dot ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', '');
    } else if (comma >= 0) {
      s = s.replaceAll(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replaceAll('.', '');
    }
    const n = Number.parseFloat(s);
    return Number.isFinite(n) ? n : null;
  }

  const ptMonths = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  // parseMonth accepts "novembro de 2026", "11/2026" and "2026-11".
  function parseMonth(text) {
    const s = String(text ?? '').trim().toLowerCase().replace('marco', 'março');
    let m = s.match(/^(\d{1,2})\/(\d{4})$/);
    if (m) return new Date(Number(m[2]), Number(m[1]) - 1, 1);
    m = s.match(/^(\d{4})-(\d{1,2})$/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, 1);
    m = s.match(/^(\p{L}+)\s+de\s+(\d{4})$/u);
    if (m && ptMonths.includes(m[1])) return new Date(Number(m[2]), ptMonths.indexOf(m[1]), 1);
    return null;
  }

  const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' });

  // toEntries returns the history oldest first. The API answers newest
  // first; when every month is parseable, the dates decide the order.
  function toEntries(history) {
    const entries = history.map((it) => ({
      label: it.referenceMonth || '',
      date: parseMonth(it.referenceMonth),
      value: parsePrice(it.price),
      price: it.price || '',
    }));
    if (entries.every((e) => e.date)) {
      entries.sort((a, b) => a.date - b.date);
    } else {
      entries.reverse();
    }
    return entries;
  }

  let chartEntries = null; // data of the chart on screen, redrawn on resize

  function clearHistory() {
    chartEntries = null;
    historyFigure.hidden = true;
    historyChart.replaceChildren();
    historyTable.replaceChildren();
    historySummary.textContent = '';
  }

  async function loadHistory() {
    cancel('history');
    const p = params();
    if (!p.yearId) return;
    announce('Loading price history…');
    btnLoadHistory.disabled = true;
    try {
      const data = await fetchJSON('history', apiURL('priceHistory', { ...p, months: HISTORY_MONTHS }));
      if (yearSel.value !== p.yearId) return;
      const entries = toEntries(Array.isArray(data?.history) ? data.history : []);
      renderHistory(entries);
    } finally {
      btnLoadHistory.disabled = false;
    }
  }

  function renderHistory(entries) {
    clearHistory();
    if (!entries.length) {
      showError('No price history is available for this vehicle.');
      return;
    }

    for (const e of entries) {
      const tr = document.createElement('tr');
      const month = document.createElement('td');
      month.textContent = e.label || '–';
      const price = document.createElement('td');
      price.textContent = e.price || '–';
      tr.append(month, price);
      historyTable.append(tr);
    }

    const valid = entries.filter((e) => e.value !== null);
    const first = valid[0];
    const last = valid.at(-1);
    let summary = `${entries.length} month${entries.length === 1 ? '' : 's'}`;
    if (first && last && valid.length > 1 && first.value > 0) {
      const change = ((last.value - first.value) / first.value) * 100;
      const pct = new Intl.NumberFormat('en', { maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(change);
      summary += `, from ${first.price} (${first.label}) to ${last.price} (${last.label}): ${pct}%.`;
    } else if (last) {
      summary += `: ${last.price} (${last.label}).`;
    }
    historySummary.textContent = summary;

    historyFigure.hidden = false; // visible first: drawChart measures its width
    chartEntries = valid.length ? entries : null;
    if (chartEntries) historyChart.append(drawChart(chartEntries));
    announce(`Price history loaded. ${summary}`);
  }

  // ---------- SVG line chart ----------

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svg(name, attrs = {}, text) {
    const el = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    if (text !== undefined) el.textContent = text;
    return el;
  }

  // niceTicks returns about `count` round values covering [lo, hi].
  function niceTicks(lo, hi, count = 4) {
    if (lo === hi) {
      const pad = Math.abs(lo) * 0.05 || 1;
      lo -= pad;
      hi += pad;
    }
    const raw = (hi - lo) / count;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((f) => f * pow).find((s) => s >= raw);
    // Integer steps (no float accumulation): the last tick is always >= hi.
    const first = Math.floor(lo / step);
    const last = Math.ceil(hi / step);
    const ticks = [];
    for (let i = first; i <= last; i++) ticks.push(i * step);
    return ticks;
  }

  // The SVG is drawn at the real width of its container, so its 12px text
  // stays readable on phones (a scaled viewBox would shrink it).
  function drawChart(entries) {
    const W = Math.max(280, Math.round(historyChart.clientWidth || 640));
    const H = W < 480 ? 220 : 260;
    const pad = { top: 16, right: 16, bottom: 36, left: 88 };
    const values = entries.map((e) => e.value).filter((v) => v !== null);
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const yMin = ticks[0];
    const yMax = ticks.at(-1);
    const x = (i) => (entries.length === 1
      ? pad.left + (W - pad.left - pad.right) / 2
      : pad.left + (i * (W - pad.left - pad.right)) / (entries.length - 1));
    const y = (v) => pad.top + ((yMax - v) * (H - pad.top - pad.bottom)) / (yMax - yMin);

    const root = svg('svg', {
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': 'Line chart of the monthly FIPE price',
      'aria-describedby': 'historySummary',
    });

    for (const t of ticks) {
      root.append(
        svg('line', { class: 'chart__grid', x1: pad.left, x2: W - pad.right, y1: y(t), y2: y(t) }),
        svg('text', { class: 'chart__axis-label', x: pad.left - 8, y: y(t) + 4, 'text-anchor': 'end' }, brl.format(t)),
      );
    }

    // One month label per ~80px, so they never overlap; the first and last
    // labels are aligned to the plot edges so they are never cut off.
    const every = Math.ceil(entries.length / Math.max(2, Math.floor((W - pad.left - pad.right) / 80)));
    const lastIdx = entries.length - 1;
    entries.forEach((e, i) => {
      if (i % every !== 0 && i !== lastIdx) return;
      if (i !== lastIdx && lastIdx - i < every) return; // too close to the last label
      let anchor = 'middle';
      if (entries.length > 1 && i === 0) anchor = 'start';
      if (entries.length > 1 && i === lastIdx) anchor = 'end';
      const label = e.date ? shortMonth.format(e.date) : e.label;
      root.append(svg('text', { class: 'chart__axis-label', x: x(i), y: H - 12, 'text-anchor': anchor }, label));
    });

    const pts = entries.map((e, i) => (e.value === null ? null : [x(i), y(e.value)])).filter(Boolean);
    if (pts.length > 1) {
      const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
      const base = y(yMin).toFixed(1);
      root.append(
        svg('path', { class: 'chart__area', d: `${line} L${pts.at(-1)[0].toFixed(1)},${base} L${pts[0][0].toFixed(1)},${base} Z` }),
        svg('path', { class: 'chart__line', d: line }),
      );
    }
    entries.forEach((e, i) => {
      if (e.value === null) return;
      const dot = svg('circle', { class: 'chart__point', cx: x(i), cy: y(e.value), r: 4 });
      dot.append(svg('title', {}, `${e.label}: ${e.price}`));
      root.append(dot);
    });
    return root;
  }

  let lastChartWidth = 0;
  new ResizeObserver(() => {
    const w = Math.round(historyChart.clientWidth);
    if (!chartEntries || w === lastChartWidth || w === 0) return;
    lastChartWidth = w;
    historyChart.replaceChildren(drawChart(chartEntries));
  }).observe(historyChart);

  // ---------- Theme (light / dark) ----------

  // Dark is the default theme (theme.js); the user's choice is saved in
  // localStorage. The picker shows both themes, with the active one checked.
  const themeRadios = document.querySelectorAll('input[name="theme"]');
  const activeTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

  function syncTheme() {
    const theme = activeTheme();
    themeRadios.forEach((r) => { r.checked = r.value === theme; });
    // Keeps the browser UI (mobile address bar) in the theme's surface color.
    const surface = getComputedStyle(document.body).backgroundColor;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', surface));
  }

  themeRadios.forEach((radio) => radio.addEventListener('change', () => {
    if (!radio.checked) return;
    document.documentElement.dataset.theme = radio.value;
    try { localStorage.setItem('gofipe-theme', radio.value); } catch { /* storage blocked: theme lasts for this page only */ }
    syncTheme();
    announce(`${radio.value === 'dark' ? 'Dark' : 'Light'} theme.`);
  }));
  syncTheme();

  // ---------- Filterable combobox ----------
  //
  // A native <select> only jumps to the first option that STARTS with the
  // letters typed quickly, and restarts after a short pause, so "h" then "r"
  // lands on a word starting with "r". The combobox below filters the list
  // with everything typed so far instead (ARIA 1.2 combobox with a listbox
  // popup, "list autocomplete with automatic selection" pattern):
  //   - case, accents and punctuation are ignored: "hr", "hrv" and "HR-V" match "HR-V";
  //   - several words must all match: "amarok 4x4";
  //   - results that start with the text come first;
  //   - the first result is active, Enter picks it; arrows, Page Up/Down,
  //     Ctrl+Home/End (with the list open), Escape and the mouse also work
  //     (plain Home/End move the text cursor, as in any text field).
  // The hidden <select> stays the source of truth: the combobox reads its
  // options, writes its value and fires its "change" event, so the rest of
  // app.js keeps working with select.value.

  // fold: "Citroën HR-V" -> "citroen hr-v" (lower case, no accents).
  const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  // compact: only letters and digits, "HR-V 1.8" -> "hrv18".
  const compact = (s) => fold(s).replace(/[^\p{L}\p{N}]/gu, '');

  function tokensOf(query) {
    return fold(query).split(/\s+/).map(compact).filter(Boolean);
  }

  // Appends text to el, wrapping the parts that match the tokens in <mark>.
  function highlight(el, text, tokens) {
    const map = []; // index in the compact text -> index in the original text
    let flat = '';
    for (let i = 0; i < text.length; i++) {
      for (const ch of compact(text[i])) {
        flat += ch;
        map.push(i);
      }
    }
    const ranges = tokens
      .map((t) => flat.indexOf(t))
      .map((at, k) => (at < 0 ? null : [map[at], map[at + tokens[k].length - 1] + 1]))
      .filter(Boolean)
      .sort((a, b) => a[0] - b[0]);
    let pos = 0;
    for (const [from, to] of ranges) {
      if (from < pos) continue; // overlapping match
      el.append(text.slice(pos, from));
      const mark = document.createElement('mark');
      mark.textContent = text.slice(from, to);
      el.append(mark);
      pos = to;
    }
    el.append(text.slice(pos));
  }

  function combobox(select) {
    const field = select.closest('.combobox');
    const input = field.querySelector('[role="combobox"]');
    const popup = field.querySelector('.combobox__popup');
    const list = popup.querySelector('[role="listbox"]');
    const empty = popup.querySelector('.combobox__empty');
    let items = [];  // every option: { value, text, flat, words }
    let shown = [];  // items currently in the list, in display order
    let active = -1; // index in `shown` of the active (highlighted) option
    let countTimer;

    const isOpen = () => !popup.hidden;
    const chosenText = () => (select.value ? select.options[select.selectedIndex]?.textContent ?? '' : '');

    // Re-reads the options of the <select> (after app.js filled or reset it).
    function sync() {
      items = [...select.options].filter((o) => o.value).map((o) => ({
        value: o.value,
        text: o.textContent,
        flat: compact(o.textContent),
        words: fold(o.textContent).split(/[^\p{L}\p{N}]+/u).filter(Boolean),
      }));
      input.disabled = select.disabled;
      input.placeholder = select.options[0]?.value === '' ? select.options[0].textContent : '';
      input.value = chosenText();
      close();
    }

    function filter(tokens) {
      if (!tokens.length) return items;
      const first = tokens[0];
      const rank = (it) => {
        if (it.flat.startsWith(first)) return 0;
        if (it.words.some((w) => compact(w).startsWith(first))) return 1;
        return 2;
      };
      return items
        .filter((it) => tokens.every((t) => it.flat.includes(t)))
        .map((it) => ({ it, r: rank(it) }))
        .sort((a, b) => a.r - b.r) // stable: keeps the FIPE order inside each rank
        .map(({ it }) => it);
    }

    function render(query) {
      const tokens = tokensOf(query);
      shown = filter(tokens);
      const lis = shown.map((it, i) => {
        const li = document.createElement('li');
        li.id = `${list.id}-${i}`;
        li.setAttribute('role', 'option');
        li.dataset.index = String(i);
        if (it.value === select.value) li.classList.add('is-chosen');
        highlight(li, it.text, tokens);
        return li;
      });
      list.replaceChildren(...lis);
      list.hidden = shown.length === 0;
      empty.hidden = shown.length > 0;

      clearTimeout(countTimer);
      countTimer = setTimeout(() => {
        if (isOpen()) announce(shown.length ? `${shown.length} result${shown.length === 1 ? '' : 's'}.` : 'No matches.');
      }, 500);
      return tokens.length > 0;
    }

    function setActive(i) {
      list.querySelector('[aria-selected="true"]')?.removeAttribute('aria-selected');
      active = shown.length ? Math.max(0, Math.min(i, shown.length - 1)) : -1;
      if (active < 0) {
        input.removeAttribute('aria-activedescendant');
        return;
      }
      const li = list.children[active];
      li.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', li.id);
      li.scrollIntoView({ block: 'nearest' });
    }

    function open(query = '') {
      popup.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      const filtered = render(query);
      // Typing: the best match is active. Opening: start from the chosen value.
      setActive(filtered ? 0 : Math.max(0, shown.findIndex((it) => it.value === select.value)));
    }

    function close() {
      popup.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
      clearTimeout(countTimer);
    }

    function choose(it) {
      input.value = it.text;
      close();
      if (select.value !== it.value) {
        select.value = it.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    // Leaving the field without choosing restores the chosen value's text.
    function cancel() {
      close();
      input.value = chosenText();
    }

    input.addEventListener('input', () => open(input.value));
    input.addEventListener('focus', () => input.select());
    input.addEventListener('click', () => {
      if (!isOpen()) {
        input.select();
        open();
      }
    });
    input.addEventListener('blur', cancel);

    input.addEventListener('keydown', (e) => {
      const page = 8;
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          if (!isOpen()) open();
          else if (!e.altKey) setActive(active + 1);
          break;
        case 'ArrowUp':
          e.preventDefault();
          if (isOpen()) setActive(active - 1);
          break;
        case 'PageDown':
          if (isOpen()) { e.preventDefault(); setActive(active + page); }
          break;
        case 'PageUp':
          if (isOpen()) { e.preventDefault(); setActive(active - page); }
          break;
        case 'Home':
          if (isOpen() && e.ctrlKey) { e.preventDefault(); setActive(0); }
          break;
        case 'End':
          if (isOpen() && e.ctrlKey) { e.preventDefault(); setActive(shown.length - 1); }
          break;
        case 'Enter':
          if (isOpen()) {
            e.preventDefault();
            if (active >= 0) choose(shown[active]);
          }
          break;
        case 'Escape':
          if (isOpen()) {
            e.preventDefault();
            cancel();
            input.select();
          }
          break;
        default:
      }
    });

    // mousedown would blur the input (and close the list) before the click.
    popup.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      const li = e.target.closest('[role="option"]');
      if (li) choose(shown[Number(li.dataset.index)]);
    });

    // app.js fills, resets, enables and disables the <select>: follow it.
    new MutationObserver(sync).observe(select, { childList: true, attributes: true, attributeFilter: ['disabled'] });
    select.addEventListener('change', () => { input.value = chosenText(); });
    sync();
  }

  [typeSel, brandSel, modelSel, yearSel].forEach(combobox);

  // ---------- Events ----------

  $('searchForm').addEventListener('submit', (e) => e.preventDefault());
  typeSel.addEventListener('change', guarded(loadBrands, 'brands'));
  brandSel.addEventListener('change', guarded(loadModels, 'models'));
  modelSel.addEventListener('change', guarded(loadYears, 'years'));
  yearSel.addEventListener('change', guarded(loadPrice, 'the price'));
  btnLoadHistory.addEventListener('click', guarded(loadHistory, 'the price history'));

  guarded(loadBrands, 'brands')();
});
