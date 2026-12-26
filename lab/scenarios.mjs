import base from '../examples/incident.json' with {type:'json'};
import inventory from '../examples/inventory.json' with {type:'json'};
import {rules} from '../src/engine.mjs';

export const scenarios = [
  ['orders','Sales order denied','OData',403,['CC-02','ID-04']],
  ['tunnel','Connector offline','Connectivity',503,['CC-01']],
  ['tls','Expired certificate','TLS',502,['TLS-01']],
  ['token','Expired access token','Identity',401,['ID-03']],
  ['mapping','Missing target field','Integration Suite',500,['CI-01']],
  ['destination','Missing destination','Destinations',502,['DS-01']],
  ['crash','Orders app stopped','Cloud Foundry',503,['CF-04','CF-01']],
  ['unavailable','Service unavailable','HTTP',503,['WEB-03']],
  ['unknown','Unclassified response','OData',500,[]]
].map(([id,name,area,status,signals])=>({id,name,area,status,signals,
  path:(id==='mapping'?'/api/v1/MessageProcessingLogs/':'/odata/v4/Orders/')+id}));

export function fixture(s){
  const incident=structuredClone(base), data=structuredClone(inventory);
  if(s.id!=='orders'){
    incident.excerpt=s.signals.map(id=>rules.find(r=>r.id===id).example).join('\n') || 'Unexpected business response';
    incident.events=s.signals.length?[{...base.events[0],eventId:'LAB-'+s.id,area:s.signals[0].split('-')[0]}]:[];
    data.certificates[0].expiresAt=s.id==='tls'?'2026-12-20T00:00:00Z':'2027-05-01T00:00:00Z';
    data.entitlements.assigned[0].limit=8;
    if(!['tunnel','destination'].includes(s.id))data.destinations[0].candidate=data.destinations[0].baseline;
    if(s.id==='destination')data.destinations[0].candidate=null;
  }
  return {incident,inventory:data};
}
