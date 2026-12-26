// Run in the dashboard container. Writes synthetic cases to history.
import assert from 'node:assert/strict';
import {scenarios} from './scenarios.mjs';
const url='http://127.0.0.1:8080/api/';
async function call(path,post=false,expected=200){
  const r=await fetch(url+path,{method:post?'POST':'GET',headers:{Origin:'http://127.0.0.1:8080','X-Lens':'lab'},
    signal:AbortSignal.timeout(195000)});
  assert.equal(r.status,expected,path+' returned '+r.status+'. Use the default lab without SSO.');
  return r.json();
}
const status=await call('status');
console.log('Model installed:',status.ready);
assert.equal((await call('scenarios')).length,scenarios.length);
for(const s of scenarios){
  const r=await call('run/'+s.id,true);
  assert.deepEqual(r.findings.map(f=>f.id).sort(),[...s.signals].sort());
  assert.equal(r.events.length,s.signals.length?1:0);
  const path='cases/'+r.id;
  if(s.id==='orders'){
    assert.equal(r.checks.filter(c=>c.status!=='OK').length,3);
    await call(path+'/request',true,409);
  }
  if(s.id==='crash'){
    await call(path+'/apply',true,409);
    for(const [op,stage] of [['request','pending'],['approve','approved'],['apply','running']]){
      assert.equal((await call(path+'/'+op,true)).stage,stage);
    }
    await call(path+'/apply',true,409);
    const other=await call('run/crash',true);
    await call('cases/'+other.id+'/request',true);
    assert.equal((await call('cases/'+other.id+'/reject',true)).stage,'rejected');
    await call('cases/'+other.id+'/apply',true,409);
  }
  if(s.id==='unknown'){
    assert.equal((await call(path+'/ai',true)).brief.mode,'local');
  }else if(process.argv.includes('--all-ai')||s.id==='orders'&&process.argv.includes('--ai')){
    assert.ok(status.ready,'Wait for model installation. Check docker compose logs model');
    const {brief}=await call(path+'/ai',true);
    assert.equal(brief.mode,'Ollama',brief.warning);
    assert.ok(brief.citations.length&&brief.citations.every(id=>r.documents.some(d=>d.aiAllowed&&d.id===id)));
    assert.deepEqual((await call(path)).brief,brief);
    console.log(brief.explanation);
  }
  assert.ok((await call('history')).some(item=>item.id===r.id));
  console.log('PASS',s.id);
}
console.log('Lab smoke checks passed.');
