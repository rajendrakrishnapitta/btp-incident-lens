// Only the stopped-app start operation is supported. No log or model content becomes a command.
import {createPublicKey,randomUUID,sign,verify} from 'node:crypto';
import {mkdir,open} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {alias} from './assess.mjs';
import {digest} from './knowledge.mjs';
const exec=promisify(execFile);
const guid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const check=ok=>{if(!ok)throw Error('Workflow policy or state check failed');};
const exact=(o,keys)=>o&&Object.keys(o).sort().join('|')===keys.split(' ').sort().join('|');
const bytes=o=>Buffer.from(JSON.stringify(o));
function publicKey(pem){
  check(typeof pem==='string'&&pem.startsWith('-----BEGIN PUBLIC KEY-----'));
  const key=createPublicKey(pem);
  check(key.asymmetricKeyType==='ed25519');
  return key;
}
function policy(p){
  check(exact(p,'appGuid spaceGuid requesterKey approverKey'));
  check([p.appGuid,p.spaceGuid].every(s=>typeof s==='string'&&guid.test(s)));
  check(!publicKey(p.requesterKey).equals(publicKey(p.approverKey)));
}
export async function controller(path,method='GET'){
  const args=['curl',path,'-X',method];
  const {stdout}=await exec('cf',args,{timeout:20000,maxBuffer:500000,env:{...process.env,CF_TRACE:'false'}});
  const result=JSON.parse(stdout);
  check(!result.errors);
  return result;
}
async function inspect(p,call){
  const app=await call('/v3/apps/'+p.appGuid,'GET');
  check(app.guid===p.appGuid&&app.relationships?.space?.data?.guid===p.spaceGuid);
  check(app.state==='STOPPED'&&Number.isFinite(Date.parse(app.updated_at)));
  const droplet=await call('/v3/apps/'+p.appGuid+'/droplets/current','GET');
  check(guid.test(droplet.guid)&&droplet.state==='STAGED');
  return {updated:app.updated_at,droplet:droplet.guid};
}
export async function propose(p,ticket,key,{call=controller,now=Date.now()}={}){
  policy(p);check(alias(ticket));
  const current=await inspect(p,call);
  const plan={id:randomUUID(),action:'START_STOPPED_APP',ticket,app:p.appGuid,space:p.spaceGuid,
    ...current,created:now,expires:now+900000};
  const request={plan,signature:sign(null,bytes(plan),key).toString('base64')};
  validate(p,request,now);
  return request;
}
export function validate(p,request,now=Date.now()){
  policy(p);
  check(exact(request,'plan signature'));
  const q=request.plan;
  check(exact(q,'id action ticket app space updated droplet created expires'));
  check(q.app===p.appGuid&&q.space===p.spaceGuid&&q.action==='START_STOPPED_APP'&&guid.test(q.id)&&
    alias(q.ticket)&&guid.test(q.droplet)&&Number.isFinite(Date.parse(q.updated)));
  check(Number.isSafeInteger(q.created)&&q.created<=now&&q.expires-q.created===900000&&q.expires>now);
  check(verify(null,bytes(q),publicKey(p.requesterKey),Buffer.from(request.signature,'base64')));
  return q;
}
export function decide(p,request,decision,key,now=Date.now()){
  validate(p,request,now);
  check(['APPROVE','REJECT'].includes(decision));
  const body={request,decision,decided:now};
  const signature=sign(null,bytes(body),key);
  check(verify(null,bytes(body),publicKey(p.approverKey),signature));
  return {body,signature:signature.toString('base64')};
}
export async function apply(p,record,{dir,commit=false,call=controller,clock=Date.now}={}){
  check(exact(record,'body signature')&&exact(record.body,'request decision decided'));
  const {body,signature}=record;
  const plan=validate(p,body.request,clock());
  check(verify(null,bytes(body),publicKey(p.approverKey),Buffer.from(signature,'base64')));
  check(Number.isSafeInteger(body.decided)&&body.decided>=plan.created&&body.decided<=clock()&&body.decision==='APPROVE');
  const current=await inspect(p,call);
  check(current.updated===plan.updated&&current.droplet===plan.droplet);
  const receipt={requestId:plan.id,ticket:plan.ticket,decisionDigest:digest(bytes(body))};
  if(commit!==true)return {...receipt,status:'DRY_RUN'};
  check(typeof dir==='string'&&dir.length&&clock()<plan.expires);
  await mkdir(dir,{recursive:true,mode:0o700});
  // One durable reservation per request. A failed/ambiguous POST also consumes the approval.
  const f=await open(join(dir,plan.id+'.jsonl'),'wx',0o600);
  async function audit(status){
    const entry={...receipt,status,utc:new Date(clock()).toISOString()};
    await f.appendFile(JSON.stringify(entry)+'\n');await f.sync();
    return entry;
  }
  try {
    await audit('RESERVED');
    check(clock()<plan.expires);
    try{
      const app=await call('/v3/apps/'+plan.app+'/actions/start','POST');
      check(app.guid===plan.app&&app.state==='STARTED');
      const readback=await call('/v3/apps/'+plan.app,'GET');
      check(readback.guid===plan.app&&readback.state==='STARTED'&&readback.relationships?.space?.data?.guid===plan.space);
      return await audit('START_REQUESTED');
    } catch {return await audit('UNKNOWN');}
  }finally{await f.close();}
}
