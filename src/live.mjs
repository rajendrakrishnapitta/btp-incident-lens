import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {docs} from './engine.mjs';

const run = promisify(execFile);
const digits = /^\d+$/;
const guid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const statuses = ['FAILED','ESCALATED','RETRY','COMPLETED'];
function summary(checks) {
  const status=['ALERT','UNKNOWN','REVIEW','OK'].find(s=>checks.some(c=>c.status===s));
  return {status:status||'UNKNOWN',checks};
}
function unknown(name,why) {return {name,status:'UNKNOWN',detail:why};}
async function cf(args) {
  const {stdout}=await run('cf',args,{timeout:15000,maxBuffer:2**21,env:{...process.env,CF_TRACE:'false'}});
  return stdout.trim();
}
function finite(x){return Number.isFinite(x)&&x>=0;}
function resources(data){
  if(!Array.isArray(data?.resources)||data.pagination?.next||data.errors) throw Error('Incomplete result');
  return data.resources;
}
export async function cloudFoundry(app,call=cf) {
  const checks=[];
  const get=async path=>JSON.parse(await call(['curl',path]));
  try {
    if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,126}$/.test(app) || typeof app!=='string') throw Error();
    const id=(await call(['app',app,'--guid'])).trim();
    if(!guid.test(id)) throw Error();
    const a=await get('/v3/apps/'+id);
    if(a.guid!==id || !['STARTED','STOPPED'].includes(a.state)) throw Error();
    checks.push({name:'Desired application state',status:a.state==='STARTED'?'OK':'REVIEW',detail:a.state});
    if(a.state==='STARTED'){
      const ps=resources(await get('/v3/apps/'+id+'/processes?per_page=100'));
      if(!ps.length) checks.push(unknown('Processes','No process definitions returned.'));
      for (const [i,p] of ps.entries()){
        const label=(p.type==='web'?'Web':'Process')+' #'+(i+1);
        try {
          if(!guid.test(p.guid)||!Number.isSafeInteger(p.instances)||p.instances<0) throw Error();
          if(!p.instances){
            checks.push({name:label,status:'REVIEW',detail:'Desired count is zero. Confirm this is intentional.'});
            continue;
          }
          const stats=resources(await get('/v3/processes/'+p.guid+'/stats'));
          if(stats.some(s=>!Number.isSafeInteger(s.index)||s.index<0||!['CRASHED','DOWN','RUNNING','STOPPING','STARTING'].includes(s.state))
             ||new Set(stats.map(s=>s.index)).size!==stats.length) throw Error();
          const up=stats.filter(s=>s.state==='RUNNING');
          const unavailable=stats.filter(s=>['CRASHED','DOWN'].includes(s.state)).length;
          const status=unavailable?'ALERT':!stats.length?'UNKNOWN':up.length!==p.instances||stats.length!==p.instances?'REVIEW':'OK';
          checks.push({name:label+' instances',status,detail:up.length+' running / '+p.instances+' desired, '+unavailable+' down or crashed. Compare recent app events.'});
          if(p.type==='web' && up.length){
            const no=up.filter(s=>s.routable===false).length;
            const missing=up.filter(s=>typeof s.routable!=='boolean').length;
            checks.push({name:label+' readiness',status:no?'ALERT':missing?'UNKNOWN':'OK',
              detail:no+' unroutable, '+missing+' without readiness data. Confirm the app is intended to serve traffic.'});
          }
          for(const key of ['mem','disk']){
            const name=label+(key==='mem'?' memory':' disk');
            const valid=up.filter(s=>finite(s.usage?.[key])&&finite(s[key+'_quota'])&&s[key+'_quota']>0);
            if(!valid.length){checks.push(unknown(name,'No usable running-instance metrics.'));continue;}
            const peak=Math.max(...valid.map(s=>100*s.usage[key]/s[key+'_quota']));
            checks.push({name,status:peak>=90?'REVIEW':valid.length===up.length?'OK':'UNKNOWN',
              detail:peak.toFixed(1)+'% highest sampled usage across '+valid.length+'/'+up.length+' running instances. Review threshold 90%.'});
          }
        } catch {checks.push(unknown(label,'Process stats unavailable, incomplete or unsupported.'));}
      }
    }
  } catch {checks.push(unknown('Cloud Foundry','Check the targeted org and space, app name, CLI login and read permissions.'));}
  return {source:'Cloud Foundry v3',utc:new Date().toISOString(),reference:docs.cf,...summary(checks)};
}

function endpoint(value,token) {
  const u=new URL(value);
  if(u.protocol!=='https:' || u.username || u.password || u.port || u.search || u.hash ||
     !u.hostname.endsWith('.hana.ondemand.com') || (token && !u.hostname.includes('.authentication.')) ||
     (token ? !/^\/oauth\/token\/?$/.test(u.pathname) : u.pathname!=='/')) throw Error();
  return u;
}
export function binding(env=process.env){
  const services=Object.values(JSON.parse(env.VCAP_SERVICES||'{}')).flat()
    .filter(s=>s.name==='lens-monitor');
  if(services.length!==1) throw Error();
  return services[0].credentials;
}
async function json(url,opts,request){
  const res=await request(url,{...opts,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!res.ok) throw Error();
  return res.json();
}
export async function integration(credentials,request=fetch,now=Date.now()) {
  const end=new Date(now).toISOString().slice(0,19);
  const start=new Date(now-900000).toISOString().slice(0,19);
  const checks=[];
  try {
    const key=credentials?.oauth || credentials;
    const api=endpoint(key?.url||credentials?.url,false);
    const token=endpoint(key?.tokenurl,true);
    if(![key.clientid,key.clientsecret].every(s=>typeof s==='string'&&s.length>0)) throw Error();
    const basic=Buffer.from(key.clientid+':'+key.clientsecret).toString('base64');
    const session=await json(token,{method:'POST',headers:{Authorization:'Basic '+basic,
      'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'},request);
    if(typeof session.access_token!=='string'||!session.access_token) throw Error();
    for(const state of statuses){
      try {
        const url=new URL('/api/v1/MessageProcessingLogs',api);
        const filter="Status eq '"+state+"' and LogStart ge datetime'"+start+"' and LogStart lt datetime'"+end+"'";
        url.search=new URLSearchParams({'$filter':filter,'$inlinecount':'allpages','$select':'Status','$top':'1','$format':'json'}).toString().replaceAll('+','%20');
        const body=await json(url,{method:'GET',headers:{Accept:'application/json',Authorization:'Bearer '+session.access_token}},request);
        const count=body?.d?.__count;
        if(!['number','string'].includes(typeof count)||!digits.test(String(count))||!Number.isSafeInteger(Number(count))) throw Error();
        const n=Number(count);
        checks.push({name:state,count:n,status:!n||state==='COMPLETED'?'OK':state==='RETRY'?'REVIEW':'ALERT',
          detail:n+' message(s) started in the window. '+(n&&state!=='COMPLETED'?'Review the flow in Monitor Message Processing.':'')});
      } catch {checks.push(unknown(state,'Message count unavailable. Check API access and OData response.'));}
    }
    if(checks.every(c=>c.count===0)) checks.push(unknown('Traffic','No messages in the four selected states. Check expected traffic.'));
  } catch {checks.push(unknown('Integration Suite','Check the lens-monitor API binding, supported endpoint format and OAuth grant.'));}
  return {source:'Cloud Integration MPL',startUTC:start+'Z',endUTC:end+'Z',reference:docs.messages,...summary(checks)};
}
