// Pruebas de la entrada de datos: node --test finanzas.test.mjs
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const app=fs.readFileSync(new URL('./app.js',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const corte=(a,b)=>{const i=app.indexOf(a),j=app.indexOf(b,i);assert.ok(i>=0&&j>i,a);return app.slice(i,j);};
const {normalize,defaultState}=new Function(`${corte('const ACCOUNT_TYPES','let state,')}
${corte('const isDate','function save()')}
const uid=()=>'nuevo';const today=()=>'2026-12-13';return{normalize,defaultState};`)();
const igual=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));

test('los datos normales pasan sin cambios',()=>{
  const s={...defaultState(),setupDone:true,startDate:'2026-11-01',
    accounts:[{id:'mabc12x',name:"McDonald's & Cía",type:'bank',initial:120.5},{id:'mabc13y',name:'Visa',type:'credit',initial:-80}],
    transactions:[{id:'t1',kind:'expense',amount:12.3,date:'2026-12-01',accountId:'mabc12x',note:'Súper <3',category:'Supermercado'},
      {id:'t2',kind:'transfer',amount:80,date:'2026-12-14',accountId:'mabc12x',toAccountId:'mabc13y',note:'Pagar Visa',recurringId:'r3'}],
    recurring:[{id:'r1',role:'salary',kind:'income',name:'Quincena',amount:700,accountId:'mabc12x',category:'Salario',days:[15,30],months:null},
      {id:'r2',role:'decimo',kind:'income',name:'Décimo',amount:400,accountId:'mabc12x',category:'Décimo tercer mes',days:[15],months:[4,8,12]},
      {id:'r3',role:'card',kind:'transfer',name:'Pagar Visa',amount:0,accountId:'mabc12x',toAccountId:'mabc13y',days:[14],months:null}],
    extraPending:[{id:'x1',kind:'transfer',name:'Ahorro del décimo',amount:200,date:'2026-12-15',accountId:'mabc12x',toAccountId:'mabc13y'}],
    envelopes:[{id:'e1',name:'Fondo',target:1500,allocated:0}],budgets:{'Luz (Naturgy/ENSA)':60},
    done:{'r1|2026-12-15':'done','r3|2026-12-14':'skipped'},
    settings:{savingsRate:0,decimoPct:50,lastAccountId:'mabc12x',lastBackup:'2026-12-10'}};
  igual(normalize(s),s);igual(normalize(defaultState()),defaultState());
});
test('un respaldo manipulado no deja código en los campos que se pintan sin escapar',()=>{
  const P='a"><img src=x onerror=alert(1)>';
  const r=normalize(JSON.parse(JSON.stringify({version:2,setupDone:P,startDate:P,accounts:[{id:P,type:P,initial:P}],
    transactions:[{id:P,kind:P,amount:P,date:P,accountId:P,toAccountId:P,recurringId:P}],
    recurring:[{id:P,role:P,kind:P,amount:P,accountId:P,days:[P],months:[P]}],extraPending:[{id:P,kind:P,amount:P,date:P}],
    envelopes:[{id:P,target:P,allocated:P}],budgets:{[P]:P},done:{[P]:P},settings:{savingsRate:P,decimoPct:P,lastAccountId:P,lastBackup:P}})));
  assert.doesNotMatch(JSON.stringify(r),/[<>]|onerror=/);
  assert.equal(r.transactions[0].accountId,r.accounts[0].id,'las referencias siguen enlazadas');
});
test('datos rotos no bloquean la app',()=>{
  for(const s of [null,[],{accounts:5,transactions:[null,1],categories:{expense:[]},recurring:[{}],budgets:[],done:null,settings:null}]){
    const r=normalize(s);assert.ok(r.categories.expense.length&&r.categories.income.length);for(const x of r.recurring)assert.ok(x.days.length);}
  assert.equal(normalize({transactions:[{kind:['income']}]}).transactions[0].kind,'expense');
});
test('la página no admite código incrustado y solo borra sus propias cachés',()=>{
  const html=fs.readFileSync(new URL('./index.html',import.meta.url),'utf8'),sw=fs.readFileSync(new URL('./sw.js',import.meta.url),'utf8');
  assert.match(html,/script-src 'self';/);assert.doesNotMatch(html+app,/<script>|\son[a-z]+="/);
  assert.match(sw,/'\.\/app\.js'/);assert.match(sw,/k\.startsWith\('mis-finanzas-'\) && k !== CACHE/);
});
