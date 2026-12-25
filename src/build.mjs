import {readFile,writeFile,copyFile,mkdir,readdir,lstat} from 'node:fs/promises';
const template=await readFile(new URL('view.html',import.meta.url),'utf8');
const engine=(await readFile(new URL('engine.mjs',import.meta.url),'utf8')).replace(/^export /gm,'');
if(engine.includes('</script')) throw Error('Unexpected script terminator');
await writeFile('BTP-Incident-Lens.html',template.replace('/*ENGINE*/',()=>engine));
const files=['package.json','package-lock.json',...[
  'engine','live','worker','assess','compare','inbox','inventory','knowledge',
  'retrieve','explain','incident','case-task'
].map(name=>'src/'+name+'.mjs')];
for(const dir of ['stage','stage/src']){
  await mkdir(dir,{recursive:true});
  if(!(await lstat(dir)).isDirectory()) throw Error('Invalid staging directory');
  for(const file of await readdir(dir)){
    const target=dir+'/'+file;
    if(target==='stage/src')continue;
    if(!files.includes(target.slice(6))||!(await lstat(target)).isFile())
      throw Error('Unexpected file in stage. Review and use a clean build directory.');
  }
}
for(const name of files)await copyFile(name,'stage/'+name);

// Assemble an offline walkthrough with public fixtures only. Never include an operator registry.
const modules=[];
for(const name of ['engine','compare','assess','retrieve','explain']){
  const s=await readFile(new URL(name+'.mjs',import.meta.url),'utf8');
  modules.push((name==='explain'?s.split('function settings(')[0]:s)
    .replace(/^import .*?;$/gm,'').replace(/^export /gm,''));
}
const example={
  incident:JSON.parse(await readFile('examples/incident.json','utf8')),
  inventory:JSON.parse(await readFile('examples/inventory.json','utf8')),
  passages:[{id:'sample-1',title:'Orders QA runbook',kind:'runbook',tags:['CC-02','ID-04'],
    source:'Synthetic training example',text:'Confirm which component returned each response. Compare the failed OData path with the approved mapping. Keep requests separate until their identifiers match.'}]
};
const script=modules.join('\n')+'\nconst example='+JSON.stringify(example)+';';
if(/<\/script/i.test(script))throw Error();
const drill=await readFile(new URL('drill.html',import.meta.url),'utf8');
await writeFile('Operations-Review.html',drill.replace('/*DRILL*/',()=>script));
