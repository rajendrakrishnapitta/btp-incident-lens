import {compare} from './compare.mjs';
import {layers} from './engine.mjs';
// Pure functions shared with the offline review page. Never return connected URLs or raw logs.
export function alias(value) {
  return typeof value==='string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(value);
}
export function instant(value) {
  if (typeof value!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return NaN;
  const ms=Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,19)===value.slice(0,19) ? ms : NaN;
}
export function grade(rows) {
  return ['ALERT','UNKNOWN','REVIEW','OK'].find(k=>rows.some(r=>r.status===k)) || 'UNKNOWN';
}
export function preflight(input, at) {
  if(!Number.isFinite(at)) throw Error('Invalid evaluation time');
  const rows=[];
  const add=(name,status,detail)=>rows.push({name,status,detail});
  const day=86400000;
  const certs=input?.certificates;
  if(!Array.isArray(certs)||!certs.length) add('Certificates','UNKNOWN','Supply certificate metadata or public PEM files.');
  else for(const c of certs) {
    const until=instant(c?.expiresAt), from=c?.validFrom===undefined ? -Infinity : instant(c.validFrom);
    const label='Certificate · '+(alias(c?.alias)?c.alias:'unidentified');
    if(!alias(c?.alias)||!Number.isFinite(until)||Number.isNaN(from)||from>=until)
      add(label,'UNKNOWN','Invalid certificate metadata.');
    else if(from>at) add(label,'ALERT','Not yet valid. Check UTC time and the deployment date.');
    else if(until<=at) add(label,'ALERT','Expired. Verify the active certificate and renewal owner.');
    else {
      const days=(until-at)/day;
      add(label,days<=7?'ALERT':days<=30?'REVIEW':'OK',Math.ceil(days)+' day(s) until expiry · '+c.expiresAt);
    }
  }
  const pairs=input?.destinations;
  if(!Array.isArray(pairs)||!pairs.length) add('Destinations','UNKNOWN','No destination comparison supplied.');
  else for(const pair of pairs) {
    const result=compare(pair?.baseline,pair?.candidate);
    add('Destination · '+(alias(pair?.alias)?pair.alias:'comparison'),result.status,
      result.changed?.length?'Review differences in '+result.changed.join(', '):
      result.status==='OK'?'Seven selected fields match.':result.note);
  }
  const {required,assigned,complete}=input?.entitlements||{};
  const units=n=>Number.isSafeInteger(n)&&n>=0;
  if(!Array.isArray(required)||!required.length||!Array.isArray(assigned))
    add('Entitlements','UNKNOWN','Supply a baseline and scoped inventory.');
  else for(const r of required){
    if(!alias(r?.service)||!alias(r?.plan)||!units(r?.additional)){
      add('Entitlement','UNKNOWN','Invalid service, plan or requested units.');continue;
    }
    const match=a=>a?.service===r.service&&a?.plan===r.plan;
    const list=assigned.filter(match), label='Entitlement · '+r.service+' / '+r.plan;
    if(required.filter(match).length!==1||list.length>1) add(label,'UNKNOWN','Duplicate plan. Consolidate its units.');
    else if(!list.length) add(label,complete===true?'ALERT':'UNKNOWN','Plan absent from supplied inventory.');
    else {
      const a=list[0];
      if(a.enabled===false) add(label,'ALERT','Plan is disabled.');
      else if(a.enabled!==true) add(label,'UNKNOWN','Missing assignment status.');
      else if(a.unlimited===true&&a.limit===undefined) add(label,'OK','Enabled, declared unlimited.');
      else if(!units(a.limit)||!units(a.used)||a.unlimited===true) add(label,'UNKNOWN','Supply consistent quota and usage.');
      else {
        const free=a.limit-a.used;
        add(label,free<r.additional?'ALERT':free===r.additional?'REVIEW':'OK',
          free+' available · '+r.additional+' requested');
      }
    }
  }
  return {status:grade(rows),checks:rows};
}

export function eventRecord(e) {
  const keys=['eventId','service','area','at','state','severity'];
  if(!e||Object.keys(e).length!==keys.length||!keys.every(k=>Object.hasOwn(e,k))||
    !alias(e.eventId)||!alias(e.service)||!Object.hasOwn(layers,e.area)||
    !Number.isFinite(instant(e.at))||!['OPEN','CLOSED'].includes(e.state)||
    !['WARNING','ERROR'].includes(e.severity)) throw Error('Invalid mapped event');
  return Object.fromEntries(keys.map(k=>[k,e[k]]));
}

export function correlate(incident,hits,events) {
  const when=instant(incident.observedAt);
  if(!alias(incident.service)||!Number.isFinite(when)||!Array.isArray(events)||events.length>10000)
    throw Error('Invalid incident scope');
  const active=new Map();
  const topics=new Set(hits.map(x=>x.id.split('-')[0]));
  for(const raw of events) {
    const e=eventRecord(raw);
    if(e.service!==incident.service||instant(e.at)>when)continue;
    const key=e.eventId, prev=active.get(key);
    if(prev&&prev.area!==e.area) throw Error('Event identity conflict');
    if(prev&&instant(prev.at)===instant(e.at)&&
      (prev.state!==e.state||prev.severity!==e.severity))throw Error('Conflicting event updates');
    if(!prev||instant(prev.at)<instant(e.at))active.set(key,e);
  }
  const matches=[...active.values()].filter(e=>e.state==='OPEN'&&topics.has(e.area)&&when-instant(e.at)<=900000)
    .map(e=>({eventId:e.eventId,area:e.area,severity:e.severity,at:e.at,
      minutesBefore:Math.round((when-instant(e.at))/60000),ruleIds:hits.filter(h=>h.id.startsWith(e.area+'-')).map(h=>h.id)}))
    .sort((a,b)=>instant(b.at)-instant(a.at));
  return {status:matches.length?'RELATED':'UNKNOWN',matches};
}
