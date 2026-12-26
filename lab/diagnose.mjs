import {fileURLToPath} from 'node:url';
import {report} from '../src/incident.mjs';
import {corpus} from '../src/knowledge.mjs';
import {retrieve} from '../src/retrieve.mjs';
import {fixture} from './scenarios.mjs';

const folder=fileURLToPath(new URL('../knowledge/',import.meta.url));
export async function diagnose(s,sim){
  const {incident,inventory}=fixture(s);
  const [result,events]=await Promise.all([sim(s.path,s.status),sim('/events/'+s.id)]);
  incident.excerpt=s.id==='mapping'?result.d.results[0].Error:result.error.message;
  incident.events=events;
  const now=Date.parse(incident.observedAt);
  const r=await report(incident,inventory,{now,folder});
  const docs=retrieve(r.triage.findings,await corpus(folder,incident.service,now));
  return {scenario:s.id,excerpt:incident.excerpt,observed:r.observedAt,
    findings:r.triage.findings,checks:r.inventory.checks,events:r.correlation.matches,
    documents:docs,brief:r.brief};
}
export function transport(base){
  return async (path,expected=200,method='GET')=>{
    const res=await fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(5000)});
    if(res.status!==expected)throw Error('Simulator unavailable');
    return res.json();
  };
}
