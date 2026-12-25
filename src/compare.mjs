// Compare a deliberately narrow set of non-secret fields. Never request a destination.
const ref='https://help.sap.com/docs/connectivity/sap-btp-connectivity-cf/http-destinations';
function snapshot(raw){
  const d=raw?.destinationConfiguration??raw;
  if(d?.Type!=='HTTP' || !['Internet','OnPremise'].includes(d.ProxyType) ||
    typeof d.Authentication!=='string'||!d.Authentication.trim()||typeof d.URL!=='string') throw Error();
  const u=new URL(d.URL);
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.search||u.hash) throw Error();
  const location=d.CloudConnectorLocationId??'';
  if(typeof location!=='string') throw Error();
  return {
    ProxyType:d.ProxyType, Authentication:d.Authentication, CloudConnectorLocationId:location,
    Scheme:u.protocol, Host:u.hostname, Port:u.port||(u.protocol==='https:'?'443':'80'), Path:u.pathname
  };
}
export function compare(a,b){
  try {
    const baseline=snapshot(a),candidate=snapshot(b);
    const changed=Object.keys(baseline).filter(k=>baseline[k]!==candidate[k]);
    return {status:changed.length?'REVIEW':'OK',changed,compared:Object.keys(baseline),reference:ref,
      note:'Compare differences to the approved environment design. Host or location changes can be intentional. No connection was attempted.'};
  }catch{
    return {status:'UNKNOWN',reference:ref,note:'Provide two redacted HTTP destination objects. Use a plain URL without credentials, query or fragment.'};
  }
}
