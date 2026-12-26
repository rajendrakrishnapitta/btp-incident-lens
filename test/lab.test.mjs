import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {simulator} from '../lab/simulator.mjs';
import {server} from '../lab/server.mjs';
import {scenarios} from '../lab/scenarios.mjs';
import {transport,diagnose} from '../lab/diagnose.mjs';
import {inference,model} from '../lab/ai.mjs';

async function listen(t,http){
  http.listen(0,'127.0.0.1');
  await once(http,'listening');
  t.after(()=>http.close());
  return 'http://127.0.0.1:'+http.address().port;
}
async function services(t){
  const sim=transport(await listen(t,simulator()));
  const rows=new Map();
  const db={
    async add(r){rows.set(r.id,structuredClone(r))},
    async get(id){return structuredClone(rows.get(id))},
    async list(){return [...rows.values()]},
    async transition(id,from,to){
      const row=rows.get(id);if(row.stage!==from)return false;
      row.stage=to;return true;
    }
  };
  const ai=inference('http://mock',async()=>{throw Error()});
  return {sim,db,ai};
}
for(const s of scenarios)test('Lab mock API and analysis / '+s.id,async t=>{
  const sim=transport(await listen(t,simulator()));
  const r=await diagnose(s,sim);
  assert.deepEqual(r.findings.map(f=>f.id).sort(),[...s.signals].sort());
  assert.equal(r.events.length,s.signals.length?1:0);
  assert.equal(r.checks.filter(c=>c.status!=='OK').length,
    s.id==='orders'?3:['destination','tunnel','tls'].includes(s.id)?1:0);
  assert.ok(r.brief.citations.every(id=>r.documents.some(d=>d.id===id)));
});
const docs=[{id:'guide-X',text:'One approved fact.',aiAllowed:true},{id:'private',text:'do-not-send',aiAllowed:false}];
const findings=[{id:'X',title:'A test',next:'do-not-send'}];
const local={mode:'local'};
const response=obj=>Response.json({done:true,message:{content:JSON.stringify(obj)}});
test('Local model receives approved evidence only and must cite it',async()=>{
  let request;
  const ai=inference('http://ollama:11434',async(url,options)=>{
    request={url,options};
    return response({explanation:'Training explanation.',citations:['guide-X','guide-X']});
  });
  const result=await ai.explain(findings,docs,local);
  assert.equal(request.url,'http://ollama:11434/api/chat');
  assert.equal(request.options.redirect,'error');
  assert.equal(JSON.parse(request.options.body).model,model);
  assert.doesNotMatch(request.options.body,/do-not-send/);
  assert.deepEqual(result.citations,['guide-X']);
  assert.equal(result.mode,'Ollama');
});
for(const [name,answer] of [
  ['unavailable',()=>{throw Error()}],
  ['invalid JSON',()=>new Response('bad')],
  ['invalid citation',()=>response({explanation:'An invented explanation.',citations:['private']})],
  ['missing citation',()=>response({explanation:'An invented explanation.',citations:[]})],
  ['oversized',()=>response({explanation:'x'.repeat(901),citations:['guide-X']})]
])test('Model fallback / '+name,async()=>{
  const ai=inference('http://mock',answer);
  const r=await ai.explain(findings,docs,local);
  assert.equal(r.mode,'local');assert.ok(r.warning);
});
test('Unknown incidents and disallowed passages never trigger generation',async()=>{
  let calls=0;
  const ai=inference('http://mock',()=>{calls++});
  await ai.explain([],docs,local);
  await ai.explain(findings,[docs[1]],local);
  assert.equal(calls,0);
});
test('Dashboard denies foreign origins, arbitrary URLs, and skipped or repeated transitions',async t=>{
  const {sim,db,ai}=await services(t);
  const app=server({sim,db,ai,port:0});
  const origin=await listen(t,app);
  const call=(path,headers={})=>fetch(origin+'/api/'+path,{method:'POST',headers:{origin,'X-Lens':'lab',...headers}});
  assert.equal((await call('run/orders',{origin:'https://invalid.example'})).status,403);
  assert.equal((await call('run/orders',{'X-Lens':'bad'})).status,403);
  assert.equal((await call('run/other')).status,404);
  const id=(await (await call('run/crash')).json()).id;
  const step=op=>call('cases/'+id+'/'+op);
  assert.equal((await step('apply')).status,409);
  assert.equal((await step('request')).status,200);
  assert.equal((await step('approve')).status,200);
  const results=await Promise.all([step('apply'),step('apply')]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await db.get(id)).stage,'running');
  assert.equal((await (await step('ai')).json()).brief.mode,'local');
});
test('Simulator refuses a second start and has no generic control endpoint',async t=>{
  const sim=transport(await listen(t,simulator()));
  const {id}=await sim('/apps',201,'POST');
  await sim('/apps/'+id+'/start',200,'POST');
  await assert.rejects(sim('/apps/'+id+'/start',200,'POST'));
  await assert.rejects(sim('/apps/'+id+'/stop',200,'POST'));
});
