(function () {
  'use strict';
  const T = self.Tempi, $ = s => document.querySelector(s), CHIAVE = 'tempi-sci-sessione';
  const vista = $('#vista'), barra = $('#barra'), file = $('#file');
  const MESI = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dataLunga = d => d[2] + ' ' + MESI[d[1] - 1] + ' ' + d[0];
  let S = null;            // stato della sessione aperta
  let passo = 'inizio', tab = 0, errore = '', pdf = null;

  // crea elementi senza mai interpretare il testo del file come HTML
  function el(tag, attr, ...figli) {
    const e = document.createElement(tag);
    for (const k in attr || {}) {
      if (k === 'on') for (const ev in attr.on) e.addEventListener(ev, attr.on[ev]);
      else if (k === 'class') e.className = attr[k];
      else if (attr[k] === true) e.setAttribute(k, '');
      else if (attr[k] !== false && attr[k] !== null && attr[k] !== undefined) e.setAttribute(k, attr[k]);
    }
    for (const f of figli.flat(3)) if (f !== null && f !== undefined && f !== false) e.append(f);
    return e;
  }
  const btn = (testo, fn, attr) => el('button', { type: 'button', on: { click: fn }, ...(attr || {}) }, testo);

  function salva() { try { if (S) localStorage.setItem(CHIAVE, JSON.stringify({ S, passo })); else localStorage.removeItem(CHIAVE); } catch (e) { /* memoria piena o vietata: si continua */ } }
  const calcola = () => T.elabora(S.manche, { intermedi: S.intermedi || 0, decisioni: S.decisioni, rif: S.rif, nomi: S.nomi, giri: S.giri });
  function cambia(fn) { fn(); pdf = null; salva(); disegna(true); }
  function vai(p) { passo = p; tab = 0; pdf = null; salva(); disegna(); }

  function apriTesto(testo) {
    try {
      const f = T.leggi(testo), date = T.dateLeggibili(f.meta.data);
      S = {
        manche: f.manche, meta: { ...f.meta, note: '' }, date, dataScelta: date.length === 1 ? 0 : null,
        intermedi: null, quali: 'entrambe', decisioni: {}, nomi: {}, giri: {}, rif: null, rifVisto: false
      };
      errore = ''; vai('domande');
    } catch (e) { errore = e.message; S = null; passo = 'inizio'; salva(); disegna(); }
  }
  async function apriFile(f) {
    if (!f) return;
    const b = await f.arrayBuffer(); let t;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { t = new TextDecoder('windows-1252').decode(b); }
    apriTesto(t);
  }
  file.addEventListener('change', () => { apriFile(file.files[0]); file.value = ''; });
  $('#nuovo').addEventListener('click', () => file.click());

  // ---------- schermate ----------
  function inizio() {
    vista.append(
      self.TempiLogo && el('img', { class: 'logo', src: TempiLogo.dati, width: TempiLogo.w, height: TempiLogo.h, alt: 'Aleš Sever High Performance Training' }),
      el('section', {}, el('h2', {}, 'Open the timing export'),
        el('p', { class: 'sec' }, 'Use the original CSV file, with no changes and no Excel step. It stays on your device.'),
        errore && el('p', { class: 'errore', role: 'alert' }, errore),
        btn('Choose CSV file', () => file.click(), { class: 'pieno' })));
  }

  function scelte(opz, attuale, fn, fila) {
    return el('div', { class: 'scelte' + (fila ? ' fila' : '') }, opz.map(([v, t, s]) =>
      btn([t, s && el('small', {}, s)], () => cambia(() => fn(v)), { 'aria-pressed': String(attuale === v) })));
  }

  function domande() {
    const sug = T.suggerisci(S.manche), m = S.meta;
    vista.append(
      el('section', {}, el('h2', {}, 'How were the times measured?'),
        el('p', { class: 'sec' }, S.manche.length + ' starts found. The data looks like: ' + ['only finish time', 'with 1 split', 'with 2 splits'][sug] + '.'),
        scelte([[0, 'Only finish time'], [1, 'With 1 split'], [2, 'With 2 splits']], S.intermedi, v => { S.intermedi = v; S.decisioni = {}; }, true)),
      S.date.length > 1 && el('section', {}, el('h2', {}, 'What was the date?'),
        el('p', { class: 'sec' }, 'The timing app wrote ' + m.data + '.'),
        scelte(S.date.map((d, i) => [i, dataLunga(d)]), S.dataScelta, v => { S.dataScelta = v; }, true)),
      el('section', {}, el('h2', {}, 'Which tables do you want in the PDF?'),
        scelte([['atleta', 'By athlete', 'One table per athlete, one row per run'], ['giro', 'By run', 'One table per run, one row per athlete'],
          ['entrambe', 'Both', 'In the same PDF']], S.quali, v => { S.quali = v; })),
      el('details', {}, el('summary', {}, 'Session details (optional)'),
        [['luogo', 'Place'], ['squadra', 'Team'], ['disciplina', 'Event'], ['pista', 'Slope'], ['neve', 'Snow'], ['meteo', 'Weather'], ['note', 'Notes']].map(([k, t]) =>
          el('label', {}, t, el('input', { value: m[k] || '', autocomplete: 'off', on: { input: e => { m[k] = e.target.value; pdf = null; salva(); } } })))));
    const manca = S.intermedi === null ? 'Choose how the times were measured.' : S.date.length > 1 && S.dataScelta === null ? 'Choose the date.' : '';
    piede(manca, btn('Continue', () => vai('controlli'), { class: 'pieno', disabled: !!manca }));
  }

  const scheda = (m, r) => el('dl', { class: 'dati' },
    [['Start', m.ora], ['Run', m.giro], ['Finish', m.fine ? T.grezzo(m.fine) : '0'],
      ...m.split.map((x, i) => ['Split ' + (i + 1), x ? T.grezzo(x) : '0']), m.stato && ['Status', m.stato]]
      .filter(Boolean).map(([a, b]) => [el('dt', {}, a), el('dd', {}, String(b))]));

  function controlli() {
    const r = calcola(), et = k => r.atleti.find(a => a.k === k).etichetta;
    const casi = r.manche.filter(m => m.recupero), dubbioRif = r.rif.dubbio;
    if (dubbioRif) vista.append(el('section', {}, el('h2', {}, 'The first time looks wrong'),
      el('p', {}, r.rif.fuori + ' of ' + r.rif.totale + ' times are more than 9 seconds away from the first one, ' + T.grezzo(r.rif.primo) + '. Which one should be the reference?'),
      scelte([[r.rif.proposto, T.grezzo(r.rif.proposto), 'Suggested'], [r.rif.primo, T.grezzo(r.rif.primo), 'First recorded time']], S.rifVisto ? r.rif.valore : null,
        v => { S.rif = v; S.rifVisto = true; S.decisioni = {}; }, true)));
    if (casi.length) vista.append(el('section', {}, el('h2', {}, 'Keep these times?'),
      el('p', { class: 'sec' }, 'The finish time is not valid, but one split looks like a finish. The timer may have put it in the wrong column.'),
      casi.map(m => {
        const suoi = r.manche.filter(x => x.atleta === m.atleta && !x.causa).map(x => T.tempo(x.fine));
        return el('div', { class: 'scheda' + (m.daConfermare ? ' aperta' : '') }, el('h3', {}, et(m.atleta)), scheda(m),
          el('p', { class: 'sec' }, suoi.length ? 'Other finish times: ' + suoi.join('  ') : 'No other valid finish to compare.'),
          scelte([['recupera', 'Keep ' + T.grezzo(m.recupero.valore) + ' as finish'], ['dnf', 'Mark as DNF']], S.decisioni[m.id] || null, v => { S.decisioni[m.id] = v; }, true));
      })));
    const senza = r.atleti.filter(a => a.senzaNome);
    if (senza.length) vista.append(el('section', {}, el('h2', {}, 'Bibs without a name'),
      senza.map(a => el('label', {}, 'Bib ' + (a.bib || 'missing'), el('input', { value: S.nomi[a.k] || '', placeholder: 'Athlete name', autocomplete: 'off',
        on: { input: e => { S.nomi[a.k] = e.target.value; pdf = null; salva(); } } })))));
    const auto = r.manche.filter(m => m.causa && !m.recupero);
    vista.append(el('section', {}, el('h2', {}, 'Time check'),
      el('p', { class: 'sec' }, r.manche.length + ' starts, ' + r.atleti.length + ' athletes, ' + r.nGiri + ' runs.' + (r.rif.valore ? ' Reference ' + T.tempo(r.rif.valore) + ' ±9 seconds.' : ' No valid times.')),
      el('details', { id: 'd-dnf' }, el('summary', {}, 'Other DNFs: ' + auto.length),
        auto.map(m => el('div', { class: 'riga' }, el('div', {}, el('b', {}, et(m.atleta) + ', run ' + m.giro), el('br'),
          el('span', { class: 'sec' }, m.ora + ' · Finish ' + (m.fine ? T.grezzo(m.fine) : '0') + ' · ' + m.causa)),
          m.puoTenere && btn(S.decisioni[m.id] === 'tieni' ? 'Mark as DNF' : 'Keep the time', () => cambia(() => { S.decisioni[m.id] = S.decisioni[m.id] === 'tieni' ? 'dnf' : 'tieni'; }))))),
      el('details', { id: 'd-giri' }, el('summary', {}, 'Check the runs'),
        el('p', { class: 'sec' }, 'A new run begins when an athlete who has already skied starts again. If a start is in the wrong run, move it.'),
        r.manche.map(m => el('div', { class: 'riga' }, el('div', {}, el('b', {}, et(m.atleta)), el('br'), el('span', { class: 'sec' }, m.ora)),
          el('select', { 'aria-label': 'Run for ' + et(m.atleta) + ', start ' + m.ora, on: { change: e => cambia(() => { S.giri[m.id] = +e.target.value; }) } },
            Array.from({ length: r.nGiri + 1 }, (_, i) => i + 1).map(g => el('option', { value: g, selected: g === m.giro,
              disabled: g !== m.giro && r.manche.some(x => x !== m && x.atleta === m.atleta && x.giro === g) }, 'Run ' + g))))))));
    const n = r.daConfermare.length;
    const manca = dubbioRif && !S.rifVisto ? 'Choose the reference time.' : n ? (n === 1 ? '1 time left to confirm.' : n + ' times left to confirm.') : '';
    piede(manca, el('div', { class: 'due' }, btn('Back', () => vai('domande')), btn('View tables', () => vai('tabelle'), { class: 'pieno', disabled: !!manca })));
  }

  function htmlTabella(t) {
    const nota = t.righe.some(r => r.nota);
    return el('div', { class: 'scorri', tabindex: 0, role: 'region', 'aria-label': t.titolo }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', { rowspan: 2 }, t.prima), t.sezioni.map(s => el('th', { colspan: 3 }, s.titolo)), nota && el('th', { rowspan: 2 }, 'Notes')),
        el('tr', {}, t.sezioni.map(s => [el('th', { class: 'inizio' }, T.tempo(s.best)), el('th', {}, 'Diff'), el('th', {}, 'Rank')]))),
      el('tbody', {}, t.righe.map(r => el('tr', {}, el('th', { scope: 'row' }, r.nome),
        r.celle.map((c, k) => { const f = k === r.celle.length - 1; return [el('td', { class: 'inizio' + (f ? ' fin' : '') }, f && r.dnf ? 'DNF' : T.tempo(c.t)), el('td', {}, T.tempo(c.diff)),
          el('td', { class: c.rank === 1 ? 'uno' : null }, c.rank === null ? '' : String(c.rank))]; }),
        nota && el('td', { class: 'nota inizio' }, r.nota))))));
  }
  const htmlMigliori = g => el('div', { class: 'scorri', tabindex: 0, role: 'region', 'aria-label': 'Best times' }, el('table', {},
    el('thead', {}, el('tr', {}, el('th', {}, 'Athlete'), g.sezioni.map(s => el('th', {}, s)))),
    el('tbody', {}, g.righe.map(r => el('tr', {}, el('th', { scope: 'row' }, r.nome), r.celle.map((c, k) =>
      el('td', { class: 'inizio' + (c && c.t === g.best[k] ? ' uno' : '') }, c ? T.tempo(c.t) + ' (' + c.giro + ')' : '')))))));

  function schermataTabelle() {
    const r = calcola(), t = T.tabelle(r, S.intermedi);
    const lista = [{ nome: 'Best times', nodo: () => [el('h2', {}, 'Best times'), el('p', { class: 'sec' }, 'Each athlete\'s best time in every section. Run number in brackets.'), htmlMigliori(t.migliori)] }];
    const agg = x => lista.push({ nome: x.titolo, nodo: () => [el('h2', {}, x.titolo), htmlTabella(x)] });
    if (S.quali !== 'giro') t.perAtleta.forEach(agg);
    if (S.quali !== 'atleta') t.perGiro.forEach(agg);
    tab = Math.min(tab, lista.length - 1);
    vista.append(el('nav', { class: 'tabs', 'aria-label': 'Tables' }, lista.map((x, i) => btn(x.nome, () => { tab = i; disegna(true); }, { 'aria-pressed': String(i === tab) }))),
      el('section', {}, lista[tab].nodo()));
    const pr = $('.tabs [aria-pressed=true]'), nav = $('.tabs'); if (pr) nav.scrollLeft = pr.offsetLeft - nav.clientWidth / 2 + pr.offsetWidth / 2;
    piede(errore, el('div', { class: 'due' }, btn('Back', () => { errore = ''; vai('controlli'); }), btn('Create PDF', () => creaPdf(t), { class: 'pieno' })));
  }

  async function creaPdf(t) {
    const m = S.meta, d = S.dataScelta === null ? null : S.date[S.dataScelta];
    try {
      const blob = TempiPdf.crea({ sessione: { ...m, dataTesto: d ? dataLunga(d) : m.data }, tabelle: t, quali: S.quali, intermedi: S.intermedi }, self.TempiFont);
      const iso = d ? d[0] + '-' + String(d[1]).padStart(2, '0') + '-' + String(d[2]).padStart(2, '0') : '';
      const nome = ['Times', m.luogo, iso, m.sessione].filter(Boolean).join('_').replace(/[^\p{L}\p{N}_-]+/gu, '-') + '.pdf';
      pdf = new File([blob], nome, { type: 'application/pdf' }); errore = '';
    } catch (e) { errore = 'The PDF could not be created: ' + e.message; return disegna(true); }
    const tocco = self.matchMedia && matchMedia('(pointer: coarse)').matches;
    if (tocco && navigator.canShare && navigator.canShare({ files: [pdf] })) {
      try { await navigator.share({ files: [pdf], title: pdf.name }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const u = URL.createObjectURL(pdf), a = el('a', { href: u, download: pdf.name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }

  function piede(avviso, azione) { barra.hidden = false; barra.replaceChildren(el('div', {}, avviso && el('p', { role: 'status' }, avviso), azione)); }

  function disegna(fermo) {
    const y = scrollY, aperti = [...document.querySelectorAll('details[open][id]')].map(d => d.id);
    vista.replaceChildren(); barra.hidden = true; barra.replaceChildren();
    $('#nuovo').hidden = !S;
    if (!S) passo = 'inizio';
    ({ inizio, domande, controlli, tabelle: schermataTabelle })[passo]();
    if (fermo) { aperti.forEach(i => { const d = document.getElementById(i); if (d) d.open = true; }); scrollTo(0, y); } else scrollTo(0, 0);
  }

  // ---------- avvio ----------
  try { const v = JSON.parse(localStorage.getItem(CHIAVE)); if (v && v.S && v.S.manche) { S = v.S; passo = v.passo; } } catch (e) { /* si parte da zero */ }
  try { disegna(); } catch (e) { S = null; salva(); disegna(); }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    if (document.querySelector('link[rel=manifest]')) navigator.serviceWorker.register('sw.js').catch(() => {});
    // file ricevuto dal menu Condividi (Android)
    if (new URLSearchParams(location.search).has('condiviso')) {
      history.replaceState(null, '', location.pathname);
      caches.open('tempi-condivisi').then(async c => { const r = await c.match('ultimo'); if (r) { await c.delete('ultimo'); apriFile(await r.blob()); } }).catch(() => {});
    }
  }
})();
