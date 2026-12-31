# Ski Times

App per telefono che legge l'export CSV del cronometro e crea un PDF con le tabelle dei tempi. Funziona senza rete dopo la prima apertura. I file restano sul dispositivo.

- `src/logic.js`: lettura del file, regole sui tempi, giri e classifiche
- `src/app.js`, `src/pdf.js`: schermate e PDF
- `docs/`: app pronta per GitHub Pages, creata da `node build.js`
- `node --test test/*.test.js`: prove, con dati inventati

Non caricare qui export o dati degli atleti: il repository è pubblico.
