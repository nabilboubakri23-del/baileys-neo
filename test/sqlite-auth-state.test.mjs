// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { useSqliteAuthState, useMultiFileAuthState, initAuthCreds } from '../src/index.js'
import { tmpdir } from 'os'
import { rmSync } from 'fs'
const T=tmpdir()+'/baileys-neo-sq-'+process.pid
rmSync(T,{recursive:true,force:true})
const assert=(c,m)=>{ if(!c) throw new Error('FAIL '+m); console.log('ok',m) }
// 1 fresh + persist
let a=await useSqliteAuthState(T+'/db/neo.db',{sessionId:'main'})
assert(a.state.creds.noiseKey.private instanceof Uint8Array || Buffer.isBuffer(a.state.creds.noiseKey.private),'fresh creds')
a.state.keys.set({'pre-key':{'1':{public:Buffer.from([1,2]),private:Buffer.from([3])}}, session:{'212:1@s.whatsapp.net':Buffer.from('x')}})
a.state.creds.me={id:'212@s.whatsapp.net'}; a.saveCreds(); const nk=Buffer.from(a.state.creds.noiseKey.public).toString('hex'); a.close()
let b=await useSqliteAuthState(T+'/db/neo.db',{sessionId:'main'})
assert(b.state.creds.me.id==='212@s.whatsapp.net' && Buffer.from(b.state.creds.noiseKey.public).toString('hex')===nk,'creds reload')
const g=b.state.keys.get('pre-key',['1','2']); assert(Buffer.isBuffer(g['1'].public)&&g['1'].public[1]===2&&!g['2'],'key reload')
assert(b.state.keys.get('session',['212:1@s.whatsapp.net'])['212:1@s.whatsapp.net'].toString()==='x','session key with colon')
b.state.keys.set({'pre-key':{'1':null}}); assert(!b.state.keys.get('pre-key',['1'])['1'],'delete key')
// 2 second session isolated
let c=await useSqliteAuthState(T+'/db/neo.db',{sessionId:'sub1'})
assert(!c.state.creds.me,'sub1 isolated'); c.saveCreds(); assert(c.listSessions().sort().join()==='main,sub1','listSessions')
c.clear(); assert(b.listSessions().join()==='main','clear only sub1'); c.close(); b.close()
// 3 migrate
const m=await useMultiFileAuthState(T+'/old'); m.state.creds.me={id:'999@s.whatsapp.net'}; await m.saveCreds()
await m.state.keys.set({'app-state-sync-key':{'AAA/b=':{keyData:Buffer.from('k'),fingerprint:{rawId:1,currentIndex:0,deviceIndexes:[]},timestamp:1}}, 'sender-key':{'g@g.us::u::0':Buffer.from('s')}, 'lid-mapping':{'999':'111'}})
let d=await useSqliteAuthState(T+'/db/neo.db',{sessionId:'old',migrateFrom:T+'/old'})
assert(d.state.creds.me.id==='999@s.whatsapp.net','migrated creds')
const ak=d.state.keys.get('app-state-sync-key',['AAA/b='])['AAA/b=']; assert(ak && ak.keyData && Buffer.from(ak.keyData).toString()==='k','migrated app-state key (slash id)')
assert(d.state.keys.get('lid-mapping',['999'])['999']==='111','migrated lid-mapping')
assert(d.state.keys.get('sender-key',['g@g.us::u::0'])['g@g.us::u::0'].toString()==='s','migrated colon id adopted'); assert(!d.state.keys.get('sender-key',['g@g.us--u--0'])['g@g.us--u--0'],'legacy row removed')
d.close()
// 4 an already opened db object
// Baileys-Neo (NABIL): node:sqlite on Node 22.13+, better-sqlite3 on Node 20
const DatabaseSync=await import('node:sqlite').then(m=>m.DatabaseSync).catch(async()=>{const m=await import('better-sqlite3'); return m.default??m}); const raw=new DatabaseSync(':memory:')
const e=await useSqliteAuthState(undefined, raw); e.saveCreds(); assert(e.listSessions().join()==='default','external db object'); e.close(); raw.close()
console.log('ALL PASS')
