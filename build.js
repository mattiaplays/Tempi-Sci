// node build.js -> docs/ (app installabile per GitHub Pages) e prova.html (file unico)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const S = p => fs.readFileSync(path.join(__dirname, p)), W = (p, d) => { p = path.join(__dirname, p); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); };
const font = `self.TempiFont={regular:"${S('public/fonts/Regular.ttf').toString('base64')}",bold:"${S('public/fonts/Bold.ttf').toString('base64')}"};`;
const png = S('public/logo/logo.png');
const logo = `self.TempiLogo={w:${png.readUInt32BE(16)},h:${png.readUInt32BE(20)},dati:"data:image/png;base64,${png.toString('base64')}"};`;
const f = { 'index.html': S('src/index.html'), 'style.css': S('src/style.css'), 'logic.js': S('src/logic.js'), 'pdf.js': S('src/pdf.js'), 'app.js': S('src/app.js'), 'fonts.js': font, 'logo.js': logo,
  'manifest.webmanifest': S('src/manifest.webmanifest'), 'sw.js': S('src/sw.js') };
for (const v of ['jspdf.umd.min.js', 'jspdf.plugin.autotable.min.js', 'LICENZE.txt']) f['vendor/' + v] = S('public/vendor/' + v);
for (const i of [180, 192, 512]) f[`icons/icon-${i}.png`] = S(`public/icons/icon-${i}.png`);
const h = crypto.createHash('sha256'); Object.values(f).forEach(d => h.update(d));
f['sw.js'] = String(f['sw.js']).replace('__VERSIONE__', h.digest('hex').slice(0, 10));
for (const k in f) W('docs/' + k, f[k]);
W('docs/.nojekyll', '');
let u = String(f['index.html']).replace(/<!--PWA-->[\s\S]*?<!--\/PWA-->\n/, '')
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + f['style.css'] + '</style>')
  .replace(/<script src="([^"]+)"><\/script>/g, (_, s) => '<script>' + String(f[s]).replace(/<\/script/gi, '<\\/script') + '</script>');
W('prova.html', u);
console.log('ok', Object.keys(f).length);
