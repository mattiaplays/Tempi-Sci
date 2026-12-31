// Dati inventati: nessun atleta reale nel repository.
const test=require('node:test'),A=require('node:assert/strict'),T=require('../src/logic.js');
const H='Bib#,Name,YOB,Class,Gender,Start Time,Finish Time,Split 1,Split 2,Split 3,Status,SEQ';
const q=x=>'"'+x.toFixed(3).replace('.',',')+'"';
function csv(runs){ // runs dalla più vecchia: [bib,nome,fine,s1,s2,s3,stato]
  const r=runs.map((x,i)=>[x[0],x[1],0,'UNK','Female',`8:${10+i}:00.000 AM`,q(x[2]),q(x[3]||0),q(x[4]||0),q(x[5]||0),x[6]||'',100+i].join(','));
  return ['sep=,','SESSION','Team Name,Squadra','Start List Name,Pista','Session #,1','Date,03/08/26','Time,8:14 AM','Event,','','',H,...r.reverse()].join('\r\n')+'\r\n';
}
const run=(runs,n=1,o={})=>{const f=T.leggi(csv(runs));return T.elabora(f.manche,{intermedi:n,...o})};
const seq=(s,o)=>run(s.split(' ').map(a=>[a.charCodeAt(0),a,35,23]),1,o);
const G=r=>r.manche.map(m=>m.nome+m.giro).join(' ');
const uno=(...x)=>run([[1,'A',35.43,23.1],[2,'B',...x]]).manche[1];

test('legge l\'export e mette in ordine di partenza',()=>{const f=T.leggi(csv([[1,'A',35.4,23],[2,'B',36,24]]));A.equal(f.manche[0].nome,'A');A.equal(f.manche[0].fine,35400);A.equal(f.meta.luogo,'Pista')});
test('legge anche il file con punto e virgola',()=>{const f=T.leggi('SESSION;;\nTeam Name;X;\n'+H.replace(/,/g,';')+'\n1;A;0;U;F;8:00:00 AM;35,807;23,577;0;0;;400\n');A.equal(f.manche[0].fine,35807)});
test('rifiuta un file sbagliato',()=>{A.throws(()=>T.leggi('ciao'));A.throws(()=>T.leggi('PK\x03\x04'))});
test('minuti e decimali',()=>{A.equal(T.millesimi('1:02,345'),62345);A.equal(T.millesimi('9503,833'),9503833);A.equal(T.millesimi('0,000'),0);A.equal(T.tempo(33996),'34,00')});
test('regole DNF',()=>{
  A.equal(uno(8739.995).causa,'over 120 s');A.equal(uno(0).causa,'no time');A.equal(uno(36,23,0,0,'DNF').causa,'DNF from timer');
  A.equal(uno(52.1,23).causa,'out of range');A.equal(uno(21.3).causa,'out of range');
  A.equal(uno(44.43,24).causa,'');A.equal(uno(44.431,24).causa,'out of range');A.equal(uno(120.001).causa,'over 120 s')});
test('manca solo l\'intermedio',()=>{const m=uno(35.6,0);A.equal(m.finale,35600);A.equal(m.s[0],null)});
test('arrivo finito nell\'intermedio: chiede, poi applica la scelta',()=>{
  const R=[[1,'A',35.43,23.1],[2,'B',34.2,22.5],[1,'A',690.773,35.415],[2,'B',9503.8,22.8,34.8,40.7]];
  let r=run(R);A.equal(r.daConfermare.length,2);A.equal(r.manche[2].finale,null);A.equal(r.manche[2].s[0],null);
  A.deepEqual(r.manche[3].recupero,{colonna:1,valore:34800});
  r=run(R,1,{decisioni:{2:'recupera',3:'dnf'}});A.equal(r.daConfermare.length,0);A.equal(r.manche[2].finale,35415);A.equal(r.manche[2].s[0],null);A.equal(r.manche[3].finale,null);A.equal(r.manche[3].s[0],22800);
  r=run(R,1,{decisioni:{3:'recupera'}});A.equal(r.manche[3].finale,34800);A.equal(r.manche[3].s[0],22800)});
test('2 intermedi: un secondo intermedio normale non sembra un arrivo',()=>{
  const r=run([[1,'A',35,15,28],[2,'B',36,16,29],[1,'A',8000,15.2,28.3]],2);A.equal(r.daConfermare.length,0);A.deepEqual(r.manche[2].s,[15200,28300,null])});
