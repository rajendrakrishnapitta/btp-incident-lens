import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {rootCertificates} from 'node:tls';
import {once} from 'node:events';
import {analyze} from '../src/engine.mjs';
import {preflight,correlate,instant,eventRecord} from '../src/assess.mjs';
import {publicCertificates,inspectInventory} from '../src/inventory.mjs';
import {receiver,readInbox} from '../src/inbox.mjs';
import {corpus,jsonFile} from '../src/knowledge.mjs';
import {retrieve} from '../src/retrieve.mjs';
import {report} from '../src/incident.mjs';
import {explain} from '../src/explain.mjs';
const incident=await jsonFile('examples/incident.json');
const inv=await jsonFile('examples/inventory.json');
const now=instant(incident.observedAt);
const hits=analyze(incident.excerpt).findings;
const checks=(x=inv)=>preflight(x,now).checks;
const day=86400000;
async function temp(t){
  const d=await mkdtemp(join(tmpdir(),'lens-'));
  t.after(()=>rm(d,{force:true,recursive:true}));return d;
}

test('Public PEM bundle dates without exporting certificate contents',()=>{
  const a=publicCertificates(rootCertificates.slice(0,2).join('\n'));
  assert.equal(a.length,2);assert.ok(instant(a[0].validFrom)<instant(a[0].expiresAt));
  assert.deepEqual(Object.keys(a[0]),['alias','expiresAt','validFrom']);
  assert.equal(inspectInventory(inv,now,rootCertificates[0]).checks.length,6);
  assert.throws(()=>publicCertificates('PRIVATE KEY'));
  assert.throws(()=>publicCertificates(rootCertificates[0]+'junk'));
});
for(const [n,status] of [[-1,'ALERT'],[0,'ALERT'],[7,'ALERT'],[8,'REVIEW'],[30,'REVIEW'],[31,'OK']]){
  test('Expiry threshold '+n,()=>{
    const cert={alias:'qa',expiresAt:new Date(now+day*n).toISOString()};
    assert.equal(checks({certificates:[cert]})[0].status,status);
  });
}
test('Invalid dates and absent inputs fail closed',()=>{
  assert.ok(Number.isNaN(instant('2026-02-31T09:00:00Z')));
  assert.equal(preflight({},now).status,'UNKNOWN');
  assert.equal(checks({certificates:[{}]})[0].status,'UNKNOWN');
  const cert={alias:'qa',expiresAt:'2028-01-01T00:00:00Z',validFrom:'2027-01-01T00:00:00Z'};
  assert.equal(checks({certificates:[cert]})[0].status,'ALERT');
});
test('Inventory reports differences but suppresses endpoint values',()=>{
  const x=checks();assert.deepEqual(x.map(c=>c.status),['ALERT','OK','REVIEW','ALERT','OK']);
  assert.match(x[2].detail,/CloudConnectorLocationId/);
  assert.doesNotMatch(JSON.stringify(x),/erp.example.invalid|TEST/);
});
test('Partial inventory differs from known missing quota',()=>{
  const entitlements=structuredClone(inv.entitlements);
  entitlements.assigned=[];
  const result=()=>checks({entitlements}).at(-1).status;
  assert.equal(result(),'ALERT');entitlements.complete=false;assert.equal(result(),'UNKNOWN');
});
test('Ambiguous quota and duplicate plan requests cannot pass',()=>{
  const entitlements=structuredClone(inv.entitlements);
  const result=()=>checks({entitlements}).at(-1).status;
  const a=entitlements.assigned[1];a.limit=1;
  assert.equal(result(),'UNKNOWN');a.unlimited=false;a.used=0;
  assert.equal(result(),'REVIEW');a.enabled=false;assert.equal(result(),'ALERT');
  entitlements.required.push(entitlements.required[1]);assert.equal(result(),'UNKNOWN');
});
test('Related event deduplicated, closed and foreign events excluded',()=>{
  const result=correlate(incident,hits,incident.events.toReversed());
  assert.equal(result.matches.length,1);assert.equal(result.matches[0].minutesBefore,3);
  assert.deepEqual(result.matches[0].ruleIds,['CC-02']);
});
test('Future, stale and unrelated events excluded',()=>{
  const ev=incident.events[0];
  const run=e=>correlate(incident,hits,[{...ev,...e}]).matches.length;
  assert.equal(run({at:'2026-12-25T09:00:00Z'}),1);
  assert.equal(run({at:'2026-12-25T08:59:59Z'}),0);
  assert.equal(run({at:'2026-12-25T09:15:01Z'}),0);
  assert.equal(run({area:'DB'}),0);
  assert.throws(()=>eventRecord({...ev,description:'extra'}));
  assert.throws(()=>correlate(incident,hits,[ev,{...ev,state:'CLOSED'}]));
});
test('Webhook loopback rejects bad authorization, bad payloads, wrong scope and conflicts',async t=>{
  const folder=await temp(t),token='x'.repeat(36);
  const srv=await receiver(folder,token,incident.service);
  srv.listen(0,'127.0.0.1');await once(srv,'listening');t.after(()=>srv.close());
  const send=async(e,secret=token)=> (await fetch('http://127.0.0.1:'+srv.address().port+'/v1/alm/events',
    {method:'POST',body:JSON.stringify(e),headers:{authorization:'Bearer '+secret,'content-type':'application/json'}})).status;
  const ev=incident.events[0];
  assert.equal(await send(ev,'bad'),401);
  assert.equal(await send({...ev,unknown:'unsafe'}),400);
  assert.equal(await send({...ev,service:'other'}),403);
  assert.equal(await send({...ev,text:'x'.repeat(9000)}),413);
  assert.equal(await send(ev),201);assert.equal(await send(ev),200);
  assert.equal(await send({...ev,state:'CLOSED'}),409);
  assert.deepEqual(await readInbox(folder),[ev]);
  const r=await report({...incident,events:[]},inv,{inbox:folder,now});
  assert.equal(r.correlation.matches[0].eventId,'ALM-01');
});
test('Only current material approved for this service is retrieved',async()=>{
  const docs=await corpus('knowledge','orders-qa',now);
  const result=retrieve(hits,docs);
  assert.ok(result.some(d=>d.kind==='runbook'));
  assert.ok(result.some(d=>d.kind==='sap'));
  for(const [service,stamp] of [['not-qa',now],['orders-qa',Date.UTC(2031,0,1)]]){
    assert.equal((await corpus('knowledge',service,stamp)).length,22);
  }
  assert.deepEqual(retrieve([],docs),[]);
});
test('Modified or unapproved text cannot enter retrieval',async t=>{
  const dir=await temp(t);await cp('knowledge',dir,{recursive:true});
  await writeFile(join(dir,'orders.md'),'new material');
  await assert.rejects(corpus(dir,incident.service,now));
  const registry=await jsonFile(join(dir,'registry.json'));
  registry[0].approved=false;
  await writeFile(join(dir,'registry.json'),JSON.stringify(registry));
  assert.ok(!(await corpus(dir,incident.service,now)).some(x=>x.kind==='runbook'));
});
const env={
  VCAP_SERVICES:JSON.stringify({aicore:[{name:'lens-ai',credentials:{
    clientid:'fixture',clientsecret:'fixture-only',url:'https://example.authentication.eu10.hana.ondemand.com',
    serviceurls:{AI_API_URL:'https://api.ai.prod.eu-central-1.aws.ml.hana.ondemand.com'}}}]}),
  LENS_GROUP:'default',LENS_DEPLOYMENT:'demo',LENS_MODEL:'mock-model'
};
function mock(reply,calls){
  return async (url,args)=>{
    calls.push([url,args]);
    const json=async()=>calls.length===1?{access_token:'fixture-token'}:
      {final_result:{choices:[{message:{content:JSON.stringify(reply)}}]}};
    return {ok:true,json};
  };
}
test('No network by default, even when configured',async()=>{
  const calls=[];const r=await report(incident,inv,{env,now,request:mock({},calls)});
  assert.equal(r.brief.mode,'local');assert.equal(calls.length,0);
  assert.equal(r.status,'ALERT');assert.doesNotMatch(JSON.stringify(r),/erp.example.invalid|\/sap\/opu\/odata/);
});
test('AI Core v2 uses evidence only and validates the cited passage',async()=>{
  const calls=[];
  const r=await report({...incident,excerpt:incident.excerpt+' PRIVATE-MARKER'},inv,
    {env,enabled:true,now,folder:'knowledge',request:mock({explanation:'Check the connector path.',citations:['doc-connection-1']},calls)});
  assert.equal(r.brief.mode,'SAP AI Core');
  assert.equal(calls[0][0].pathname,'/oauth/token');
  assert.equal(calls[1][0].pathname,'/v2/inference/deployments/demo/v2/completion');
  const req=calls[1][1];assert.equal(req.headers['AI-Resource-Group'],'default');
  assert.equal(req.redirect,'error');
  const conf=JSON.parse(req.body).config.modules.prompt_templating;
  assert.equal(conf.model.name,'mock-model');
  assert.match(req.body,/doc-connection-1/);
  assert.doesNotMatch(req.body,/QA example|PRIVATE-MARKER|orders-qa|ALM-01|doc-orders|\/sap\/opu\/odata/);
});
test('AI fallback on invented citations, absent credentials or remote failure',async()=>{
  const docs=await corpus(null);
  for(const opts of [{env,request:mock({explanation:'fiction',citations:['nonexistent']},[])},
    {env:{},request:async()=>{throw Error();}},{env,request:async()=>{throw Error('sensitive');}}]){
    const r=await explain(hits,docs,{...opts,enabled:true});
    assert.equal(r.mode,'local');assert.ok(r.warning);assert.doesNotMatch(JSON.stringify(r),/fiction|sensitive/);
  }
});
test('Untrusted endpoint blocked before OAuth request',async()=>{
  const calls=[];
  await explain(hits,await corpus(),{enabled:true,env:{...env,VCAP_SERVICES:env.VCAP_SERVICES.replace('ml.hana.ondemand.com','invalid.example')},request:mock({},calls)});
  assert.equal(calls.length,0);
});
test('Browser walkthrough scenarios and simulated approval never call a service',async()=>{
  const raw=await readFile('Operations-Review.html','utf8');
  const script=raw.split('<script>')[1].split('</script>')[0];
  assert.doesNotMatch(script,/\bfetch\(|VCAP_SERVICES|LENS_SIGNING_KEY/);
  class Element{
    children=[];value='open';append(...x){this.children.push(...x);}replaceChildren(){this.children=[];}
  }
  const nodes=new Map();
  const get=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
  runInNewContext(script,{document:{getElementById:get,createElement:()=>new Element()},URL,structuredClone});
  assert.match(get('overview').textContent,/2 log signals · 3 readiness items to review · 1 related/);
  get('scenario').value='closed';get('scenario').onchange();
  assert.match(get('overview').textContent,/0 related/);
  get('scenario').value='clean';get('scenario').onchange();
  assert.match(get('overview').textContent,/0 readiness/);
  get('yes').onclick();assert.ok(get('no').disabled);
  get('reset').onclick();get('no').onclick();assert.match(get('decision').textContent,/Rejected/);
});
import {caseTask} from '../src/case-task.mjs';
test('Cloud Foundry review task accepts codes and suppresses local identifiers',async()=>{
  const credentials=await jsonFile('examples/review-binding.json');
  const cfg=()=>({VCAP_SERVICES:JSON.stringify({custom:[{name:'lens-review',credentials}]})});
  const r=await caseTask(cfg());
  assert.equal(r.relatedEvents,1);assert.equal(r.mode,'local');
  assert.doesNotMatch(JSON.stringify(r),/orders-qa|ALM-01|example.invalid/);
  credentials.incident.ruleIds=['UNRECOGNIZED'];
  await assert.rejects(caseTask(cfg()));
  credentials.incident.ruleIds=['CC-02'];credentials.incident.excerpt='unexpected';
  await assert.rejects(caseTask(cfg()));
  await assert.rejects(caseTask({}));
});
