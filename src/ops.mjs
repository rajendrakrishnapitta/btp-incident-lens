import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {boundedFile,jsonFile} from './knowledge.mjs';
import {inspectInventory} from './inventory.mjs';
import {report} from './incident.mjs';
import {receiver} from './inbox.mjs';
import {apply,decide,propose,validate} from './approval.mjs';

const [cmd,...args]=process.argv.slice(2);
const [a,b,c]=args;
const env=process.env;
const dir=fileURLToPath(new URL('../',import.meta.url));
const fixture=name=>jsonFile(join(dir,'examples',name+'.json'));
function requireThat(v){if(!v)throw Error();}
async function confirm(phrase,plan){
  requireThat(process.stdin.isTTY&&process.stderr.isTTY);
  const ui=createInterface({input:process.stdin,output:process.stderr});
  try {
    console.error(JSON.stringify(plan,null,2));
    requireThat(await ui.question('Enter '+phrase+' to continue: ')===phrase);
  }finally{ui.close();}
}
async function workflow(){
  const policy=await jsonFile(env.LENS_POLICY);
  if(cmd==='propose'){
    requireThat(args.length===1);
    return propose(policy,a,await boundedFile(env.LENS_SIGNING_KEY,8192));
  }
  const record=await jsonFile(a);
  if(cmd==='decide'){
    requireThat(args.length===2&&['APPROVE','REJECT'].includes(b));
    const plan=validate(policy,record);
    await confirm(b+' '+plan.ticket,plan);
    return decide(policy,record,b,await boundedFile(env.LENS_SIGNING_KEY,8192));
  }
  requireThat(args.length===1||(args.length===2&&b==='--execute'));
  if(b==='--execute'){
    requireThat(env.LENS_LEDGER&&env.LENS_ENABLE_START==='yes');
    const plan=validate(policy,record.body.request);
    await confirm('START '+plan.app,plan);
  }
  return apply(policy,record,{dir:env.LENS_LEDGER,commit:b==='--execute'});
}

async function main(){
  if(cmd==='demo'&&!args.length){
    const incident=await fixture('incident');
    return {simulation:true,...await report(incident,await fixture('inventory'),{
      folder:join(dir,'knowledge'),now:Date.parse(incident.observedAt)})};
  }
  if(cmd==='inventory'&&[1,2].includes(args.length))
    return inspectInventory(await jsonFile(a),Date.now(),b?await boundedFile(b):undefined);
  if(cmd==='case'&&(args.length===2||(args.length===3&&c==='--ai'))){
    return report(await jsonFile(a),await jsonFile(b),{
      enabled:c==='--ai',folder:env.LENS_KNOWLEDGE,inbox:env.LENS_INBOX});
  }
  if(cmd==='listen'&&!args.length){
    requireThat(env.LENS_INBOX);
    const server=await receiver(env.LENS_INBOX,env.LENS_WEBHOOK_TOKEN,env.LENS_SERVICE);
    server.on('error',()=>{console.error('Receiver unavailable');process.exitCode=3;});
    server.listen(8181,'127.0.0.1',()=>console.error('Listening on loopback port 8181'));
    return;
  }
  if(['propose','decide','apply'].includes(cmd))return workflow();
  throw Error();
}
try {
  process.umask(0o077);
  const result=await main();
  if(result){
    console.log(JSON.stringify(result,null,2));
    process.exitCode=result.simulation?0:({ALERT:2,UNKNOWN:3,REVIEW:1}[result.status]??0);
  }
}catch{
  console.error('Operation blocked or incomplete. Check the command, local policy, source data, permissions and audit ledger. See docs/OPERATIONS.md.');
  process.exitCode=3;
}