test('primo tempo non valido o anomalo',()=>{
  A.equal(run([[1,'A',7921.4],[2,'B',0],[3,'C',36.2]]).rif.valore,36200);
  const R=[[1,'A',58,40],[2,'B',35.4,23],[3,'C',36.2,23.5],[1,'A',35.6,23]];const r=run(R);A.ok(r.rif.dubbio);A.equal(r.rif.proposto,35400);
  A.equal(run(R,1,{rif:35400}).manche.filter(m=>m.esitoDnf).length,1)});
test('primo intermedio falsato non cancella gli altri',()=>{const r=run([[1,'A',690,35.4],[2,'B',35,23],[1,'A',35,23.2],[2,'B',35,23]]);A.equal(r.manche[1].s[0],23000)});
test('giri allineati anche se un atleta salta',()=>{
  A.equal(G(seq('A B C A B C A C A C A B C')),'A1 B1 C1 A2 B2 C2 A3 C3 A4 C4 A5 B5 C5');
  A.equal(G(seq('A B C B C A A B C')),'A1 B1 C1 B2 C2 A2 A3 B3 C3');A.equal(G(seq('A B A B A B D')),'A1 B1 A2 B2 A3 B3 D3')});
test('spostare una manche di giro, mai due nello stesso',()=>{
  A.equal(G(seq('A B A C A B C',{giri:{3:1}})),'A1 B1 A2 C1 A3 B3 C3');A.equal(G(seq('A B A B',{giri:{3:1}})),'A1 B1 A2 B2')});
test('DNF in tabella ma fuori classifica, anche con l\'intermedio migliore',()=>{
  const t=T.tabelle(run([[1,'A',35,23],[2,'B',36,24],[3,'C',8000,22]]),1).perGiro[0];
  const c=t.righe[2];A.ok(c.dnf);A.equal(c.celle[0].t,22000);A.equal(c.celle[0].rank,null);A.equal(t.sezioni[0].best,23000);A.equal(t.righe[0].celle[0].rank,1);A.equal(t.righe[1].celle[2].diff,1000)});
test('tab: atleti x manche e giri x atleti, righe vuote',()=>{
  const t=T.tabelle(seq('A B C A C'),1);A.equal(t.perAtleta.length,3);A.equal(t.perAtleta[1].righe.length,2);A.ok(t.perAtleta[1].righe[1].vuota);
  A.equal(t.perGiro.length,2);A.equal(t.perGiro[1].righe.length,3);A.ok(t.perGiro[1].righe[2].vuota)});
test('migliori tempi e parità',()=>{
  const r=run([[1,'A',35,23],[2,'B',35,22],[1,'A',34.5,23.5],[2,'B',36,25]]);const t=T.tabelle(r,1);
  A.equal(t.migliori.righe[0].nome,'A');A.deepEqual(t.migliori.righe[0].celle[2],{t:34500,giro:2});A.deepEqual(t.migliori.best,[22000,11000,34500]);
  A.deepEqual(t.perGiro[0].righe.map(x=>x.celle[2].rank),[1,1])});
test('senza nome e nomi doppi',()=>{
  let r=run([[7,'',36,24],[1,'A',35,23]]);A.equal(r.atleti[0].etichetta,'Bib 7');
  r=run([[7,'',36,24],[1,'A',35,23]],1,{nomi:{'7|':'Zoe'}});A.equal(r.atleti[0].etichetta,'Zoe');
  r=run([[7,'A',36,24],[1,'A',35,23]]);A.equal(r.atleti.length,2);A.equal(r.atleti[0].etichetta,'A (7)')});
test('colonne per tipo di misurazione e suggerimento',()=>{
  const r=run([[1,'A',35,15,28]],2);A.deepEqual(T.tabelle(r,2).perGiro[0].sezioni.map(s=>s.titolo),['Split 1','Split 1 - Split 2','Split 2','Split 2 - Finish','Finish']);
  A.equal(T.tabelle(r,0).perGiro[0].sezioni.length,1);A.equal(T.suggerisci(r.manche),2)});
test('date ambigue',()=>{A.equal(T.dateLeggibili('03/08/26').length,2);A.equal(T.dateLeggibili('25/08/26').length,1);A.equal(T.dateLeggibili('05/05/26').length,1)});
