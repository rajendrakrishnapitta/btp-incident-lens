import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {scenarios} from './scenarios.mjs';
import {inference,model} from './ai.mjs';
import {diagnose,transport} from './diagnose.mjs';
import {store} from './store.mjs';
import {login} from './auth.mjs';

const files=new Map([['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/style.css',['style.css','text/css']]]);
const steps={request:['stopped','pending'],reject:['pending','rejected'],approve:['pending','approved'],apply:['approved','starting']};
export function server({db,sim,ai,authenticate,port=8080}){
  const http=createServer({requestTimeout:10000,headersTimeout:10000},async(req,res)=>{
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    const send=(status,obj)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(obj));
    const error=(code,text)=>send(code,{error:text});
    const render=({id,data,stage,created})=>send(200,{id,...data,stage,created});
    try{
      if(req.url==='/health'&&req.method==='GET')return send(200,{ok:true});
      const host=req.headers.host, origin='http://'+host;
      const listenPort=port||http.address().port;
      const allowed=new Set(['localhost:'+listenPort,...(authenticate?[]:['127.0.0.1:'+listenPort])]);
      if(!allowed.has(host)||!req.url.startsWith('/')||req.url.startsWith('//'))return error(403,'Open the local lab URL.');
      const url=new URL(req.url,origin);
      if(url.origin!==origin)return error(403,'Invalid origin.');
      if(authenticate&&!await authenticate(req,res,url))return;
      const path=url.pathname;
      if(req.method==='GET'){
        if(files.has(path)){
          const [name,mime]=files.get(path);
          const file=await readFile(new URL('./public/'+name,import.meta.url));
          return res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'}).end(file);
        }
        if(path==='/api/status')return send(200,{model,ready:await ai.ready(),sso:!!authenticate});
        if(path==='/api/history')return send(200,await db.list());
        if(path==='/api/scenarios')return send(200,scenarios.map(({id,name,area,status})=>({id,name,area,status})));
      }else if(req.method==='POST'){
        if(req.headers.origin!==origin||req.headers['x-lens']!=='lab'||req.headers['transfer-encoding']||
          Number(req.headers['content-length']||0)!==0)return error(403,'Local buttons only.');
        const scenario=scenarios.find(s=>path==='/api/run/'+s.id);
        if(scenario){
          const data=await diagnose(scenario,sim);
          const app=scenario.id==='crash'?(await sim('/apps',201,'POST')).id:null;
          const row={id:randomUUID(),scenario:scenario.id,data,app,stage:app?'stopped':'read-only'};
          await db.add(row);
          return render(await db.get(row.id));
        }
      }else return error(405,'Unsupported method.');
      const m=/^\/api\/cases\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:\/(ai|request|approve|reject|apply))?$/.exec(path);
      if(!m||Boolean(m[2])!==(req.method==='POST'))return error(404,'Unknown action.');
      const [,id,action]=m, row=await db.get(id);
      if(!row)return error(404,'Run a new simulation.');
      if(!action)return render(row);
      if(action==='ai'){
        if(row.data.brief.mode==='Ollama')return render(row);
        const {findings,documents,brief}=row.data;
        const answer=await ai.explain(findings,documents,brief);
        if(answer.mode==='Ollama')await db.brief(id,answer);
        const current=await db.get(id);
        if(current.data.brief.mode!=='Ollama')current.data.brief=answer;
        return render(current);
      }
      const [from,to]=steps[action];
      if(row.scenario!=='crash'||!row.app||!await db.transition(id,from,to))return error(409,'Step unavailable. Reopen the case in History.');
      if(action==='apply'){
        let outcome='unverified';
        try{
          const app='/apps/'+row.app;
          if((await sim(app)).state==='STOPPED'){
            await sim(app+'/start',200,'POST');
            if((await sim(app)).state==='RUNNING')outcome='running';
          }
        }catch{/* A restart may invalidate the mock instance. Never retry a write automatically. */}
        await db.transition(id,'starting',outcome);
      }
      return render(await db.get(id));
    }catch{if(!res.headersSent)error(503,'Service unavailable. Check the simulator and history database.')}
  });
  return http;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const container=process.env.LAB_CONTAINER==='1';
  const db=await store(container);
  const sim=transport(container?'http://simulator:9090':'http://127.0.0.1:9090');
  const ai=inference(container?'http://ollama:11434':'http://127.0.0.1:11434');
  const authenticate=process.env.LAB_SSO==='1'?await login(container):null;
  const http=server({db,sim,ai,authenticate});
  http.listen(8080,container?'0.0.0.0':'127.0.0.1',()=>console.log('Local lab: http://localhost:8080'));
  process.on('SIGTERM',()=>http.close(()=>db.close()));
}
