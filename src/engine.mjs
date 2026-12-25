// Same deterministic rules in the CLI and offline viewer. No input text is returned.
export const docs = {
  http:'https://community.sap.com/t5/technology-blog-posts-by-sap/troubleshooting-http-errors-in-sap-cloud-integration-inbound/ba-p/13556953',
  auth:'https://help.sap.com/docs/integration-suite/isuite-integrations-and-apis/setting-up-inbound-http-connections-for-api-clients',
  api:'https://help.sap.com/docs/integration-suite/isuite-integrations-and-apis/specifying-service-instance-and-service-key-parameters-in-json-format',
  messages:'https://help.sap.com/docs/cloud-integration/sap-cloud-integration/message-status',
  destination:'https://help.sap.com/docs/connectivity/sap-btp-connectivity-cf/check-availability-of-destination',
  cf:'https://v3-apidocs.cloudfoundry.org/version/3.195.0/#processes'
};
export const layers = {
  CC:['Connectivity','Cloud Connector administrator'],
  DS:['Destinations','BTP application team'],
  ID:['Identity','Identity and access team'],
  CI:['Integration Suite','Integration team'],
  CF:['Cloud Foundry','Cloud Foundry operator'],
  DB:['HANA Cloud','Database administrator'],
  TLS:['TLS','Certificate owner'],
  WEB:['HTTP','API owner']
};
function rule(id, title, pattern, example, why, next, verify, source, level='Investigate') {
  const [area,owner] = layers[id.split('-')[0]];
  const url = typeof source==='number' ? 'https://userapps.support.sap.com/sap/support/knowledge/en/'+source : docs[source];
  return {id,area,owner,title,pattern,example,why,next,verify,url,level};
}
export const rules = [
 rule('CC-01','No matching connector tunnel',/no (?:sap )?cloud connector.{0,170}(?:connected|matching|tunnel)|no matching (?:cloud connector|tunnel)|could not open tunnel/i,
 'There is no SAP Cloud Connector connected to your subaccount matching the requested tunnel.',
 'The connectivity service could not find a matching tunnel.',
 'Compare the subaccount ID, region and Location ID in the destination and active connector. Include a blank default ID in the comparison.',
 'Check tunnel status at the failure time and repeat a permitted read on the same destination.',2697040),
 rule('CC-02','Resource denied by Cloud Connector',/access denied to resource.{0,160}(?:on system|cloud connector)|expose the resource correctly in your cloud connector/i,
 'HTTP 403 Access denied to resource /sap/opu/odata on system ERP.',
 'The request reached a connector access rule. A successful connection check alone cannot validate this path.',
 'Compare the exact virtual host, port and failing URL path with Cloud To On-Premise mappings and the resource list. Check exact-path versus subtree scope.',
 'Confirm the intended read reaches the backend. Keep unrelated paths restricted.',2667924),
 rule('CC-03','Virtual system mapping rejected',/access denied to system on host|expose the system correctly in your cloud connector/i,
 'Access denied to system on host ERP.',
 'The virtual system may differ from the one the connector exposes.',
 'Compare the destination host, port and location with the virtual end of the mapping. Check the active connector for that subaccount.',
 'Confirm that the correct system appears in the connector request trace.',3783440),
 rule('CC-04','Connection to the backend timed out',/SocketTimeoutException:\s*connect timed out|connect ETIMEDOUT|connection timed out during connect/i,
 'java.net.SocketTimeoutException: connect timed out',
 'The connection was not established in time. The failing network hop is still unknown.',
 'Identify the component reporting the timeout. For on-premise traffic, check connector reachability to the mapped internal host and port.',
 'Review the connection time for a new authorized request from the same network path.',3722253),
 rule('DS-01','Destination lookup or binding failed',/failed to load destination|no binding to (?:a |the )?connectivity service|destination .{1,80}(?:not found|does not exist)/i,
 'CAP failed to load destination ERP_QA.',
 'The application could not resolve or use the selected destination.',
 'Check the destination name, tenant context and service binding. On-premise calls also need connectivity access.',
 'Check lookup from the same application and tenant before testing the backend.',3467945),
 rule('ID-01','Token audience mismatch',/not in the token audience|invalid (?:token )?audience|audience (?:validation failed|mismatch)/i,
 'HTTP 401 Some parties were not in the token audience.',
 'The resource server may be rejecting a token issued for a different application.',
 'Compare the intended resource, client binding, issuer and tenant locally. Keep raw tokens out of tickets and public decoders.',
 'Retry the same read with a freshly issued token for the intended service.',3539401),
 rule('ID-02','OAuth client rejected',/\binvalid_client\b|client authentication failed/i,
 'Token endpoint returned invalid_client.',
 'Authentication failed at the client step. A role change might not address it.',
 'Compare the token endpoint, client ID, grant and active credential version against the same service binding. Never paste the secret.',
 'Confirm token acquisition succeeds before checking the resource call.',3447982),
 rule('ID-03','Expired access token',/\b(?:jwt|access token|bearer token|token) (?:has |is )?expired\b|JwtExpiredException/i,
 'HTTP 401 JWT expired.',
 'The token may be outside its validity period.',
 'Check UTC time on both sides, the token cache lifetime and refresh behavior.',
 'Verify the next refresh succeeds and later requests use the refreshed token.',3732506),
 rule('ID-04','CSRF validation failed',/csrf[ _-]token (?:validation failed|mismatch|is invalid|required)|invalid csrf token/i,
 'HTTP 403 CSRF token validation failed.',
 'The write may be missing the token or session associated with the service.',
 'Check the token fetch, service root and session cookie continuity. Keep CSRF protection enabled.',
 'Verify a controlled test change in a sandbox. Check for prior business effects before any replay.',3048103),
 rule('TLS-01','Certificate validity error',/CertificateExpiredException|certificate has expired|CERT_HAS_EXPIRED/i,
 'javax.net.ssl.SSLHandshakeException: CertificateExpiredException',
 'The handshake reports an expired certificate somewhere in the path.',
 'Check UTC time, the presented chain, the selected client alias and certificate validity dates on the failing hop.',
 'After approved renewal, verify the served chain from the affected runtime.',3312400),
 rule('TLS-02','Certificate path could not be verified',/PKIX path building failed|unable to find valid certification path|unable to verify the first certificate|UNABLE_TO_VERIFY_LEAF_SIGNATURE/i,
 'PKIX path building failed during outbound TLS.',
 'The client could not build a trusted certificate path.',
 'Review the intermediates sent by the server and the trust store used by the calling runtime. Keep TLS verification enabled.',
 'Confirm a validated connection from the same runtime and endpoint.',2593048),
 rule('CI-01','Required mapping element missing',/CANNOT_PRODUCE_ELEMENT|cannot produce target element|queue has not enough values/i,
 'Mapping failed with CANNOT_PRODUCE_ELEMENT.',
 'A mandatory target element may not have a value in this input context.',
 'Compare the source cardinality, namespace and mapping queue with the required target structure.',
 'Run the mapping test with anonymized failing and passing samples.',2647102),
 rule('CI-02','Request throttled',/\b429\b.{0,35}too many requests|(?:HTTP(?:\/\d\.\d)?|status(?: code)?)\s*[:=]?\s*429\b|too many requests are running in parallel/i,
 'HTTP 429 Too Many Requests',
 'The receiver or API gateway may be limiting throughput or concurrency.',
 'Identify the component returning 429. Review burst size, concurrency and Retry-After. Check idempotency before retrying.',
 'Observe accepted requests and backlog over the next rate window.',3653675,'Review'),
 rule('DB-01','HANA SQL privilege denial',/\b(?:sql|sap dbtech jdbc)[:(\[\s]*258\b|insufficient privilege.{0,80}guid/i,
 'SAP DBTech JDBC: [258] insufficient privilege',
 'The effective database principal may lack an object privilege.',
 'Use the error GUID with the authorized DBA. Check the application runtime identity and HDI grants for the specific object.',
 'Validate the intended operation under the runtime identity without adding broad privileges.',3301565),
 rule('CF-01','Memory exhaustion reported',/out of memory|heap limit.{0,60}allocation failed|\bOOMKilled\b/i,
 'Exited with status 137 (out of memory)',
 'The log explicitly reports memory pressure. Exit 137 alone is inconclusive.',
 'Compare peak memory and container quota with the crash timestamp. Check concurrency and runtime heap settings.',
 'Observe memory headroom and instance stability through equivalent load.',3228064),
 rule('CF-02','Space instance memory limit',/space_instance_memory_limit_exceeded|instance memory limit exceeded/i,
 'Deployment failed: space_instance_memory_limit_exceeded.',
 'An instance allocation exceeds a configured limit.',
 'Compare the per-instance manifest memory with the space and organization limits.',
 'Confirm the approved size fits the per-instance limit and total allocation.',3207717),
 rule('CF-03','Organization or space quota pressure',/memory limit exceeded.{0,50}staging|(?:organi[sz]ation|space).{0,50}memory limit exceeded|has no sufficient quota|memory_quota_exceeded/i,
 "Organization's memory limit exceeded: staging requires 512M.",
 'The requested allocation may exceed the remaining entitlement or quota.',
 'Separate service-plan quota from application memory. Account for staging and overlapping versions in the targeted org and space.',
 'Review remaining quota at deployment time and confirm staging finishes.',2659925),
 rule('CF-04','Application health check failed',/liveness check unsuccessful|failed (?:the )?(?:http |tcp )?health check|instance became unhealthy/i,
 'Instance became unhealthy: Liveness check unsuccessful.',
 'Cloud Foundry did not observe a healthy instance.',
 'Check the assigned PORT, bind address, health endpoint and startup logs. Compare startup time with the configured timeout.',
 'Check the expected instances stay running and the intended route serves an approved read.',3420110),
 rule('CF-05','Paid service plan restricted',/paid service plans are not allowed/i,
 'Paid service plans are not allowed for your space.',
 'The target space policy is restricting this service plan.',
 'Confirm the target org and space, plan type and approved entitlement with the platform owner.',
 'Check availability of the approved service plan in that space.',3514607),
 rule('WEB-01','Authentication challenge',/\b401\s+unauthorized\b|\b(?:http(?:\/\d\.\d)?|status(?: code)?)\s*[:=]?\s*401\b/i,
 'HTTP 401 Unauthorized',
 'The status alone does not identify which endpoint challenged the request.',
 'Locate the first 401 across token service, application router and backend. Compare the authentication method on that hop.',
 'Confirm authentication at that hop before investigating permissions.', 'http','Review'),
 rule('WEB-02','Forbidden request',/\b403\s+forbidden\b|\b(?:http(?:\/\d\.\d)?|status(?: code)?)\s*[:=]?\s*403\b/i,
 'HTTP 403 Forbidden',
 'A 403 alone cannot distinguish connector restrictions, application permissions and CSRF.',
 'Locate the responder. Compare method, path, user context and adjacent connector or backend messages.',
 'Perform a permitted read in the same user context and review the responder log.', 'http','Review'),
 rule('WEB-03','Service unavailable',/\b503\s+service unavailable\b|\b(?:http(?:\/\d\.\d)?|status(?: code)?)\s*[:=]?\s*503\b/i,
 'HTTP 503 Service Unavailable',
 'A gateway, connector or backend may have returned this response.',
 'Compare route readiness, tunnel status and backend availability at the same UTC time.',
 'Confirm which hop recovered before resuming normal traffic.', 'http','Review')
];

export function analyze(text) {
  if (typeof text!=='string' || text.length>500000) throw Error('Use up to 500,000 characters.');
  const hits=new Map();
  const lines=text.split(/\r?\n/);
  for (let i=0;i<lines.length;i++) {
    const line=lines[i];
    if (!line.trim()) continue;
    const matched=rules.filter(r=>r.pattern.test(line));
    for (const r of matched) {
      // A specific signature supersedes a generic status only on that same line.
      if (r.area==='HTTP' && matched.some(m=>m.area!=='HTTP')) continue;
      if (!hits.has(r.id)) {
        const {pattern,example,...safe}=r;
        hits.set(r.id,{...safe,count:0,lines:[]});
      }
      const hit=hits.get(r.id);
      hit.count++;
      if(hit.lines.length<6) hit.lines.push(i+1);
    }
  }
  const findings=[...hits.values()].sort((a,b)=>a.level.localeCompare(b.level)||b.count-a.count||a.id.localeCompare(b.id));
  return {status:findings.length?'SIGNALS':'UNKNOWN',findings};
}

export const samples=[
 ['S/4HANA access','Destination check successful\nHTTP 403 Access denied to resource /sap/opu/odata on system ERP.\nHTTP 403 Access denied to resource /sap/opu/odata on system ERP.\nHTTP 403 CSRF token validation failed.'],
 ['App crash','Instance became unhealthy: Liveness check unsuccessful.\nExited with status 137 (out of memory)\nExited with status 137 (out of memory)'],
 ['iFlow failure','PKIX path building failed\nHTTP 429 Too Many Requests\nCANNOT_PRODUCE_ELEMENT'],
 ['Token rejected','HTTP 401 Some parties were not in the token audience.\nToken service returned invalid_client'],
 ['Deployment','space_instance_memory_limit_exceeded\nPaid service plans are not allowed for your space.\nSAP DBTech JDBC: [258] insufficient privilege']
];
