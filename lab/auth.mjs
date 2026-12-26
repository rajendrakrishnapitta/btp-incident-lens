import {createHash,randomBytes} from 'node:crypto';

const random=()=>randomBytes(32).toString('base64url');
const issuer='http://localhost:8081/realms/lens', client='lens-lab';
const path='/protocol/openid-connect', redirect='http://localhost:8080/callback';
export async function login(container){
  const {createRemoteJWKSet,jwtVerify}=await import('jose');
  const internal=(container?'http://keycloak:8080/realms/lens':issuer)+path;
  const keys=createRemoteJWKSet(new URL(internal+'/certs'));
  const sessions=new Map();
  function cookie(res,data,seconds){
    const id=random();
    for(const [k,v] of sessions)if(Date.now()>=v.expires)sessions.delete(k);
    if(sessions.size>=128)sessions.delete(sessions.keys().next().value);
    sessions.set(id,{...data,expires:Date.now()+seconds*1000});
    res.setHeader('Set-Cookie','lens_lab='+id+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+seconds);
  }
  return async function authenticate(req,res,url){
    const id=/(?:^|; *)lens_lab=([\w-]+)/.exec(req.headers.cookie||'')?.[1];
    const s=sessions.get(id);
    if(url.pathname==='/callback'&&req.method==='GET'){
      sessions.delete(id);
      try{
        if(!s?.state||s.expires<=Date.now()||url.searchParams.get('state')!==s.state||!url.searchParams.get('code'))throw Error();
        const token=await fetch(internal+'/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
          body:new URLSearchParams({client_id:client,code:url.searchParams.get('code'),grant_type:'authorization_code',
            code_verifier:s.verifier,redirect_uri:redirect})});
        if(!token.ok)throw Error();
        const {payload}=await jwtVerify((await token.json()).id_token,keys,
          {issuer,audience:client,algorithms:['RS256'],requiredClaims:['exp','iat','sub','nonce']});
        if(payload.nonce!==s.nonce||payload.azp!==client)throw Error();
        cookie(res,{ok:true},Math.min(900,payload.exp-Math.floor(Date.now()/1000)));
        res.writeHead(303,{Location:'/'}).end();
      }catch{res.writeHead(401).end('Login failed. Return to the lab root to try again.')}
      return false;
    }
    if(s?.ok&&s.expires>Date.now())return true;
    if(url.pathname==='/'&&req.method==='GET'){
      const verifier=random(),state=random(),nonce=random();
      cookie(res,{state,nonce,verifier},180);
      const query=new URLSearchParams({client_id:client,scope:'openid',response_type:'code',state,nonce,
        redirect_uri:redirect,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')});
      res.writeHead(302,{Location:issuer+path+'/auth?'+query}).end();
    }else res.writeHead(401).end('Sign in');
    return false;
  };
}
