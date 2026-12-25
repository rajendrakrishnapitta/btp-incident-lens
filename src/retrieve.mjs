import {rules} from './engine.mjs';

// Curated summaries, not copies of restricted support content.
export function references() {
  return rules.map(r=>({id:'guide-'+r.id,title:r.title,kind:'guide',source:r.url,
    tags:[r.id],text:r.why+' '+r.next+' '+r.verify,aiAllowed:true}));
}
function tokens(s){
  return new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g)||[]).filter(t=>!['the','and','with','for','this','from','check','your','that'].includes(t)));
}
// Filter by scope upstream. Rank by explicit rule tags and inverse document frequency.
export function retrieve(findings,docs,limit=5){
  if(!findings.length)return [];
  const matching=new Set(findings.map(r=>r.id));
  const q=tokens(findings.map(f=>f.title+' '+f.next).join(' '));
  const df=new Map();
  const index=docs.map(doc=>{
    const words=tokens(doc.title+' '+doc.text);
    for(const w of words)df.set(w,(df.get(w)||0)+1);
    return {doc,words};
  });
  return index.flatMap(({doc,words})=>{
    const tags=doc.tags.filter(t=>matching.has(t));
    if(!tags.length)return [];
    let score=tags.length*20+(doc.kind==='runbook'?5:0);
    for(const t of q)if(words.has(t)) score+=Math.log(1+docs.length/df.get(t));
    return [{...doc,score:Math.round(score*10)/10}];
  }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,limit);
}
