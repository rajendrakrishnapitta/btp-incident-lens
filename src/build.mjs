import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
const template=await readFile(new URL('view.html',import.meta.url),'utf8');
const engine=(await readFile(new URL('engine.mjs',import.meta.url),'utf8')).replace(/^export /gm,'');
if(engine.includes('</script')) throw Error('Unexpected script terminator');
await writeFile('BTP-Incident-Lens.html',template.replace('/*ENGINE*/',()=>engine));
await mkdir('stage/src',{recursive:true});
for(const name of ['package.json','package-lock.json','src/engine.mjs','src/live.mjs','src/worker.mjs']){
  await copyFile(name,'stage/'+name);
}
