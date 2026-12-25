import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {spawnSync} from 'node:child_process';
import {analyze,rules,samples} from '../src/engine.mjs';
import {binding,cloudFoundry,integration} from '../src/live.mjs';

for(const r of rules) test('Signature '+r.id+' · '+r.title,()=>{
  assert.deepEqual(analyze(r.example).findings.map(f=>f.id),[r.id]);
  assert.ok(r.url.startsWith('https://'));
});
test('Unknown and ambiguous signals do not assert healthy or infer exhaustion',()=>{
  for(const text of ['','Exit status 137','processed 401 sales orders','no errors','2025-12-01']) {
    assert.equal(analyze(text).status,'UNKNOWN');
  }
});
test('Specific evidence supersedes a generic response only on that line',()=>{
  assert.deepEqual(analyze('HTTP 403 CSRF token validation failed\nHTTP 403').findings.map(r=>r.id),['ID-04','WEB-02']);
});
test('Groups repeat lines and excludes user data from the export',()=>{
  const r=analyze(('private-record-789 HTTP 403 Forbidden\n').repeat(10));
  assert.equal(r.findings[0].count,10);
  assert.equal(r.findings[0].lines.length,6);
  assert.ok(!JSON.stringify(r).includes('private-record'));
});
test('Input size limit',()=>assert.throws(()=>analyze('a'.repeat(500001))));
test('Demo samples have distinct findings and unique rule IDs',()=>{
  assert.equal(new Set(rules.map(r=>r.id)).size,rules.length);
  for(const [,s] of samples)assert.ok(analyze(s).findings.length>=2);
});
const id='12345678-1234-1234-1234-123456789abc';
const healthy={state:'RUNNING',index:0,routable:true,mem_quota:100,disk_quota:100,usage:{mem:50,disk:20}};
function mockCF(stats=[healthy],state='STARTED',n=1){
  return async args=>{
    if(args[0]==='app')return id;
    assert.equal(args[0],'curl');assert.equal(args.length,2);
    if(args[1]==='/v3/apps/'+id)return JSON.stringify({guid:id,state});
    if(args[1]==='/v3/apps/'+id+'/processes?per_page=100')return JSON.stringify({resources:[{type:'web',guid:id,instances:n}]});
    assert.equal(args[1],'/v3/processes/'+id+'/stats');
    return JSON.stringify({resources:stats});
  };
}
test('Healthy CF sample uses only app guid and GETs',async()=>assert.equal((await cloudFoundry('orders',mockCF())).status,'OK'));
test('Crashes outrank absent metrics',async()=>assert.equal((await cloudFoundry('orders',mockCF([{index:0,state:'CRASHED'}]))).status,'ALERT'));
test('Non-routable web instance',async()=>assert.equal((await cloudFoundry('orders',mockCF([{...healthy,routable:false}]))).status,'ALERT'));
test('A single hot instance warrants review',async()=>assert.equal((await cloudFoundry('orders',mockCF([{...healthy,usage:{mem:92,disk:80}}]))).status,'REVIEW'));
test('Missing quota produces unknown',async()=>assert.equal((await cloudFoundry('orders',mockCF([{...healthy,mem_quota:null}]))).status,'UNKNOWN'));
test('Stopped app is a review item',async()=>assert.equal((await cloudFoundry('orders',mockCF([],'STOPPED'))).status,'REVIEW'));
test('Partial capacity',async()=>assert.equal((await cloudFoundry('orders',mockCF([healthy],'STARTED',2))).status,'REVIEW'));
test('CLI failure and invalid names cannot pass',async()=>{
  let used=0;
  const fail=async()=>{used++;throw Error('confidential');};
  assert.equal((await cloudFoundry('--help',fail)).status,'UNKNOWN');assert.equal(used,0);
  const r=await cloudFoundry('orders',fail);assert.equal(r.status,'UNKNOWN');assert.ok(!JSON.stringify(r).includes('confidential'));
});
const c={oauth:{clientid:'fiction',clientsecret:'dummy-local-only',tokenurl:'https://sample.authentication.eu10.hana.ondemand.com/oauth/token',url:'https://demo.example.eu10.hana.ondemand.com'}};
const when=Date.parse('2026-04-01T00:05:10Z');
function mockAPI(counts,urls=[]){
  return async (u,options)=>{
    assert.equal(options.redirect,'error');
    if(u.pathname==='/oauth/token'){
      assert.equal(options.method,'POST');
      return {ok:true,json:async()=>({access_token:'fixture-value'})};
    }
    assert.equal(options.method,'GET');assert.equal(u.pathname,'/api/v1/MessageProcessingLogs');
    assert.equal(u.searchParams.get('$select'),'Status');
    assert.equal(u.searchParams.get('$top'),'1');assert.equal(u.searchParams.get('$inlinecount'),'allpages');
    const filter=u.searchParams.get('$filter');
    assert.ok(filter.includes("LogStart ge datetime'2026-03-31T23:50:10'"));
    const state=filter.match(/Status eq '([A-Z]+)'/)[1];urls.push(state);
    return {ok:true,json:async()=>({d:{__count:counts[state],results:[{irrelevant:'confidential'}]}})};
  };
}
const base={FAILED:'0',RETRY:'0',ESCALATED:'0',COMPLETED:'20'};
test('Counts for exactly four states, cross-midnight UTC, no credentials returned',async()=>{
  const urls=[];
  const r=await integration(c,mockAPI(base,urls),when);
  assert.equal(r.status,'OK');assert.deepEqual(urls,['FAILED','ESCALATED','RETRY','COMPLETED']);
  assert.doesNotMatch(JSON.stringify(r),/fixture-value|confidential|dummy-local-only/);
});
for(const [label,counts,status] of [
  ['Failed messages',{FAILED:4},'ALERT'],['Escalated messages',{ESCALATED:1},'ALERT'],
  ['Retries',{RETRY:8},'REVIEW'],['No traffic',{COMPLETED:0},'UNKNOWN'],
  ['Invalid OData count',{FAILED:'n/a'},'UNKNOWN'],['Count omitted',{RETRY:undefined},'UNKNOWN']
])test(label,async()=>assert.equal((await integration(c,mockAPI({...base,...counts}),when)).status,status));
test('Refuse untrusted origins before sending credentials',async()=>{
  let sent=0;
  for(const url of ['https://localhost','http://a.hana.ondemand.com','https://a.hana.ondemand.com.other.example','https://a.hana.ondemand.com/path']){
    const r=await integration({...c.oauth,url},async()=>{sent++});assert.equal(r.status,'UNKNOWN');
  }
  assert.equal(sent,0);
});
test('Missing access is unknown and error text is omitted',async()=>{
  const r=await integration(c,async()=>{throw Error('sensitive');});
  assert.equal(r.status,'UNKNOWN');assert.doesNotMatch(JSON.stringify(r),/sensitive/);
});
test('Explicit service binding required',()=>{
  const obj={name:'lens-monitor',credentials:c};
  assert.deepEqual(binding({VCAP_SERVICES:JSON.stringify({example:[obj]})}),c);
  assert.throws(()=>binding({VCAP_SERVICES:JSON.stringify({a:[obj,obj]})}));
});
test('CLI fixture and exit status',()=>{
  const result=spawnSync(process.execPath,['src/cli.mjs','log','examples/sales-order.log']);
  assert.equal(result.status,1);assert.equal(JSON.parse(result.stdout).findings.length,2);
});
test('HTML script, sample selection, filter, reset and safe export using a DOM stub',()=>{
  const html=readFileSync('BTP-Incident-Lens.html','utf8');
  const source=html.split('<script>')[1].split('</script>')[0];
  assert.ok(html.includes("connect-src 'none'"));
  class E {
    constructor(){this.children=[];this.value='';}
    setAttribute(){} append(...items){this.children.push(...items);}
    replaceChildren(){this.children=[];}focus(){}click(){}scrollIntoView(){}
  }
  const nodes=new Map();
  const get=id=>{if(!nodes.has(id)) nodes.set(id,new E());return nodes.get(id);};
  let output;
  runInNewContext(source,{document:{getElementById:get,createElement:()=>new E()},
    Blob:class {constructor(parts){output=parts[0];}},URL:{createObjectURL:()=>'',revokeObjectURL(){}},setTimeout:()=>{}});
  assert.equal(get('cards').children.length,2);
  assert.equal(get('list').children.length,22);
  get('samples').children[2].onclick();assert.equal(get('cards').children.length,3);
  get('search').value='PKIX';get('search').oninput();assert.equal(get('list').children.length,1);
  get('input').value='HTTP 403 Forbidden private-sample';get('input').oninput();
  assert.equal(get('export').disabled,true);get('run').onclick();get('export').onclick();
  assert.doesNotMatch(output,/private-sample/);assert.equal(JSON.parse(output).findings.length,1);
  get('reset').onclick();assert.equal(get('cards').children.length,0);
});
import {compare} from '../src/compare.mjs';
const example=JSON.parse(readFileSync('examples/baseline.json','utf8'));
test('Destination comparison does not print property values',()=>{
  const r=compare(example,JSON.parse(readFileSync('examples/candidate.json','utf8')));
  assert.deepEqual(r.changed,['Authentication','CloudConnectorLocationId','Path']);
  assert.doesNotMatch(JSON.stringify(r),/example.invalid|PROD|BasicAuthentication/);
});
test('Missing proxy and malformed URLs are not healthy',()=>{
  assert.equal(compare(example,{}).status,'UNKNOWN');
  assert.equal(compare(example,{...example,URL:'https://example.org/?q=private'}).status,'UNKNOWN');
});
test('Unselected properties ignored and wrapped configuration supported',()=>{
  assert.equal(compare(example,{destinationConfiguration:{...example,extra:'unused'}}).status,'OK');
});
test('All seven configuration fields checked',()=>{
  const r=compare(example,{Type:'HTTP',URL:'https://other.example.invalid',Authentication:'NoAuthentication',ProxyType:'Internet'});
  assert.equal(r.changed.length,7);
});
