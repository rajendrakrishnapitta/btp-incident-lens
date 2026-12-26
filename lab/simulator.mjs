import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {scenarios,fixture} from './scenarios.mjs';

// Private mock service. Each injected outage has its own isolated app instance.
export function simulator(){
  const apps=new Map();
  return createServer((req,res)=>{
    function send(status,obj){
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(obj));
    }
    if(req.method==='GET'&&req.url==='/health')return send(200,{ok:true});
    const s=scenarios.find(x=>x.path===req.url||'/events/'+x.id===req.url);
    if(s&&req.method==='GET'){
      const {incident}=fixture(s);
      if(req.url.startsWith('/events/'))return send(200,incident.events);
      return send(s.status,s.id==='mapping'?{d:{results:[{Status:'FAILED',Error:incident.excerpt}]}}:
        {error:{code:String(s.status),message:incident.excerpt}});
    }
    if(req.method==='POST'&&req.url==='/apps'){
      const id=randomUUID();
      if(apps.size>=200)apps.delete(apps.keys().next().value);
      apps.set(id,'STOPPED');
      return send(201,{id,state:'STOPPED'});
    }
    const match=/^\/apps\/([a-f0-9-]{36})(\/start)?$/.exec(req.url);
    if(match&&apps.has(match[1])){
      const id=match[1];
      if(req.method==='GET'&&!match[2])return send(200,{state:apps.get(id)});
      if(req.method==='POST'&&match[2]){
        if(apps.get(id)!=='STOPPED')return send(409,{error:'Already running'});
        apps.set(id,'RUNNING');
        return send(200,{state:'RUNNING'});
      }
    }
    send(404,{error:'No such simulation'});
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  simulator().listen(9090,process.env.LAB_CONTAINER==='1'?'0.0.0.0':'127.0.0.1');
