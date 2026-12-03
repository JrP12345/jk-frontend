# Ekavyu workflow maturity audit

3 December 2026. The [feature inventory](feature-inventory.json) and [role coverage register](workflow-coverage.md) index frontend pages, backend routes, models, workers and role gates. Use the evidence levels below when interpreting that inventory.

## Initial ranked findings

- High. The lab-to-visit result projection matches by display name even when two results have different order IDs. A repeated test can overwrite a separate result in the visit.
- High. Result entry and release share one terminal state. Specimen rejection, recollection, verifier authorization, report correction and delivery acknowledgement need separate workflow design and clinical acceptance.
- High. Whitespace-only input passes the result-entry controllers and fails in the service, causing an HTTP 500 instead of a correctable validation error.
- Medium. Consultation start can involve two sequential status writes. The original screen retained the scheduled state after a failure between writes.
- Low. Optional provider integrations and cosmetic refinements follow core workflow acceptance.

## Role-wise workflow maturity

**Mapped** means the entry points and major server handoffs were identified. **Partial** also has scoped automated evidence for one or more handoffs. Operational acceptance requires staff to complete the journey against a connected environment and reconcile the resulting records. No row has operational acceptance.

| Role | Daily work and boundaries | Assessment |
| --- | --- | --- |
| Patient, family, guardian | Public discovery and authenticated booking, tracker capability, portal, bills and follow-up. Access depends on ownership or current proxy relationship. | Mapped. Booking recovery after a lost response and delivery after proxy revocation need connected evidence. |
| Receptionist | Identify or register patient, book/walk in, check in, assign token, manage delays and hand off to clinician. | Mapped. Duplicate identity, simultaneous calls, cancellation and no-show recovery remain open. |
| Doctor and nurse | Queue, vitals, encounter, note, orders, prescription, invoice handoff and recall. | Partial. Outpatient handoff has fixtures. Concurrent staff edits, resuming after interruption and actual clinician use remain open. |
| Lab technician, verifier and ordering clinician | Worklist, sample, processing, result, appointment projection, clinical notification and CRM follow-through. | Partial. A result can be published without distinct verification. No specimen rejection, amendment or retraction lifecycle established by the traced API. |
| Radiology | Study order, report attachment and configured DICOM access. | Mapped. PACS connectivity and corrected report delivery need acceptance. |
| Buyer, pharmacist and stock operator | Catalogue mapping, receive, batch inventory, dispense, charge, return, reconcile and recover designated offline checkout. | Partial. Receipt-to-dispense-to-return on real equipment and offline reconciliation across operators remain open. |
| Cashier and billing supervisor | Invoice, collect, pending settlement, refund, credit and till close. | Partial. Fixture settlement and reconciliation provide evidence for specific transitions. Provider callbacks and money movement need configured sandbox checks. |
| Clinic and hospital location managers | Configure branches, assignments and workflows. Supervise queue, clinical handoffs and reports. | Mapped for outpatient work. Inpatient bed, admission, transfer and discharge operations remain outside verified coverage. |
| Organization admin and CRM operator | Invite, assign duties and branch grants, publish shifts, hand over tasks, withdraw access and review reports. | Partial. Custom-role invite-to-revocation and cross-branch reporting need connected acceptance. |
| Platform root and operator | Provision tenants, manage modules/subscriptions, audit, monitor queues and replay or restore. | Mapped. Verify worker backlog, provider outage and restore on isolated infrastructure. |

## End-to-end verification map

