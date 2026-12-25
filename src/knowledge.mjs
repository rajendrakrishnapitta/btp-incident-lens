import {createHash} from 'node:crypto';
import {readFile,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {rules} from './engine.mjs';
import {alias,instant} from './assess.mjs';
import {references} from './retrieve.mjs';

export async function boundedFile(file,limit=500000){
  const s=await lstat(file);
  if(!s.isFile()||s.size>limit)throw Error('Invalid file');
  const data=await readFile(file);
  if(data.length>limit)throw Error('Oversized input');
  return data.toString('utf8');
}
export const jsonFile=async path=>JSON.parse(await boundedFile(path));
export const digest=text=>createHash('sha256').update(text).digest('hex');

// Registry and approval fields must be managed outside the incident intake channel.
export async function corpus(folder,service,now=Date.now()){
  const docs=references();
  if(!folder)return docs;
  if(!alias(service)||!Number.isFinite(now))throw Error();
  const registry=await jsonFile(join(folder,'registry.json'));
  if(!Array.isArray(registry)||registry.length>150)throw Error('Invalid registry');
  const seen=new Set();
  for(const entry of registry){
    if(entry.approved!==true||entry.service!==service||!(instant(entry.validUntil)>now))continue;
    if(!alias(entry.id)||seen.has(entry.id)||!['runbook','sap'].includes(entry.kind)||
       !/^[a-zA-Z0-9_-]+\.md$/.test(entry.file)||!Array.isArray(entry.tags)||
       !entry.tags.length||entry.tags.some(t=>!rules.some(r=>r.id===t)))throw Error('Invalid document metadata');
    seen.add(entry.id);
    const text=await boundedFile(join(folder,entry.file),64000);
    if(!text.trim()||digest(text)!==entry.sha256)throw Error('Document changed');
    if(entry.kind==='sap'){
      const u=new URL(entry.source);
      if(u.protocol!=='https:'||!['help.sap.com','userapps.support.sap.com','community.sap.com'].includes(u.hostname)||
         u.username||u.password||u.search||u.hash||u.port)throw Error('Invalid SAP reference');
    }
    const chunks=text.trim().split(/\n\s*\n/).flatMap(x=>x.match(/[\s\S]{1,900}/g)||[]);
    if(chunks.length>150)throw Error('Too many passages');
    chunks.forEach((chunk,i)=>docs.push({id:'doc-'+entry.id+'-'+(i+1),title:entry.id,
      kind:entry.kind,source:entry.kind==='sap'?entry.source:entry.file,tags:[...new Set(entry.tags)],
      text:chunk,aiAllowed:entry.aiAllowed===true}));
  }
  return docs;
}
