/* PDF unico: le tabelle riempiono le pagine. "By athlete" e "By run" non stanno mai sulla stessa pagina.
   Una tabella non viene spezzata, a meno che sia più lunga di una pagina intera. */
(function (root) {
  'use strict';
  const T = root.Tempi;
  const VERDE = [74, 197, 104], CAPO = [16, 42, 67], CHIARO = [226, 234, 242], INK = [16, 32, 48], GRIGIO = [96, 112, 128], LINEA = [176, 190, 204];

  function crea(dati, font) {
    const { sessione, tabelle, quali, intermedi } = dati;
    const doc = new root.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    doc.addFileToVFS('R.ttf', font.regular); doc.addFont('R.ttf', 'Tempi', 'normal');
    doc.addFileToVFS('B.ttf', font.bold); doc.addFont('B.ttf', 'Tempi', 'bold');
    doc.setProperties({ title: 'Times ' + [sessione.luogo, sessione.dataTesto].filter(Boolean).join(' ') });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12, ALTO = 28.5, SPAZIO = 4;
    const logo = root.TempiLogo, LH = 20, LW = logo ? LH * logo.w / logo.h : 0, WT = W - 2 * M - (LW ? LW + 5 : 0);
    const titoli = {};     // pagina -> titolo
    let daPagina = 1;
    let y = ALTO;

    const base = {
      theme: 'grid', margin: { left: M, right: M, top: ALTO, bottom: 12 }, rowPageBreak: 'avoid',
      styles: { font: 'Tempi', fontSize: intermedi === 2 ? 7.5 : 9, textColor: INK, lineColor: LINEA, lineWidth: 0.15, halign: 'center', valign: 'middle', cellPadding: { top: 1.25, bottom: 1.25, left: 0.8, right: 0.8 } },
      headStyles: { fillColor: CHIARO, textColor: INK, fontStyle: 'bold', lineColor: LINEA, lineWidth: 0.15 }
    };
    const capo = x => ({ fillColor: CAPO, textColor: 255, ...x });
    // il titolo è la prima riga della tabella, così resta sempre attaccato ai suoi dati
    const titolo = (testo, colonne) => [{ content: testo, colSpan: colonne, styles: { fillColor: 255, lineWidth: 0, halign: 'left', fontSize: 12, cellPadding: { top: 1, bottom: 1.2, left: 0, right: 0 } } }];
    // foglio di prova altissimo: dice quanto è alta una tabella prima di metterla in pagina
    const prova = new root.jspdf.jsPDF({ unit: 'mm', format: [W, 4000] });
    for (const [f, d, st] of [['R.ttf', font.regular, 'normal'], ['B.ttf', font.bold, 'bold']]) { prova.addFileToVFS(f, d); prova.addFont(f, 'Tempi', st); }
    const FONDO = H - base.margin.bottom;
    function metti(opz) {
      prova.autoTable({ ...base, startY: 0, margin: { ...base.margin, top: 0 }, ...opz });
      const alta = prova.lastAutoTable.finalY;
      if (y > ALTO && y + alta > FONDO) { doc.addPage(); y = ALTO; }
      doc.autoTable({ ...base, startY: y, ...opz });
      y = doc.lastAutoTable.finalY + SPAZIO;
    }

    // --- migliori tempi ---
    const mg = tabelle.migliori;
    metti({
      head: [titolo('Best times (run number in brackets)', 1 + mg.sezioni.length),
        [{ content: 'Athlete', styles: capo({ halign: 'left' }) }, ...mg.sezioni.map(s => ({ content: s, styles: capo() }))]],
      body: mg.righe.map(r => [{ content: r.nome, styles: { halign: 'left', fontStyle: 'bold' } },
        ...r.celle.map((c, k) => ({ content: c ? T.tempo(c.t) + '  (' + c.giro + ')' : '', styles: c && c.t === mg.best[k] ? { fillColor: VERDE, fontStyle: 'bold' } : {} }))]),
      columnStyles: { 0: { cellWidth: 38 } }
    });

    function stampa(t, nota) {
      const perAtleta = t.prima === 'Run', n = t.sezioni.length;
      metti({
        head: [
          titolo(t.titolo, 1 + 3 * n + (nota ? 1 : 0)),
          [{ content: t.prima, rowSpan: 2, styles: capo({ halign: perAtleta ? 'center' : 'left' }) },
            ...t.sezioni.map(s => ({ content: s.titolo, colSpan: 3, styles: capo() })),
            ...(nota ? [{ content: 'Notes', rowSpan: 2, styles: capo() }] : [])],
          t.sezioni.flatMap(s => [T.tempo(s.best), 'Diff', 'Rank'])
        ],
        body: t.righe.map(r => [
          { content: r.nome, styles: { halign: perAtleta ? 'center' : 'left', fontStyle: 'bold' } },
          ...r.celle.flatMap((c, k) => {
            const fine = k === r.celle.length - 1, tx = fine && r.dnf ? 'DNF' : T.tempo(c.t);
            return [{ content: tx, styles: fine ? { fontStyle: 'bold' } : {} }, T.tempo(c.diff),
              { content: c.rank === null ? '' : String(c.rank), styles: c.rank === 1 ? { fillColor: VERDE, fontStyle: 'bold' } : {} }];
          }),
          ...(nota ? [{ content: r.nota, styles: { fontSize: intermedi === 2 ? 6.5 : 7, halign: 'left' } }] : [])
        ]),
        // stesse larghezze in tutte le tabelle, così le colonne restano allineate nella pagina
        columnStyles: (() => {
          const w0 = perAtleta ? (intermedi === 2 ? 10 : 13) : (intermedi === 2 ? 24 : 30), wn = nota ? (intermedi === 2 ? 18 : 28) : 0, w = (W - 2 * M - w0 - wn) / (3 * n), c = { 0: { cellWidth: w0 } };
          for (let i = 1; i <= 3 * n; i++) c[i] = { cellWidth: w };
          if (nota) c[1 + 3 * n] = { cellWidth: wn };
          return c;
        })()
      });
    }
    function gruppo(lista, nome) {
      const nota = lista.some(t => t.righe.some(r => r.nota));
      lista.forEach(t => stampa(t, nota));
      while (daPagina <= doc.getNumberOfPages()) titoli[daPagina++] = nome;
    }
    if (quali !== 'giro') gruppo(tabelle.perAtleta, 'Results by athlete');
    if (quali === 'entrambe') { doc.addPage(); y = ALTO; }
    if (quali !== 'atleta') gruppo(tabelle.perGiro, 'Results by run');

    // --- intestazione e numeri di pagina ---
    const riga1 = [sessione.squadra, sessione.luogo, sessione.dataTesto, sessione.sessione && 'Session ' + sessione.sessione].filter(Boolean).join('  ·  ');
    const riga2 = [['Event', sessione.disciplina], ['Slope', sessione.pista], ['Snow', sessione.neve], ['Weather', sessione.meteo], ['Notes', sessione.note]]
      .filter(x => x[1]).map(x => x[0] + ': ' + x[1]).join('   ');
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      if (logo) doc.addImage(logo.dati, 'PNG', W - M - LW, 7, LW, LH, 'logo', 'FAST');
      doc.setTextColor(...INK).setFont('Tempi', 'bold').setFontSize(16).text(titoli[i], M, 13);
      doc.setTextColor(...GRIGIO).setFont('Tempi', 'normal').setFontSize(9);
      doc.text(doc.splitTextToSize(riga1, WT)[0] || '', M, 18.5);
      if (riga2) doc.text(doc.splitTextToSize(riga2, WT).slice(0, 2), M, 23);
      doc.setFontSize(8).text(i + ' / ' + n, W - M, H - 6, { align: 'right' });
    }
    return doc.output('blob');
  }
  root.TempiPdf = { crea };
})(self);
