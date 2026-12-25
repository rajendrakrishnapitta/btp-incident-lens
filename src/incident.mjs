import {analyze,rules} from './engine.mjs';
import {correlate} from './assess.mjs';
import {inspectInventory} from './inventory.mjs';
import {corpus} from './knowledge.mjs';
import {retrieve} from './retrieve.mjs';
import {explain} from './explain.mjs';
import {readInbox} from './inbox.mjs';

export async function report(incident,inventory,opts={}){
  const now=opts.now??Date.now();
  let hits;
  if(opts.codesOnly){
    // For an approved snapshot from a service binding, accept only catalog identifiers.
    const ids=incident.ruleIds;
    if(!Array.isArray(ids)||!ids.length||ids.length>rules.length||new Set(ids).size!==ids.length||
       Object.hasOwn(incident,'excerpt')) throw Error('Expected reviewed identifiers');
    const findings=ids.map(id=>{
      const r=rules.find(r=>r.id===id);
      if(!r)throw Error('Unknown rule');
      const {pattern,example,...safe}=r;
      return safe;
    });
    hits={status:'SUPPLIED',findings};
  }else hits=analyze(incident.excerpt);
  const events=incident.events??[];
  if(!Array.isArray(events))throw Error('Expected events');
  const matches=correlate(incident,hits.findings,[...events,...(opts.inbox?await readInbox(opts.inbox):[])]);
  const checks=inspectInventory(inventory,now,opts.pem);
  const docs=await corpus(opts.folder,incident.service,now);
  const evidence=retrieve(hits.findings,docs);
  const brief=await explain(hits.findings,docs,opts);
  const links=[...new Set([...evidence.map(x=>x.id),...brief.citations])].map(id=>{
    const {kind,source,title}=docs.find(x=>x.id===id);
    return {id,kind,source,title};
  });
  return {evaluatedAt:new Date(now).toISOString(),observedAt:incident.observedAt,
    status:checks.status==='ALERT'||matches.matches.some(e=>e.severity==='ERROR')?'ALERT':
      checks.status==='UNKNOWN'||!hits.findings.length||brief.warning?'UNKNOWN':'REVIEW',
    triage:hits,inventory:checks,correlation:matches,brief,sources:links,
    remediation:'Separate human review required. No change requested or executed.'};
}
