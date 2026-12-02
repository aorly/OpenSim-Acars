import { Activity, CloudSun, Plane, Radio } from "lucide-react";

export type DeckTab = "flight" | "metar" | "log" | "hoppie";
const tabs = [
  { id: "flight", label: "Flight", icon: Plane },
  { id: "metar", label: "Weather", icon: CloudSun },
  { id: "log", label: "Events", icon: Activity },
  { id: "hoppie", label: "Comms", icon: Radio },
] as const;

export function WorkspaceTabs({ value, onChange, eventCount }: {
  value: DeckTab; onChange: (tab: DeckTab) => void; eventCount: number;
}) {
  return (
    <nav className="workspace-tabs" role="tablist" aria-label="Flight workspace"
      onKeyDown={(event) => {
        const index = tabs.findIndex((tab) => tab.id === value);
        const next = event.key === "ArrowRight" ? (index + 1) % tabs.length
          : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length
          : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
        if (next < 0) return;
        event.preventDefault();
        onChange(tabs[next].id);
        document.getElementById(`workspace-tab-${tabs[next].id}`)?.focus();
      }}>
      {tabs.map(({ id, label, icon: Icon }) => (
        <button key={id} id={`workspace-tab-${id}`} type="button" role="tab"
          aria-selected={value === id} aria-controls={`workspace-panel-${id}`}
          tabIndex={value === id ? 0 : -1} onClick={() => onChange(id)}
          className={`workspace-tab ${value === id ? "active" : ""}`}>
          <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
          <span>{label}{id === "log" && eventCount > 0 && <span className="event-count">{eventCount}</span>}</span>
        </button>
      ))}
    </nav>
  );
}
