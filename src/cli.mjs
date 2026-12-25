import {readFile,stat} from 'node:fs/promises';
import {analyze,samples} from './engine.mjs';
import {cloudFoundry,integration,binding} from './live.mjs';
import {compare} from './compare.mjs';
const [mode,arg,...extras]=process.argv.slice(2);
const usage='node src/cli.mjs demo | log FILE | compare BASE.json NEW.json | cf APP_NAME | integration';
try {
  if((mode==='compare'?extras.length!==1:extras.length>0) || (['demo','integration'].includes(mode)&&arg)) throw Error();
  let report;
  if(mode==='demo') report={source:'SIMULATED',...analyze(samples[0][1])};
  else if(mode==='compare') {
    const pair=await Promise.all([arg,extras[0]].map(async file=>{
      const f=await stat(file);
      if(!f.isFile()||f.size>500000) throw Error();
      return JSON.parse(await readFile(file,'utf8'));
    }));
    report=compare(...pair);
  }
  else if(mode==='log' && arg) {
    const f=await stat(arg);
    if(!f.isFile()||f.size>500000) throw Error();
    report={source:'Local excerpt',...analyze(await readFile(arg,'utf8'))};
  } else if(mode==='cf' && arg) report=await cloudFoundry(arg);
  else if(mode==='integration') report=await integration(binding());
  else throw Error();
  console.log(JSON.stringify(report,null,2));
  process.exitCode={OK:0,SIGNALS:1,REVIEW:1,ALERT:2,UNKNOWN:3}[report.status];
  if(mode==='demo') process.exitCode=0;
} catch {
  console.error('UNKNOWN. Check arguments, binding or file size (500 KB max). '+usage);
  process.exitCode=3;
}