| Journey | Cross-layer trace | What still needs evidence |
| --- | --- | --- |
| Registration → follow-up | Patient identity and relationship → appointment and queue → encounter → prescription → invoice and collection → follow-up task. Appointment state and encounter artifacts have separate writes. | Full browser run from registration through recall. Verify check-in commit with lost response, duplicate identity, two desks servicing the same queue, cancellation while payment is pending, and revoked proxy. |
| Diagnostics → delivery | Laboratory and encounter routes share LabOrder, operational record checks and order-service transitions. Visit projection, CRM task and realtime messages provide follow-through. | Specimen rejection/recollection, authorized verifier, durable critical-value acknowledgement and corrected delivery to the intended recipient. Use [WHO laboratory quality guidance](https://www.who.int/publications/m/item/laboratory-quality-manual) and [HL7 report status guidance](https://hl7.org/fhir/diagnosticreport.html) as workflow references. |
| Procurement → reconciliation | Purchase/receipt and batch stock movements → dispense and sale → payment/receipt → return and till/stock reconciliation. Offline authority and imports have a separate device enrollment and reconciliation boundary. | Concurrent receipts and dispense against the final unit, partial supplier return, customer return and stock disposition, plus replay after a source device loses connectivity. |
| Staff onboarding → reporting | Invitation and membership → role and branch scope → shift roster and handover → cashier close and operational reporting. Workforce shifts and cashier shifts are distinct. | Live change to role/location during an active session, restricted staff handover, cash mismatch approval and location-vs-organization report reconciliation. |

## Implementation and remaining priorities

- Repeated investigations now append pending entries instead of replacing the visit's earlier results. Result submission updates only the matching order ID. Database regression covers repeated same-test ordering and retention of both values.
- Both result-entry routes return a validation error for blank or whitespace-only results before modifying the order. Existing record access checks still apply. The structured route also rejects non-string input before using it.
- High, open. The queue's free-text path can create catalogue entries with default pricing, specimen type and reference range. Validate business ownership of those values and what staff should do when a requested test is absent before changing the ordering contract. The result path can also populate collection/processing timestamps from result-entry time. Validate how imported or outside-lab results should represent unknown timestamps.
- High, open. Separate entry/release, correction/retraction and durable critical-result acknowledgement. Existing realtime alerts establish a notification attempt. Clinical acceptance requires evidence of receipt and an escalation path.
- High, open. The visit panic heuristic parses the start of a free-text result and compares it against fixed thresholds selected by test-name substrings. It does not validate units or assay identity. A numeric result expressed in an alternate unit can trigger the wrong alert. Treat threshold interpretation as a clinical acceptance blocker. Validate configured assay, unit and critical range with a lab lead, including deliberate unit mismatches and explicitly flagged critical results.
- Report-review resume now claims the standby visit before shifting any positions. On the replica set, the claim, queue shift and audit entry commit together. A duplicate request for a patient already waiting for report review returns the current visit without repeating the shift or recall.
- The consultation screen now reads the server's visit status after an interrupted start. It returns a checked-in patient to the Waiting list or opens an already-started consultation. The frontend regression verifies both outcomes and checks that no status write is repeated automatically.
- An explicitly critical structured laboratory result now flags the linked visit even when the heuristic does not classify the value as critical. Assay-specific automatic thresholds and durable acknowledgement remain open.
- High, open acceptance. Run configured payment/refund, consent revocation and wrong-branch checks alongside duplicate stock and cash scenarios. A reproduced disclosure, duplicate charge or unsafe release warrants critical escalation. No critical issue designation is based solely on absence of a passing test.
- Medium, open. Capture request counts, p95 time to actionable content, recovery messages and focus order before prioritizing individual usability or performance findings. Test bad connectivity with two users and capture ledger or chart evidence as well as UI screenshots.

## Real-world acceptance checklist

- [ ] Reception and an actual proxy book a synthetic patient, interrupt the response after commit, and verify one appointment and one token. Reschedule or cancel, revoke the proxy, and verify inaccessible records and payment links where authorization has changed.
- [ ] Nurse and doctor use two sessions. Save vitals, interrupt visit opening, resume, sign the prescription, reconcile the invoice and complete follow-up. Verify the correct visit and no second charge.
- [ ] Lab technician and verifier run the same test twice, reject and recollect a specimen, report a critical value and correct a released report. Confirm the ordering clinician sees both observations and receives an actionable correction. Check wrong-role, wrong-branch and wrong-patient access.
- [ ] Buyer and pharmacist receive a partial shipment, replay the same receipt, dispense the last lot from two terminals, return against the original sale and reconcile inventory, cash and receipts. Repeat with a network outage and actual printer/scanner.
- [ ] Cashier and supervisor lose connectivity after authorization, receive duplicate callbacks, reconcile a partial refund and close with a known cash variance. Compare provider totals with receipt and ledger entries.
- [ ] Admin invites a custom branch role, changes and revokes access while the employee is signed in, verifies direct-route denial, publishes a shift and compares scoped reports. Platform operator checks provisioning, delivery backlog and restore with isolated data.
- [ ] Repeat core daily tasks on a phone and narrow laptop, with keyboard and assistive technology as applicable. Check focus return, progress and errors, touch targets, response time and recoverability. Record environment, role, expected/actual outcome and sign-off owner for each journey.

## Evidence boundaries

The six selected frontend suites passed 48 component tests covering consultation roles, the encounter lab picker, queue results, refunds, staff workspace and purchase CSV review. These use test fixtures and frontend mocks. They establish configured UI behavior under the exercised responses. They provide no physical device, accessibility, real provider or connected browser acceptance.

The repeat-investigation regression reproduced loss of the earlier visit results and their disappearance from the generated prescription before the queue fix. The final diagnostic handoff suite passed all six cases after both changes. It exercises authenticated API requests, MongoDB persistence, generated prescription HTML and simulated counter collection. Two additional outpatient and prescription suites passed seven cases on the final changes. Six audit baseline suites passed 47 cases, covering laboratory orders and comparison, consultation continuity and till close, pharmacy checkout, staff shifts and the tenant route matrix. Backend TypeScript passed after the changes. Provider and clinical decisions remain outside these fixtures.

Source review covered selected operational paths in both repositories, using the broader route and model inventory as an index. Runtime verification focused on the highest-risk handoffs with existing reproducible fixtures. Full route-by-role verification, live third-party integrations, hospital inpatient operations and staff sign-off remain outside this checkpoint's evidence.

## Follow-up verification and release decisions

- Consultation recovery passed five component cases, including the two simulated interrupted starts. Frontend TypeScript passed. Scoped lint reported one existing synchronous effect warning in the consultation page and zero errors.
- The final laboratory handoff and ABDM/WhatsApp fixture suites passed 16 integration cases. The critical-result regression verifies the visit flag persisted in MongoDB for a result marked critical by the lab. Backend TypeScript passed. Those fixtures exercise internal handoffs and rendered evidence, without a live provider or recipient.
- The outpatient, location recovery, family authority and pharmacy purchase return integration suites passed 27 cases. The outpatient case verifies that unauthenticated requests leave the visit on standby and that two concurrent authorized calls plus a retry produce one queue shift and one audit entry. An earlier attempt timed out starting the local MongoDB process and passed on rerun.
- Clinical and lab leads own the release criteria for staff authorization, specimen exceptions, result verification, amendment history, and critical notification acknowledgement. Before integrating automatic thresholds into that workflow, sign off on assay identifiers, accepted units and handling of unrecognized input.
- Finance and pharmacy leads own the configured sandbox and equipment acceptance. Capture a matched payment/refund ledger, inventory movements for partial returns, and recovery with the intended counter devices and permissions. Operations owns connected branch, proxy and staff revocation checks.
