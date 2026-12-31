/* Calcoli dell'app: lettura dell'export, regole sui tempi, giri, tabelle.
   Tutti i tempi sono in millesimi di secondo (interi). Nessun accesso alla pagina. */
(function (root) {
  'use strict';
  const LIMITE = 120000;   // oltre 120 s: DNF
  const RANGE = 9000;      // +/- 9 s dal riferimento

  // ---------- lettura del CSV ----------
  function dividi(testo, sep) {
    const righe = []; let riga = [], campo = '', q = false;
    for (let i = 0; i < testo.length; i++) {
      const c = testo[i];
      if (q) {
        if (c === '"') { if (testo[i + 1] === '"') { campo += '"'; i++; } else q = false; }
        else campo += c;
      } else if (c === '"') q = true;
      else if (c === sep) { riga.push(campo); campo = ''; }
      else if (c === '\n') { riga.push(campo); righe.push(riga); riga = []; campo = ''; }
      else if (c !== '\r') campo += c;
    }
    if (campo || riga.length) { riga.push(campo); righe.push(riga); }
    return righe.map(r => r.map(x => x.trim()));
  }

  // "35,807" "35.807" "1:02,345" -> millesimi; vuoto o illeggibile -> 0
  function millesimi(s) {
    s = String(s || '').replace(/\s/g, '');
    if (!s) return 0;
    const m = s.match(/^(?:(\d+):)?(?:(\d+):)?(\d+)(?:[.,](\d+))?$/);
    if (!m) return 0;
    const ore = m[2] !== undefined ? +m[1] : 0;
    const min = m[2] !== undefined ? +m[2] : (m[1] !== undefined ? +m[1] : 0);
    const dec = Math.round(+('0.' + (m[4] || '0')) * 1000);
    return (ore * 3600 + min * 60 + +m[3]) * 1000 + dec;
  }

  function oraDelGiorno(s) {
    const m = String(s || '').match(/(\d+):(\d+)(?::(\d+)(?:[.,](\d+))?)?\s*([AP]M)?/i);
    if (!m) return null;
    let h = +m[1];
    if (m[5]) h = h % 12 + (/p/i.test(m[5]) ? 12 : 0);
    return (h * 3600 + +m[2] * 60 + +(m[3] || 0)) * 1000 + Math.round(+('0.' + (m[4] || 0)) * 1000);
  }

  function leggi(testo) {
    testo = testo.replace(/^\uFEFF/, '');
    if (testo.startsWith('PK')) throw new Error('This is an Excel file. Use the original CSV exported by the timing app.');
    const intest = testo.split('\n').find(r => /bib/i.test(r) && /finish/i.test(r));
    if (!intest) throw new Error('No "Bib#" and "Finish Time" columns found. Check that this is the export from the timing app.');
    const sep = [',', ';', '\t'].sort((a, b) => intest.split(b).length - intest.split(a).length)[0];
    const righe = dividi(testo, sep);
    const h = righe.findIndex(r => r.some(c => /^bib/i.test(c)) && r.some(c => /finish/i.test(c)));
    if (h < 0) throw new Error('The columns in this file can\'t be read.');
    const col = re => righe[h].findIndex(c => re.test(c));
    const C = {
      bib: col(/^bib/i), nome: col(/^name/i), start: col(/start time/i), fine: col(/finish/i),
      s: [col(/split\s*1/i), col(/split\s*2/i), col(/split\s*3/i)], stato: col(/status/i), seq: col(/^seq/i)
    };
    const meta = {};
    for (const r of righe.slice(0, h)) if (r[0] && r[1]) meta[r[0].toLowerCase()] = r[1];
    const v = (r, i) => (i >= 0 ? r[i] || '' : '');
    let manche = righe.slice(h + 1)
      .filter(r => v(r, C.bib) || v(r, C.nome) || millesimi(v(r, C.fine)))
      .map((r, i) => ({
        id: i, bib: v(r, C.bib), nome: v(r, C.nome), ora: v(r, C.start), t: oraDelGiorno(v(r, C.start)),
        fine: millesimi(v(r, C.fine)), split: C.s.map(k => millesimi(v(r, k))),
        dnf: /^(dnf|dns|dsq|dq|nps)/i.test(v(r, C.stato)), stato: v(r, C.stato), seq: v(r, C.seq)
      }));
    if (!manche.length) throw new Error('This file contains no runs.');
    // dalla più vecchia alla più recente
    if (manche.every(m => /^\d+$/.test(m.seq))) manche.sort((a, b) => a.seq - b.seq);
    else if (manche.every(m => m.t !== null)) manche.sort((a, b) => a.t - b.t || b.id - a.id);
    else manche.reverse();
    manche.forEach((m, i) => { m.id = i; });
    return {
      manche,
      meta: {
        squadra: meta['team name'] || '', luogo: meta['start list name'] || '', sessione: meta['session #'] || '',
        data: meta['date'] || '', ora: meta['time'] || '', disciplina: meta['event'] || '',
        pista: meta['hill'] || '', neve: meta['snow conditions'] || '', meteo: meta['weather'] || ''
      }
    };
  }

  // "03/08/26" -> le letture possibili come [anno, mese, giorno]
  function dateLeggibili(s) {
    const m = String(s).match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (!m) return [];
    const a = +m[1], b = +m[2], y = m[3].length === 2 ? 2000 + +m[3] : +m[3], out = [];
    if (b >= 1 && b <= 12 && a >= 1 && a <= 31) out.push([y, b, a]);
    if (a >= 1 && a <= 12 && b >= 1 && b <= 31 && a !== b) out.push([y, a, b]);
    return out;
  }

  // ---------- atleti ----------
  function atleti(manche, nomi) {
    nomi = nomi || {};
    const perBib = {};
    for (const m of manche) if (m.bib && m.nome) (perBib[m.bib] = perBib[m.bib] || new Set()).add(m.nome);
    const lista = [], mappa = {};
    for (const m of manche) {
      const noti = m.bib && perBib[m.bib] ? [...perBib[m.bib]] : [];
      const nome = m.nome || (noti.length === 1 ? noti[0] : '');
      const k = m.bib + '|' + nome;
      if (!mappa[k]) {
        mappa[k] = { k, bib: m.bib, senzaNome: !nome, nome: nome || (nomi[k] || '').trim() || ('Bib ' + (m.bib || '?')) };
        lista.push(mappa[k]);
      }
      m.atleta = k;
    }
    const conta = {};
    lista.forEach(a => { const n = a.nome.toLowerCase(); conta[n] = (conta[n] || 0) + 1; });
    lista.forEach(a => { a.etichetta = conta[a.nome.toLowerCase()] > 1 && a.bib ? a.nome + ' (' + a.bib + ')' : a.nome; });
    return lista;
  }

  // ---------- giri: riparte chi ha già corso nel giro -> giro nuovo ----------
  function giri(manche, spostate) {
    let g = 1, visti = new Set();
    for (const m of manche) {
      if (visti.has(m.atleta)) { g++; visti = new Set(); }
      visti.add(m.atleta); m.giro = m.giroAuto = g;
    }
    for (const m of manche) {
      const n = spostate && spostate[m.id];
      if (n && !manche.some(x => x !== m && x.atleta === m.atleta && x.giro === n)) m.giro = n;
    }
    return manche.reduce((x, m) => Math.max(x, m.giro), 0);
  }

  // ---------- regole sui tempi ----------
  const mediana = v => { v = [...v].sort((a, b) => a - b); return v.length ? v[(v.length - 1) >> 1] : null; };
  const vicino = (a, b) => b !== null && Math.abs(a - b) <= RANGE;
  const possibile = x => x > 0 && x <= LIMITE;

  function riferimento(manche, scelto) {
    const buoni = manche.filter(m => possibile(m.fine) && !m.dnf).map(m => m.fine);
    if (!buoni.length) return { valore: null, primo: null, proposto: null, dubbio: false };
    const primo = buoni[0], med = mediana(buoni);
    const fuori = buoni.filter(x => !vicino(x, primo)).length;
    const proposto = buoni.find(x => vicino(x, med));
    const dubbio = fuori > buoni.length / 2 && proposto !== primo;
    return { valore: scelto || primo, primo, proposto, dubbio, fuori, totale: buoni.length };
  }

  /* opz: {intermedi:0|1|2, decisioni:{id:'dnf'|'recupera'|'tieni'}, rif, nomi, giri} */
  function elabora(manche, opz) {
    const dec = opz.decisioni || {};
    manche = manche.map(m => Object.assign({}, m));
    const lista = atleti(manche, opz.nomi);
    const nGiri = giri(manche, opz.giri);
    const rif = riferimento(manche, opz.rif);
    // riferimento degli intermedi: il primo vicino alla mediana, così un passaggio perso non lo falsa
    const rifS = [0, 1, 2].map(k => {
      const v = manche.map(m => m.split[k]).filter(possibile), med = mediana(v);
      const r = v.find(x => vicino(x, med));
      return r === undefined ? null : r;
    });
    const valida = m => !m.dnf && possibile(m.fine) && vicino(m.fine, rif.valore);
    const medAtleta = {};
    lista.forEach(a => { medAtleta[a.k] = mediana(manche.filter(m => m.atleta === a.k && valida(m)).map(m => m.fine)) || rif.valore; });

    for (const m of manche) {
      m.causa = m.fine === 0 ? 'no time'
        : m.fine > LIMITE ? 'over 120 s'
        : m.dnf ? 'DNF from timer'
        : !vicino(m.fine, rif.valore) ? 'out of range' : '';
      // un arrivo finito nella colonna di un intermedio?
      m.recupero = null;
      if (m.causa && m.causa !== 'DNF from timer' && rif.valore !== null) {
        const att = medAtleta[m.atleta];
        m.split.forEach((x, k) => {
          if (!possibile(x) || !vicino(x, rif.valore)) return;
          if (k < opz.intermedi && rifS[k] !== null && Math.abs(x - rifS[k]) <= Math.abs(x - att)) return;
          if (!m.recupero || Math.abs(x - att) < Math.abs(m.recupero.valore - att)) m.recupero = { colonna: k, valore: x };
        });
      }
      const d = dec[m.id];
      m.puoTenere = !!m.causa && !m.recupero && possibile(m.fine);
      let fino = 3;
      m.finale = m.causa ? null : m.fine; m.nota = '';
      if (m.causa) {
        if (d === 'recupera' && m.recupero) {
          m.finale = m.recupero.valore; fino = m.recupero.colonna;
          m.nota = 'finish from Split ' + (fino + 1);
        } else if (d === 'tieni' && m.puoTenere) { m.finale = m.fine; m.nota = 'kept manually'; }
        else m.nota = m.causa;
      }
      m.esitoDnf = m.finale === null;
      m.s = m.split.map((x, k) => (k < opz.intermedi && k < fino && possibile(x) && vicino(x, rifS[k]) &&
        (m.finale === null || x < m.finale)) ? x : null);
      if (m.s[0] !== null && m.s[1] !== null && m.s[1] <= m.s[0]) m.s[1] = null;
      m.daConfermare = !!m.recupero && !d;
    }
    return { manche, atleti: lista, nGiri, rif, daConfermare: manche.filter(m => m.daConfermare) };
  }

  // quanti intermedi sembra avere la sessione
  function suggerisci(manche) {
    const pieni = k => manche.filter(m => possibile(m.split[k])).length > manche.length / 3;
    return pieni(1) ? 2 : pieni(0) ? 1 : 0;
  }

  // ---------- tabelle ----------
  const meno = (a, b) => (a === null || b === null ? null : a - b);
  function sezioni(n) {
    const f = { titolo: 'Finish', v: m => m.finale };
    if (n === 0) return [f];
    const s1 = { titolo: 'Split 1', v: m => m.s[0] };
    if (n === 1) return [s1, { titolo: 'Split 1 - Finish', v: m => meno(m.finale, m.s[0]) }, f];
    return [s1, { titolo: 'Split 1 - Split 2', v: m => meno(m.s[1], m.s[0]) }, { titolo: 'Split 2', v: m => m.s[1] },
      { titolo: 'Split 2 - Finish', v: m => meno(m.finale, m.s[1]) }, f];
  }

  // righe: [{nome, m|null}] -> tempo, distacco e posizione. Un DNF resta in tabella ma fuori classifica.
  function tabella(titolo, prima, righe, n) {
    const sez = sezioni(n);
    const val = sez.map(s => righe.map(r => (r.m ? s.v(r.m) : null)));
    const inGara = righe.map(r => !!r.m && !r.m.esitoDnf);
    const best = val.map(c => { const x = c.filter((t, i) => t !== null && inGara[i]); return x.length ? Math.min(...x) : null; });
    return {
      titolo, prima, sezioni: sez.map((s, k) => ({ titolo: s.titolo, best: best[k] })),
      righe: righe.map((r, i) => ({
        nome: r.nome, vuota: !r.m, dnf: !!r.m && r.m.esitoDnf, nota: r.m ? r.m.nota : '',
        celle: val.map((c, k) => {
          const t = c[i], ok = t !== null && inGara[i];
          return { t, diff: ok ? t - best[k] : null, rank: ok ? 1 + c.filter((x, j) => x !== null && inGara[j] && x < t).length : null };
        })
      }))
    };
  }

  function tabelle(ris, n) {
    const perAtleta = ris.atleti.map(a => tabella(a.etichetta, 'Run',
      Array.from({ length: ris.nGiri }, (_, i) => ({ nome: String(i + 1), m: ris.manche.find(m => m.atleta === a.k && m.giro === i + 1) || null })), n));
    const perGiro = Array.from({ length: ris.nGiri }, (_, i) => {
      const corsi = ris.manche.filter(m => m.giro === i + 1);
      const assenti = ris.atleti.filter(a => !corsi.some(m => m.atleta === a.k));
      const et = k => ris.atleti.find(a => a.k === k).etichetta;
      return tabella('Run ' + (i + 1), 'Athlete', corsi.map(m => ({ nome: et(m.atleta), m })).concat(assenti.map(a => ({ nome: a.etichetta, m: null }))), n);
    });
    // migliori tempi: per ogni atleta il migliore di ogni sezione, con il giro in cui l'ha fatto
    const sez = sezioni(n), valide = ris.manche.filter(m => !m.esitoDnf);
    const righe = ris.atleti.map(a => ({
      nome: a.etichetta,
      celle: sez.map(s => valide.filter(m => m.atleta === a.k && s.v(m) !== null)
        .reduce((b, m) => (b === null || s.v(m) < b.t ? { t: s.v(m), giro: m.giro } : b), null))
    }));
    const best = sez.map((s, k) => { const v = righe.map(r => r.celle[k]).filter(Boolean).map(c => c.t); return v.length ? Math.min(...v) : null; });
    const fin = sez.length - 1, T = r => (r.celle[fin] ? r.celle[fin].t : Infinity);
    righe.sort((a, b) => (T(a) === T(b) ? 0 : T(a) - T(b)));
    return { perAtleta, perGiro, migliori: { sezioni: sez.map(s => s.titolo), best, righe } };
  }

  // ---------- formato ----------
  const tempo = ms => (ms === null || ms === undefined ? '' : (Math.round(ms / 10) / 100).toFixed(2).replace('.', ','));
  const grezzo = ms => (ms / 1000).toFixed(3).replace('.', ',');

  const api = { leggi, elabora, tabelle, suggerisci, dateLeggibili, giri, atleti, tempo, grezzo, millesimi, LIMITE, RANGE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Tempi = api;
})(typeof self !== 'undefined' ? self : this);
