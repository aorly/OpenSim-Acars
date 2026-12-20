import { segments, localCounts } from "../services/flightRecovery";
import { ArrowLeft, CheckCircle2, RotateCcw, UploadCloud } from "lucide-react";
import type { PersistedFlightSession } from "../types/acars";
import type { SubmissionReceipt } from "../services/flightRecovery";
const utc = (s?: string) =>
  s && Number.isFinite(Date.parse(s))
    ? new Date(s).toLocaleString("en-GB", { timeZone: "UTC" }) + " UTC"
    : "Not recorded";
export function FlightRecovery({
  diagnostics,
  archive,
  onReplay,
  warning,
  uploadStep, retryAt,
  paused,
  togglePause,
  session,
  receipts,
  tracking,
  busy,
  error,
  onResume,
  onRetry,
  onOpenReceipt,
  onClose,
  demo = false,
}: {
  diagnostics?: React.ReactNode;
  archive: string[];
  onReplay: (id: string) => void;
  warning: string;
  uploadStep?:string;
  retryAt: number | null;
  paused: boolean;
  togglePause: () => void;
  demo?: boolean;
  session: PersistedFlightSession | null;
  receipts: SubmissionReceipt[];
  tracking: boolean;
  busy: boolean;
  error: string | null;
  onResume: () => void;
  onRetry: () => void;
  onOpenReceipt: (r: SubmissionReceipt) => void;
  onClose: () => void;
}) {
  const pending = !!session?.pending_finish_payload,
    confirmed = session && receipts.find((r) => r.pirep_id === session.pirep_id);
  return (
    <section className="flight-recovery">
      <header className="workspace-page-heading">
        <div>
          <h1>{demo ? "Demo flight recovery" : "Flight recovery"}</h1>
          <p>
            {demo ? "Synthetic demo only. No report is sent to the airline. " : ""}Saved on this computer.
            Upload retries reuse the same report and frozen recording.
          </p>
        </div>
        <button type="button" className="efb-pill-btn" onClick={onClose}>
          <ArrowLeft size={16} />
          Back to flight
        </button>
      </header>
      {diagnostics}
      {warning && <p role="status">{warning}</p>}
      {error && (
        <p role="alert" className="recovery-error">
          {error}
        </p>
      )}
      {session ? (
        <section className="recovery-record">
          <div className="recovery-record-title">
            {pending ? <UploadCloud size={24} /> : <RotateCcw size={24} />}
            <div>
              <h2>
                {session.dispatch.departure.icao} → {session.dispatch.arrival.icao}
              </h2>
              <p>
                {session.dispatch.callsign} ·{" "}
                {session.dispatch.aircraft?.registration ?? "Aircraft not recorded"} · Report{" "}
                {session.pirep_id}
              </p>
            </div>
          </div>
          <strong>
            {confirmed
              ? demo
                ? "Demo receipt saved · local cleanup pending"
                : "Airline receipt saved · local cleanup pending"
              : pending
                ? "Upload awaiting confirmation"
                : tracking
                  ? "Tracking · local checkpoint available"
                  : "Interrupted flight · resume available"}
          </strong>
          <dl>
            <div>
              <dt>Last checkpoint</dt>
              <dd>{utc(session.saved_at)}</dd>
            </div>
            <div>
              <dt>Recorded phase</dt>
              <dd>{session.phase.replaceAll("_", " ")}</dd>
            </div>
            <div>
              <dt>Upload attempts</dt>
              <dd>{session.submission?.attempts ?? 0}</dd>
            </div>
            <div>
              <dt>Last attempt</dt>
              <dd>{utc(session.submission?.last_attempt_at)}</dd>
            </div>
          </dl>
          {pending && (
            <>
              {uploadStep&&!confirmed&&<p role="status">{uploadStep} · Retry skips matching sections retained by the airline.</p>}
              <dl aria-label="Upload contents">
                {segments.map((name, i) => (
                  <div key={name}>
                    <dt>{["Departure", "Whole flight", "Approach", "L-Var events"][i]}</dt>
                    <dd>{localCounts(session)[name] ? localCounts(session)[name].toLocaleString() + (confirmed ? " local" : busy ? " sending" : " saved") : "Not recorded"}</dd>
                  </div>
                ))}
              </dl>
              <p role="status">
                {confirmed
                  ? "Received"
                  : busy
                    ? "Sending recording and waiting for the airline receipt…"
                    : paused
                      ? "Retry paused"
                      : retryAt
                        ? "Queued · retry after " + utc(new Date(retryAt).toISOString()) + " when online"
                        : "Saved locally · awaiting confirmation"}
              </p>
              {!busy && !confirmed && (retryAt || paused) && (
                <button type="button" className="efb-pill-btn" onClick={togglePause}>
                  {paused ? "Resume retries" : "Pause retries"}
                </button>
              )}
            </>
          )}
          {session.submission?.last_error && (
            <p className="recovery-error">Last attempt: {session.submission.last_error}</p>
          )}
          {pending || confirmed ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={onRetry}>
              {busy ? "Checking submission…" : confirmed ? "Finish local cleanup" : "Retry saved upload"}
            </button>
          ) : !tracking ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={onResume}>
              Resume recorded flight
            </button>
          ) : (
            <p>
              The checkpoint updates while tracking. Return to Flight to finish or cancel through the normal
              workflow.
            </p>
          )}
          {!session.pilot_id && (
            <p className="muted">
              Legacy recording: pilot identity was not saved. Verify the report belongs to this account before
              continuing.
            </p>
          )}
        </section>
      ) : (
        <p className="brief-empty">No interrupted flight or pending upload on this computer.</p>
      )}
      <section className="recovery-receipts">
        <h2>{demo ? "Demo receipts" : "Airline receipts"}</h2>
        <p>
          {demo
            ? "Simulated submissions only. No airline receipt or approval is claimed."
            : "Latest 20 confirmed submissions for this airline and pilot. Up to 10 replays are kept locally. A receipt does not indicate approval."}
        </p>
        {receipts.length ? (
          <ol>
            {receipts.map((r) => (
              <li key={r.pirep_id}>
                <CheckCircle2 size={19} />
                <div>
                  <strong>
                    {r.departure} → {r.arrival} · {r.callsign}
                  </strong>
                  <p>
                    {utc(r.received_at)} · {r.pirep_id} ·{" "}
                    {demo ? "Synthetic recording accepted" : r.result.summary_only ? "Summary only · detailed telemetry stays local" : r.result.recording_counts ? "Recording acknowledged" : "Recording acknowledged · dataset counts unavailable"}
                  </p>
                  {r.result.recording_counts && (
                    <p>
                      {segments
                        .map(
                          (name, i) =>
                            ["Departure", "Whole flight", "Approach", "L-Var events"][i] +
                            " " +
                            (r.result.recording_counts?.[name]?.toLocaleString() ?? "—"),
                        )
                        .join(" · ")}{" "}
                      · verified counts
                    </p>
                  )}
                </div>
                {archive.includes(r.pirep_id) && (
                  <button type="button" className="efb-pill-btn" onClick={() => onReplay(r.pirep_id)}>
                    Replay
                  </button>
                )}
                <button type="button" className="efb-pill-btn" onClick={() => onOpenReceipt(r)}>
                  Open debrief
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">
            No saved receipts yet. Earlier submissions are still available in the website logbook.
          </p>
        )}
      </section>
    </section>
  );
}
