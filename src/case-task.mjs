import {report} from './incident.mjs';
import {pathToFileURL} from 'node:url';

// Use operator-selected catalog IDs rather than shipping raw incident text to CF.
export async function caseTask(env){
  const bindings=Object.values(JSON.parse(env.VCAP_SERVICES||'{}')).flat().filter(s=>s.name==='lens-review');
  if(bindings.length!==1)throw Error('Expected one review binding');
  const {incident,inventory}=bindings[0].credentials;
  const r=await report(incident,inventory,{codesOnly:true});
  // Log only summary counts and stable codes. Do not log service aliases or generated text.
  return {status:r.status,evaluatedAt:r.evaluatedAt,observedAt:r.observedAt,ruleIds:r.triage.findings.map(f=>f.id),
    inventory:r.inventory.status,relatedEvents:r.correlation.matches.length,mode:r.brief.mode,
    citations:r.brief.citations};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(await caseTask(process.env)));}
  catch{console.error('UNKNOWN: Check sanitized lens-review binding.');process.exitCode=3;}
}
