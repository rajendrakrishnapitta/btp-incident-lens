# From field reports to checks

The scope comes from public SAP Help material, SAP Community discussions, public previews of SAP Knowledge Base Articles and the Cloud Foundry API reference. These examples establish that the symptoms occur. They do not establish frequency or show that one underlying cause explains every occurrence. The implementation uses local, hand-written rules. It does not scrape support content, bypass sign-in or perform live web searches.

## Why this project

A user reports that a destination is green but an order cannot be posted. A generic dashboard may show reachability while a business operation depends on a different path, request method or identity. Start with the exact failure, identify the component producing it, and request only the next piece of evidence. This complements existing tenant monitoring.

| Scenario | Diagnostic question | Evidence |
|---|---|---|
| Destination works but a request fails | Did the exact path and method reach the correct backend? | [SAP connection test](https://help.sap.com/docs/CP_CONNECTIVITY/b865ed651e414196b39f8922db2122c7/check-availability-of-destination-cockpit), [Community S/4HANA 403 case](https://community.sap.com/t5/technology-q-a/403-error-when-calling-an-on-premise-s-4-api-from-sap-build-process/qaq-p/14348520) |
| Connector tunnel or resource | Was there a matching tunnel, a rejected mapping or an internal timeout? | [2697040](https://userapps.support.sap.com/sap/support/knowledge/en/2697040), [2667924](https://userapps.support.sap.com/sap/support/knowledge/en/2667924), [3722253](https://userapps.support.sap.com/sap/support/knowledge/en/3722253) |
| Token or session | Was the token intended for this service? Was CSRF validated in the same session? | [3539401](https://userapps.support.sap.com/sap/support/knowledge/en/3539401), [3048103](https://userapps.support.sap.com/sap/support/knowledge/en/3048103) |
| Cloud Foundry deployment | Did staging exceed quota, or did a running process exhaust memory? | [2659925](https://userapps.support.sap.com/sap/support/knowledge/en/2659925), [3228064](https://userapps.support.sap.com/sap/support/knowledge/en/3228064), [3420110](https://userapps.support.sap.com/sap/support/knowledge/en/3420110) |
| Integration flow | Was a required mapping value missing? Did a receiver throttle the request? | [2647102](https://userapps.support.sap.com/sap/support/knowledge/en/2647102), [3653675](https://userapps.support.sap.com/sap/support/knowledge/en/3653675) |
| TLS and database access | Is the certificate expired or untrusted? Which HANA principal needs a privilege review? | [3312400](https://userapps.support.sap.com/sap/support/knowledge/en/3312400), [2593048](https://userapps.support.sap.com/sap/support/knowledge/en/2593048), [3301565](https://userapps.support.sap.com/sap/support/knowledge/en/3301565) |

### Implementation references

- [Cloud Controller V3 API](https://v3-apidocs.cloudfoundry.org/version/3.195.0/) and [Cloud Foundry app CLI](https://cli.cloudfoundry.org/en-US/v8/app.html)
- [SAP BTP Node.js deployment](https://help.sap.com/docs/btp/sap-business-technology-platform/developing-node-js-in-cloud-foundry-environment)
- [SAP API role and grant](https://help.sap.com/docs/integration-suite/isuite-integrations-and-apis/specifying-service-instance-and-service-key-parameters-in-json-format)
- [Monitoring data](https://help.sap.com/docs/cloud-integration/sap-cloud-integration/message-processing-logs), [time filters](https://help.sap.com/docs/integration-suite/isuite-integrations-and-apis/get-message-processing-logs-for-dedicated-time-period), [message states](https://help.sap.com/docs/cloud-integration/sap-cloud-integration/message-status)
- [End-to-end integration monitoring](https://help.sap.com/docs/sap-btp-guidance-framework/integration-architecture-guide/end-to-end-integration-monitoring)

## Suggested next projects

1. **Transport readiness checks.** Extend the two-file comparison into a release gate with an approved QA-to-production mapping for each destination. Pass when known environment changes are recorded and flag only unexplained identity, path and routing differences. Start with one integration and have a Basis engineer review the differences.
2. **Certificate renewal planner.** Import authorized certificate metadata from approved inventories. Track expiry, alias, integration dependency and owner. Rehearse rotation in QA. Exclude private keys and customer payloads. Verify the renewed chain on the intended connection.
3. **Integration outage impact report.** Add approved flow-to-business-process mappings and stable time buckets. Distinguish initial failures, retries and final outcomes before generating an incident brief. Compare the result with Cloud ALM and existing incident handling before enabling notifications.

For a first pilot, measure time to identify the responsible layer and count incorrect suggestions across a small set of reviewed, redacted incidents. Hold out a second group of incidents for validation. Do not advertise a detection rate until measured.
