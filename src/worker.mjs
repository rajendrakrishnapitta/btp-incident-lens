// No inbound route. Only status counts and fixed messages enter the application log.
import {binding,integration} from './live.mjs';
async function sample(){
  let credentials;
  try { credentials=binding(); } catch { credentials=null; }
  console.log(JSON.stringify(await integration(credentials)));
  setTimeout(sample, 300000);
}
await sample();
