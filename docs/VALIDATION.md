# Sandbox acceptance checklist

This is a review build. A passing local test is not evidence of tenant permissions, model availability or business recovery. Use the checklist below to record validation against your own nonproduction systems.

## Local verification

Run from a fresh checkout with Node.js 22 or 24.

```sh
node src/build.mjs
node --test
node src/ops.mjs demo
```

The tests cover 22 signatures, destination normalization, mocked Cloud Foundry and Integration Suite calls, certificate parsing, quota boundaries, an actual loopback HTTP receiver, event lifecycle handling, local content approval and digest checks, mocked AI requests and citations, a staged-task adapter and two-key approvals. Walkthrough logic runs in a DOM stub. Check layout and file download behavior in the browsers used by your operators.

| Test | Expected result |
|---|---|
| Demo default | Two log signals, three inventory items to review and one matching Cloud ALM event |
| Resolve connector event | Zero matching open events |
| Correct inventory | Zero inventory findings requiring review. The original log evidence remains |
| Unknown message | No match. No assertion of system health |
| Change a reviewed document without updating the digest | Brief generation is blocked |
| Reuse a signed start | A second submission cannot acquire the same reservation |

## Tenant checks to complete

- [ ] Confirm the correct CF tenant, region, organization and sandbox space. Check Node.js buildpack support and review the 14-file staged allowlist.
- [ ] Compare the CF snapshot to an app with known healthy instances and one intentionally stopped lab application.
- [ ] Verify each monitored Integration Suite state and the UTC window against the tenant monitor. Review collection failure behavior using a restricted test role.
- [ ] Compare normalized plan assignments, amounts and usage with the subaccount. Review planned destination differences and public certificate validity dates with the owner.
- [ ] Deliver a test Cloud ALM notification and closure through the gateway. Test invalid credentials, an exact retry and mismatched service aliases. Check time synchronization and retention.
- [ ] Inspect the AI content-sharing policy. Test the intended service binding, resource group, orchestration endpoint and model. Ask a human to check the cited sources and identify unsupported statements.
- [ ] Verify independent custody of signing keys, policy ownership, unique persistent ledger location and separation of CF privileges. Exercise refusal, expiration and dry run first.
- [ ] Only with explicit lab change authorization, use a disposable stopped application to test a start. Confirm desired state, instance health, application behavior and the audit record. Restore the sandbox through its approved process.
- [ ] Record the date, system owner, branch commit and results in your internal change record. Never upload sensitive evidence to this public repository.
