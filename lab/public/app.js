const el=id=>document.getElementById(id);
function tag(name,text,cls){
  const node=document.createElement(name);
  if(text!==undefined)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
let catalog=[],history=[],active,tab='catalog',busy=false,ready=false;
const lookup=id=>catalog.find(s=>s.id===id);
async function api(path,post=false){
  const r=await fetch('/api/'+path,post?{method:'POST',headers:{'X-Lens':'lab'}}:{});
  if(r.status===401)throw Error('Session ended. Reload to sign in again.');
  const data=await r.json();
  if(!r.ok)throw Error(data.error);
  return data;
}
function askState(){
  el('ask').hidden=!active?.findings.length||active.brief.mode==='Ollama';
  el('ask').disabled=!ready||busy;
}
async function status(){
  try{
    const info=await api('status');
    ready=info.ready;
    el('model').textContent=ready?'Ollama · '+info.model:'Model pending · rules available';
    el('auth').textContent=info.sso?'Keycloak':'';
  }catch{ready=false;el('model').textContent='Lab disconnected · reload'}
  el('model').className=ready?'ready':'';
  if(!busy)askState();
}
function nav(){
  const recent=tab==='recent';
  for(const id of ['catalog','recent'])el(id).setAttribute('aria-pressed',String(id===tab));
  el('hint').textContent=recent?'Reopen a saved run. Times are local.':'Select a fault to run a new drill.';
  const items=el('items');items.replaceChildren();
  for(const row of recent?history:catalog){
    const s=recent?lookup(row.scenario):row;
    if(!s)continue;
    const b=tag('button',s.name);
    b.append(tag('span',recent?new Date(row.created).toLocaleString()+' · '+row.stage:s.area),tag('b',s.status));
    b.setAttribute('aria-current',String(recent?active?.id===row.id:active?.scenario===s.id));
    b.onclick=()=>run(recent?'cases/'+row.id:'run/'+row.id,!recent);
    items.append(b);
  }
}
function entry(parent,id,title,text,meta){
  const node=tag('div',undefined,'entry');
  node.append(tag('b',id),tag('strong',title),tag('p',text),tag('span',meta));
  parent.append(node);
}
const stages={
  stopped:['Stopped','A simulated instance stopped after memory pressure. A restart exercise will not fix its memory limit.',[['request','Request start']]],
  pending:['Pending review','Practice reviewing a request to start this simulated instance. No change has been made.',[['approve','Approve'],['reject','Reject']]],
  approved:['Approved','The simulator will recheck the stopped state before starting this instance.',[['apply','Start simulated app']]],
  rejected:['Rejected','The simulator received no start command. Run the drill again to practice approval.'],
  starting:['Start pending','Refresh from History. If the state stays pending, run a new drill.'],
  running:['Running','The simulator confirmed this instance is running. The initial observations remain below for review.'],
  unverified:['Unverified','The simulator could not confirm the change. Run a new drill.']
};
function render(r){
  active=r;
  const s=lookup(r.scenario);
  el('case').hidden=false;el('loading').hidden=true;
  el('eyebrow').textContent='Orders QA   /   '+s.area+'   /   '+r.id.slice(0,8);
  el('title').textContent=s.name;
  el('http').textContent='HTTP '+s.status+'  ·  Simulated response';
  el('time').textContent=r.observed.replace('T',' ').replace('Z',' UTC');
  el('log').textContent=r.excerpt;
  for(const id of ['metrics','citations','signals','events','checks','docs','actions'])el(id).replaceChildren();
  for(const [n,label] of [[r.findings.length,'Log signals'],[r.checks.filter(c=>c.status!=='OK').length,'To review'],[r.events.length,'Event matches']]){
    const metric=tag('div');metric.append(tag('b',n),tag('span',label));el('metrics').append(metric);
  }
  const ai=r.brief.mode==='Ollama';
  el('mode').textContent=ai?'Local AI · '+r.brief.model:'Rule-based guidance';
  el('explanation').textContent=r.brief.explanation;
  el('warning').hidden=!r.brief.warning&&!ai;
  el('warning').textContent=r.brief.warning||'AI draft. Verify the summary against the evidence below.';
  for(const id of r.brief.citations){
    const a=tag('a',id);a.href='#'+id;
    a.onclick=()=>{el(id).open=true};
    el('citations').append(a);
  }
  for(const f of r.findings)entry(el('signals'),f.id,f.title,f.next,f.owner);
  if(!r.findings.length)el('signals').append(tag('p','No rule matched this response.'));
  for(const e of r.events)entry(el('events'),e.eventId,e.severity,e.minutesBefore+' minutes before the incident',e.ruleIds.join(', '));
  if(!r.events.length)el('events').append(tag('p','No related event in scope.'));
  for(const c of r.checks){
    const item=tag('div',undefined,'check');
    item.append(tag('b',c.status,c.status),tag('strong',c.name),tag('span',c.detail));el('checks').append(item);
  }
  for(const d of r.documents){
    const details=tag('details');details.id=d.id;
    details.append(tag('summary',d.title+' · '+d.id),tag('p',d.text));
    if(d.source.startsWith('https://')){
      const link=tag('a','Open external reference ↗');link.href=d.source;link.target='_blank';link.rel='noreferrer';
      details.append(link);
    }
    el('docs').append(details);
  }
  if(!r.documents.length)el('docs').append(tag('p','No matching passage.'));
  el('control').hidden=r.stage==='read-only';
  if(!el('control').hidden){
    const [title,hint,actions=[]]=stages[r.stage];
    el('state').textContent=title;el('instruction').textContent=hint;
    for(const [action,label] of actions){
      const b=tag('button',label,action==='reject'?'':'primary');
      b.onclick=()=>run('cases/'+r.id+'/'+action,true);el('actions').append(b);
    }
  }
  nav();
}
async function run(path,post=false){
  if(busy)return;
  busy=true;
  el('error').hidden=true;
  for(const b of document.querySelectorAll('button'))b.disabled=true;
  if(path?.endsWith('/ai'))el('ask').textContent='Thinking locally…';
  try{
    if(!path){
      [catalog,history]=await Promise.all([api('scenarios'),api('history')]);
      path=history.length?'cases/'+history[0].id:'run/orders';post=!history.length;
    }
    const data=await api(path,post);
    if(post)history=await api('history');
    render(data);
  }catch(e){
    el('error').textContent=e.message+' Reload to retry.';el('error').hidden=false;el('loading').hidden=true;
  }finally{
    busy=false;
    for(const b of document.querySelectorAll('button'))b.disabled=false;
    el('ask').textContent='Ask local AI';askState();
  }
}
for(const id of ['catalog','recent'])el(id).onclick=()=>{tab=id;nav()};
el('rerun').onclick=()=>run('run/'+active.scenario,true);
el('ask').onclick=()=>run('cases/'+active.id+'/ai',true);
status();setInterval(status,10000);run();
