import {X509Certificate} from 'node:crypto';
import {preflight} from './assess.mjs';
export function publicCertificates(text) {
  if(typeof text!=='string'||text.includes('PRIVATE KEY'))throw Error('Expected public certificates');
  const blocks=text.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);
  if(!blocks||blocks.join('').replace(/\s/g,'')!==text.replace(/\s/g,''))throw Error('Malformed PEM bundle');
  return blocks.map((pem,i)=>{
    const cert=new X509Certificate(pem);
    return {alias:'cert-'+(i+1),expiresAt:new Date(cert.validTo).toISOString(),validFrom:new Date(cert.validFrom).toISOString()};
  });
}
export function inspectInventory(inv,now=Date.now(),pem){
  if(!Number.isFinite(now))throw Error();
  if(pem!==undefined)inv={...inv,certificates:[...(inv.certificates||[]),...publicCertificates(pem)]};
  return preflight(inv,now);
}
