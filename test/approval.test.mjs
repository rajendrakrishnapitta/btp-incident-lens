import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {propose,decide,apply} from '../src/approval.mjs';
const keys=()=>generateKeyPairSync('ed25519',{publicKeyEncoding:{type:'spki',format:'pem'}});
async function setup(t){
  const asker=keys(),reviewer=keys(),now=Date.now();
  const dir=await mkdtemp(join(tmpdir(),'lens-audit-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const p={appGuid:randomUUID(),spaceGuid:randomUUID(),requesterKey:asker.publicKey,approverKey:reviewer.publicKey};
  const app={guid:p.appGuid,state:'STOPPED',relationships:{space:{data:{guid:p.spaceGuid}}},updated_at:new Date(now).toISOString()};
  const droplet={guid:randomUUID(),state:'STAGED'};
  const writes=[];
  const call=async(path,method)=>{
    const root='/v3/apps/'+p.appGuid;
    if(method==='POST'){
      writes.push(path);assert.equal(path,root+'/actions/start');
      app.state='STARTED';return app;
    }
    assert.equal(method,'GET');
    if(path===root+'/droplets/current')return droplet;
    assert.equal(path,root);return app;
  };
  const request=await propose(p,'CHG-17',asker.privateKey,{now,call});
  const approval=decide(p,request,'APPROVE',reviewer.privateKey,now);
  return {p,request,app,droplet,writes,approval,asker,reviewer,now,opts:{dir,call,clock:()=>now,commit:true}};
}
test('Signed request is dry-run by default',async t=>{
  const {p,approval,writes,opts}=await setup(t);
  const r=await apply(p,approval,{call:opts.call});
  assert.equal(r.status,'DRY_RUN');assert.deepEqual(writes,[]);
});
test('Two signatures authorize one exact start with a readback and a durable receipt',async t=>{
  const {p,approval,writes,opts,app}=await setup(t);
  const r=await apply(p,approval,opts);assert.equal(r.status,'START_REQUESTED');
  assert.deepEqual(writes,['/v3/apps/'+p.appGuid+'/actions/start']);
  const ledger=await readFile(join(opts.dir,r.requestId+'.jsonl'),'utf8');
  assert.deepEqual(ledger.trim().split('\n').map(s=>JSON.parse(s).status),['RESERVED','START_REQUESTED']);
  app.state='STOPPED';
  await assert.rejects(apply(p,approval,opts));assert.equal(writes.length,1);
});
test('Reject decision never triggers a write',async t=>{
  const {p,request,writes,opts,reviewer,now}=await setup(t);
  const reject=decide(p,request,'REJECT',reviewer.privateKey,now);
  await assert.rejects(apply(p,reject,opts));assert.equal(writes.length,0);
});
test('Cannot use one key for both roles',async t=>{
  const {p,request,asker,now}=await setup(t);
  assert.throws(()=>decide(p,request,'APPROVE',asker.privateKey,now));
  assert.throws(()=>decide({...p,approverKey:p.requesterKey},request,'APPROVE',asker.privateKey,now));
});
for(const [label,change] of [
  ['expired',x=>x.opts.clock=()=>x.now+900000],
  ['wrong space',x=>x.app.relationships.space.data.guid=randomUUID()],
  ['changed artifact',x=>x.droplet.guid=randomUUID()],
  ['application edited',x=>x.app.updated_at=new Date(x.now+2000).toISOString()],
  ['unexpected action',x=>x.request.plan.action='DELETE'],
  ['changed reference',x=>x.request.plan.ticket='CHG-99'],
  ['invalid signature',x=>x.approval.signature='invalid'],
  ['already started',x=>x.app.state='STARTED'],
  ['arbitrary parameter',x=>x.approval.body.extra='anything'],
]){
  test('Refuse '+label+' before POST',async t=>{
    const x=await setup(t);change(x);
    await assert.rejects(apply(x.p,x.approval,x.opts));
    assert.equal(x.writes.length,0);
  });
}
test('An ambiguous response consumes the decision and never retries automatically',async t=>{
  const {p,approval,opts}=await setup(t);let tries=0;
  const call=async(path,method)=>{
    if(method==='POST'){tries++;throw Error('timed out');}
    return opts.call(path,method);
  };
  assert.equal((await apply(p,approval,{...opts,call})).status,'UNKNOWN');
  await assert.rejects(apply(p,approval,{...opts,call}));
  assert.equal(tries,1);
});
test('Concurrent executions using one ledger cannot both dispatch',async t=>{
  const {p,approval,opts,writes}=await setup(t);
  const results=await Promise.allSettled([apply(p,approval,opts),apply(p,approval,opts)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(writes.length,1);
});
