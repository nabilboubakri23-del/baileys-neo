// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { useSingleFileAuthState, useMultiFileAuthState } from '../src/index.js'
import { tmpdir } from 'os'
import { rmSync, existsSync, writeFileSync, readFileSync } from 'fs'
const T=tmpdir()+'/baileys-neo-sf-'+process.pid
rmSync(T,{recursive:true,force:true})
const assert=(c,m)=>{ if(!c) throw new Error('FAIL '+m); console.log('ok',m) }
let a=await useSingleFileAuthState(T+'/d/s.json',{flushDelayMs:50})
a.state.creds.me={id:'212@s.whatsapp.net'}; await a.saveCreds()
assert(existsSync(T+'/d/s.json'),'file created with folder')
a.state.keys.set({'pre-key':{'1':{public:Buffer.from([1,2]),private:Buffer.from([3])}}, session:{'212:1@s.whatsapp.net':Buffer.from('x')}, 'sender-key-memory':{'g':{a:true}}})
await new Promise(r=>setTimeout(r,150))
const j=JSON.parse(readFileSync(T+'/d/s.json','utf8')); assert(j.keys['pre-key']['1'] && j.keys['sender-key-memory'].g,'debounced flush, nested keys')
const nk=Buffer.from(a.state.creds.noiseKey.public).toString('hex'); await a.close()
let b=await useSingleFileAuthState(T+'/d/s.json')
assert(b.state.creds.me.id==='212@s.whatsapp.net'&&Buffer.from(b.state.creds.noiseKey.public).toString('hex')===nk,'creds reload')
assert(Buffer.isBuffer(b.state.keys.get('pre-key',['1'])['1'].public),'buffer revived')
assert(b.state.keys.get('session',['212:1@s.whatsapp.net'])['212:1@s.whatsapp.net'].toString()==='x','colon id')
assert(Object.keys(b.state.keys.get('pre-key',['9'])).length===0,'missing omitted')
b.state.keys.set({'pre-key':{'1':null}}); await b.flush(); assert(!b.state.keys.get('pre-key',['1'])['1'],'delete')
await b.clear(); assert(!existsSync(T+'/d/s.json'),'clear removes file')
writeFileSync(T+'/bad.json','{oops'); let c=await useSingleFileAuthState(T+'/bad.json'); assert(existsSync(T+'/bad.json.corrupt')&&c.state.creds.noiseKey,'corrupt moved aside')
const m=await useMultiFileAuthState(T+'/old'); m.state.creds.me={id:'999@s.whatsapp.net'}; await m.saveCreds()
await m.state.keys.set({'app-state-sync-key':{'AAA/b=':{keyData:Buffer.from('k'),fingerprint:{rawId:1,currentIndex:0,deviceIndexes:[]},timestamp:1}},'sender-key':{'g@g.us::u::0':Buffer.from('s')}})
let d=await useSingleFileAuthState(T+'/new.json',{migrateFrom:T+'/old'})
assert(existsSync(T+'/new.json')&&d.state.creds.me.id==='999@s.whatsapp.net','migrated + written')
assert(Buffer.from(d.state.keys.get('app-state-sync-key',['AAA/b='])['AAA/b='].keyData).toString()==='k','migrated slash id')
assert(d.state.keys.get('sender-key',['g@g.us::u::0'])['g@g.us::u::0'].toString()==='s','migrated colon id adopted')
await d.close(); await c.close()
console.log('ALL PASS')
