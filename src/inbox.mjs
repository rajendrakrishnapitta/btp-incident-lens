// Local adapter for SAP Cloud ALM External API Management. Terminate TLS at the operator gateway.
import {createServer} from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';
import {mkdir,readFile,readdir,open} from 'node:fs/promises';
import {join} from 'node:path';
import {eventRecord,alias} from './assess.mjs';
const hash=x=>createHash('sha256').update(x).digest();
export async function readInbox(dir){
  const names=(await readdir(dir)).filter(n=>/^[a-f0-9]{64}\.json$/.test(n));
  if(names.length>10000)throw Error('Archive older events');
  const events=[];
  for(const n of names)events.push(eventRecord(JSON.parse(await readFile(join(dir,n),'utf8'))));
  return events;
}
export async function receiver(dir,token,service) {
  if(typeof token!=='string'||!/^[A-Za-z0-9_.-]{32,256}$/.test(token)||!alias(service))throw Error('Invalid receiver configuration');
  await mkdir(dir,{recursive:true,mode:0o700});
  const expected=hash('Bearer '+token);
  return createServer({requestTimeout:12000,headersTimeout:10000},async(req,res)=>{
    const done=(code,data={})=>{
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'});
      res.end(JSON.stringify(data));
    };
    if(req.method!=='POST'||req.url!=='/v1/alm/events')return done(404);
    if(!timingSafeEqual(hash(req.headers.authorization||''),expected))return done(401);
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return done(415);
    let e;
    try {
      let size=0;
      const chunks=[];
      for await (const chunk of req){
        if((size+=chunk.length)>8192)return done(413);
        chunks.push(chunk);
      }
      e=eventRecord(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if(e.service!==service)return done(403);
    } catch {return done(400);}
    const key=hash(JSON.stringify([e.service,e.eventId,Date.parse(e.at)])).toString('hex');
    const path=join(dir,key+'.json'),body=JSON.stringify(e);
    try {
      const f=await open(path,'wx',0o600);
      try {await f.writeFile(body);await f.sync();}finally{await f.close();}
      return done(201,{id:key});
    } catch (err){
      if(err.code==='EEXIST'){
        try {return done((await readFile(path,'utf8'))===body?200:409,{id:key});} catch {}
      }
      return done(503);
    }
  });
}
