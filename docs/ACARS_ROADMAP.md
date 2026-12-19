# OpenSim ACARS roadmap

The owner's batch numbers refer to this table, independently of feature numbers in earlier proposals.

| Batch | Focus | Priority |
| --- | --- | --- |
| 1 | Reliability, recording verification and recovery | Critical |
| 2 | Intelligent flight workspace and live performance | High |
| 3 | Aircraft-specific intelligence and compatibility | High |
| 4 | Interactive airport operations and taxi guidance | High |
| 5 | Hoppie and communications centre | High |
| 6 | Integrated SimBrief and Booking 2.0 | High |
| 7 | Live passenger simulation | Medium |
| 8 | Interactive native debrief | Medium |
| 9 | Application-wide visual refinement | Medium |

## Local 0.3.2 preview on codex/aircraft-airport-ops

The checkout combines the 0.3.2 simulator maps, Porto follow work and the local booking, performance and recovery changes. Do not publish until explicitly requested. Live server dataset-count confirmation for batch 1 is still pending. Test bookings and payments with isolated data only.

### Batch 3 validation

Load Fenix, FBW, PMDG, iniBuilds and Synaptic profiles, then an aircraft with no profile. Check the detected profile before tracking and compare the raw variables in Aircraft connection with the cockpit, including measured zero, unavailable values and disconnect. Check aircraft changes for stale readings. No direct MCDU or proprietary SDK access is implied. Keep simulator controls read-only.

### Batch 4 validation

Use Follow aircraft at a simulator airport. Check detected ICAO, zoom retention, manual pan, airport selection, turn distances and transition after takeoff and landing. Select Stands. Compare reported wingspan and stand diameter to the simulator. Nearby ground contacts are optional, local, anonymous observations within approximately 5 km. Test a known occupied stand and verify stale contacts expire. A diameter comparison does not account for obstacles, length, clearances or reservations. No traffic return cannot establish vacancy.

Mark a hold point on the active taxi path. The alert is based on straight-line proximity within 100 m of the pilot's mark. It does not infer a clearance or detect every runway hold line. For simulation only.

### Remaining direction

5. Keep all transmissions under explicit pilot control. Combine Hoppie, network detection, CPDLC, requests, ATIS, weather and company messages.
6. Extend in-app SimBrief, flight recommendations, routes, pricing, positioning and journey planning.
7. Cabin events and class feedback should use actual telemetry or clearly marked simulation.
8. Build the local post-flight replay around recorded metrics, separate go-arounds and link the full website report.
9. Keep the tablet layout and airline palette. Improve the rail, actions, transitions, chart interactions and night mode.

## Batch 6 local preview

Booking highlights the best fit within the current page and time budget. Route map draws direct airport connections, not an operational flight plan. Add leg keeps up to twelve sectors for the current pilot and airline in the current window. Each sector needs its own booking. The time total includes the chosen allowance per leg and excludes any positioning. Check gaps before booking.

The optional authenticated GET booking/preview endpoint provides coordinates and destination photo credits. Configure UNSPLASH_ACCESS_KEY on the airline server only. Without that endpoint local airport coordinates can still provide map coverage. Flight times and points depend on the airline modules. Points exclude performance adjustments. Pricing covers positioning quotes only. A quote never moves a pilot or aircraft until confirmed.

Plan with SimBrief opens the HTTPS airline generation page inside a separate ACARS window. Sign in if prompted and refresh dispatch after saving. Test a real generated plan and its return to dispatch before release. The preview has not been published.

## Batch 7 local preview

Cabin tracks connected airborne wall time, ignoring pauses, slew, disconnections and sample gaps over three seconds. Durations do not scale with simulator rate. The bars show known active time and other known time against the recorded airborne total. Missing sign or acceleration data stays unknown. Bumpy air reuses the recorder's rolling G-force estimate. GSX boarding and deboarding show observed totals when the bridge is ready. Test live GSX timing, especially boarding before tracking and deboarding after shutdown.

Simulated service takes 20 cumulative smooth cruise minutes with a confirmed sign-off indication. The event history is limited to 60 entries. Recovery uses the local flight checkpoint. No new fields are required by the airline submission API. Passenger impressions are illustrative and carry no penalties. The loadsheet supplies total passengers only. Confirm classes per registration on each device. Unconfigured layouts show one whole-cabin perspective. Zero-passenger flights hide passenger impressions.

## Batch 8 local preview

Open Debrief at shutdown, Review in ACARS from the receipt, or Analysis in a local replay. The charts use the recorded high-detail segments. Select a point, configuration change, touchdown marker or rule event to open the corresponding sample in Replay. Timestamps are UTC. The runway reference comes from dispatch coordinates. A planned runway is identified separately from a detected one. The touchdown graphic shows distance along the runway only.

New recordings store local approach start and go-around timestamps. Older arrival segments separated by gaps can be reviewed without assuming a missed approach. Airborne fuel compares sampled liftoff and final touchdown fuel with planned trip fuel. Comparisons use the previous archived recording with the same route and aircraft type in the current account. Older archives may lack landing metrics and cabin readings. No change to airline scoring.

Offline tests cover multiple attempts, telemetry gaps, runway offsets, fuel, configuration events, keyboard selection and map replay jumps. Verify on a live simulator flight before publishing.

## Batch 9 local preview

Landscape EFB navigation can collapse to icons. Narrow or portrait screens use a horizontal dock. The contextual bar keeps report submission behind its existing confirmation dialog. LAN remains read-only for flight submission. The night button switches to a dimmed dark palette and restores the previous theme when switched off. Rail and night settings are device-local. The display adjustment never changes Windows brightness.

Recorded flight times link to local replay on desktop. Debrief charts share selection within departure and within the selected approach. Missing coverage remains separate. Tested with demo data in offline Edge at 1180 by 760, 1024 by 640, 820 by 1050 and 750 by 600. Test real simulator connectivity, live dispatch, and a paired iPad before releasing.

[Preview coverage and remaining release checks](ACARS_RELEASE_AUDIT.md)
