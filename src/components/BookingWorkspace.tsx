import "../styles/booking.css";
import {TripPreview,PlanningButton} from "./Trip6";
import {suggested,type Leg,type Location} from "../services/trip6";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Clock3,
  MapPin,
  Plane,
  Search,
  Ticket,
  Route,
  Compass,
  BriefcaseBusiness,
  RefreshCw,
} from "lucide-react";
import type { BookingApi, BookingMode, BookingOptions, BookingQuote } from "../services/acarsApi";

const modes: { id: BookingMode; label: string }[] = [
  { id: "schedule", label: "Schedule" },
  { id: "free", label: "Free Route" },
  { id: "missions", label: "Missions" },
  { id: "journeys", label: "Journeys" },
];
const airportCode = (value: string) => value.trim().split(/\s/)[0].toUpperCase();
const duration = (minutes: number | null) =>
  minutes === null ? "—" : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
const message = (error: unknown) =>
  error instanceof Error ? error.message : "Request failed. Please try again.";

function AirportInput({
  api,
  label,
  value,
  onChange,
  placeholder,
  invalid = false,
  inputRef,
}: {
  api: BookingApi | null;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [results, setResults] = useState<{ id: string; text: string }[]>([]);
  const listId = `airport-${label.toLowerCase().replace(/\W+/g, "-")}`;
  useEffect(() => {
    if (!api || value.trim().length < 2) {
      setResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void api
        .bookingAirports(value)
        .then((data) => {
          if (active) setResults(data.results);
        })
        .catch(() => {
          if (active) setResults([]);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [api, value]);
  return (
    <label>
      {label}
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        list={listId}
        placeholder={placeholder ?? "Search airport"}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? "booking-error" : undefined}
        autoComplete="off"
        spellCheck={false}
      />
      <datalist id={listId}>
        {results.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.text}
          </option>
        ))}
      </datalist>
    </label>
  );
}

export function BookingWorkspace({
  account="",airports=[],dark=false,
  api,
  blocked,
  onBooked,
}: {
  account?:string;airports?:Location[];dark?:boolean;
  api: BookingApi | null;
  blocked: boolean;
  onBooked: () => Promise<void>;
}) {
  const key="opensim_session_plan_v1:"+account;
  const [plan,updatePlan]=useState<Leg[]>(()=>{try{const rows=JSON.parse(sessionStorage.getItem(key)??"[]");return Array.isArray(rows)&&rows.every(l=>l&&typeof l.departure==="string"&&typeof l.arrival==="string")?rows.slice(0,12):[]}catch{return []}});
  const setPlan=(legs:Leg[])=>{updatePlan(legs);try{sessionStorage.setItem(key,JSON.stringify(legs))}catch{/* In-memory plan only. */}};
  const [confirmed,booked]=useState<{flight:string;tail:number;bid:number;choices:BookingOptions["aircraft"]}|null>(null);
  const [mode, setMode] = useState<BookingMode>("schedule");
  const [activeView, setActiveView] = useState<BookingMode | "travel">("schedule");
  const [departure, setDeparture] = useState("");
  const [minutes, setMinutes] = useState(90);
  const [allowance, setAllowance] = useState(30);
  const [q, setQ] = useState("");
  const [aircraftFilter, setAircraftFilter] = useState("");
  const [aircraftPickerOpen, setAircraftPickerOpen] = useState(false);
  const [aircraftHighlight, setAircraftHighlight] = useState(0);
  const [includeUnavailable, setIncludeUnavailable] = useState(false);
  const [page, setPage] = useState(1);
  const [options, setOptions] = useState<BookingOptions | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [aircraftId, setAircraftId] = useState<number | null>(null);
  const [freeAircraftId, setFreeAircraftId] = useState<number | null>(null);
  const [arrival, setArrival] = useState("");
  const [alternate, setAlternate] = useState("");
  const [route, setRoute] = useState("");
  const [flightType, setFlightType] = useState<"C" | "H" | "K" | "P">("C");
  const [destination, setDestination] = useState("");
  const [transferAircraftId, setTransferAircraftId] = useState<number | null>(null);
  const [transferAircraft, setTransferAircraft] = useState<BookingOptions["aircraft"]>([]);
  const [transferSearch, setTransferSearch] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [travelKind, setTravelKind] = useState<"jumpseat" | "transfer">("jumpseat");
  const [quote, setQuote] = useState<BookingQuote | null>(null);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<"departure" | "arrival" | "destination" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const generation = useRef(0);
  const requestKey = useRef<string | null>(null);
  const departureRef = useRef<HTMLInputElement>(null);
  const arrivalRef = useRef<HTMLInputElement>(null);
  const destinationRef = useRef<HTMLInputElement>(null);
  const aircraftPickerRef = useRef<HTMLLabelElement>(null);

  useEffect(() => {
    if (!aircraftPickerOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!aircraftPickerRef.current?.contains(event.target as Node)) setAircraftPickerOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [aircraftPickerOpen]);

  useEffect(() => {
    setPage(1);
    setSelected(null);
    setAircraftId(null);
    setQuote(null);
    requestKey.current = null;
  }, [mode, departure, minutes, allowance, q, aircraftFilter, includeUnavailable]);
  useEffect(() => {
    setFreeAircraftId(null);
  }, [mode]);
  useEffect(() => {
    if (!api) {
      setLoading(false);
      setOptions(null);
      setQuote(null);
      return;
    }
    const current = ++generation.current;
    setLoading(true);
    setOptions((previous) => previous && { ...previous, items: [], aircraft: [], has_more: false });
    const timer = window.setTimeout(async () => {
      setError(null);
      try {
        const result = await api.bookingOptions({
          mode,
          departure: mode === "free" ? "" : airportCode(departure),
          minutes: mode === "free" ? 0 : minutes,
          allowance: mode === "free" ? 0 : allowance,
          q: mode === "free" ? "" : q,
          aircraft: aircraftFilter,
          include_unavailable: includeUnavailable,
          page,
        });
        if (current === generation.current) {
          setOptions(result);
          setSelected((previous) =>
            result.items.some((entry) => entry.id === previous)
              ? previous
              : ((result.items.find((entry) => !entry.reason) ?? result.items[0])?.id ?? null),
          );
        }
      } catch (err) {
        if (current === generation.current) {
          setOptions(null);
          setError(message(err));
        }
      } finally {
        if (current === generation.current) setLoading(false);
      }
    }, 250);
    return () => {
      ++generation.current;
      window.clearTimeout(timer);
    };
  }, [api, mode, departure, minutes, allowance, q, aircraftFilter, includeUnavailable, page, refreshVersion]);
  useEffect(() => {
    if (!api || activeView !== "travel" || travelKind !== "transfer") return;
    let active = true;
    setTransferAircraft([]);
    setTransferAircraftId(null);
    setQuote(null);
    void api
      .bookingOptions({
        mode: "free",
        departure: "",
        minutes: 0,
        allowance: 0,
        q: "",
        aircraft: "",
        include_unavailable: true,
        page: 1,
      })
      .then((result) => {
        if (!active) return;
        setTransferAircraft(
          result.aircraft.filter(
            (tail) => tail.station && tail.station !== result.station && !tail.transfer_reason,
          ),
        );
      })
      .catch((err) => {
        if (active) setError(message(err));
      });
    return () => {
      active = false;
    };
  }, [api, activeView, travelKind, refreshVersion]);
  const remoteTails = transferAircraft.filter((t) =>
    [t.registration, t.station, t.type, String(t.id)].some((field) =>
      field.toUpperCase().includes(transferSearch.trim().toUpperCase()),
    ),
  );

  const item = mode === "free" ? undefined : options?.items.find((entry) => entry.id === selected);
  const eligibilityItem = item ?? (mode === "free" ? options?.items[0] : undefined);
  const allowedAircraft =
    options?.aircraft.filter(
      (entry) => !eligibilityItem || eligibilityItem.aircraft_ids.includes(entry.id),
    ) ?? [];
  // Show remote aircraft even when a move must be quoted before booking.
  // Only the server eligibility list may enable a reservation.
  const matchingAircraft = (options?.aircraft ?? []).filter((entry) => {
    const needle = aircraftFilter.trim().toLowerCase();
    return (
      !needle ||
      [entry.registration, entry.type, entry.station, String(entry.id)].some((value) =>
        value.toLowerCase().includes(needle),
      )
    );
  });
  const chooseAircraftFilter = (entry: BookingOptions["aircraft"][number]) => {
    setAircraftFilter(entry.registration);
    setAircraftPickerOpen(false);
    setAircraftHighlight(0);
  };
  useEffect(() => {
    setAircraftId(null);
    requestKey.current = null;
  }, [page]);
  const canAct = !!api && !blocked && !pending && !loading;
  const operationLock=useRef(false);
  async function act(operation: () => Promise<void>) {
    if (!canAct||operationLock.current) return;
    operationLock.current=true;
    setPending(true);
    setError(null);
    setInvalidField(null);
    setNotice(null);
    try {
      await operation();
    } catch (err) {
      setError(message(err));
    } finally {
      operationLock.current=false;
      setPending(false);
    }
  }
  async function reserve() {
    const selectedAircraftId = mode === "free" ? freeAircraftId : aircraftId;
    if (!api || !selectedAircraftId) return;
    const id = mode === "free" ? "free" : selected;
    if (!id) {
      setError("Select a flight or journey first.");
      return;
    }
    if (mode === "free" && !options?.station) {
      setError("Current station is unavailable. Refresh booking options and try again.");
      return;
    }
    if (mode === "free" && !airportCode(arrival)) {
      setInvalidField("arrival");
      setError("Enter an arrival airport.");
      arrivalRef.current?.focus();
      return;
    }
    requestKey.current ??= crypto.randomUUID();
    await act(async () => {
      const receipt=await api.bookingReserve({
        mode,
        id,
        aircraft_id: selectedAircraftId,
        request_key: requestKey.current!,
        ...(mode === "free"
          ? {
              dpt_airport_id: options!.station,
              arr_airport_id: airportCode(arrival),
              alt_airport_id: airportCode(alternate),
              flight_type: flightType,
              route: route.trim(),
            }
          : {}),
      });
      requestKey.current = null;
      booked({flight:receipt.flight_id,tail:selectedAircraftId,bid:receipt.bid_id,choices:receipt.changeable&&mode==="schedule"?allowedAircraft.filter(t=>!t.reason):[]});
      setNotice("Booking confirmed. Refreshing dispatch…");
      setRefreshVersion((value) => value + 1);
      try {
        await onBooked();
        setNotice("Booking confirmed. Open Flight to review your dispatch.");
      } catch {
        setNotice(
          "Booking confirmed, but dispatch could not refresh. Use Refresh Dispatch on the Flight page.",
        );
      }
    });
  }
  async function join() {
    if (!api || !selected) return;
    await act(async () => {
      await api.bookingJoin(selected);
      setRefreshVersion((value) => value + 1);
      setNotice("Journey joined. Select its next leg to book.");
    });
  }
  async function getQuote() {
    const target = travelKind === "transfer" ? (options?.station ?? "") : airportCode(destination);
    if (options?.capabilities[travelKind] === false) {
      setError("This travel option is unavailable for your account.");
      return;
    }
    if (!api || !target) {
      setInvalidField("destination");
      setError("Choose a destination airport.");
      destinationRef.current?.focus();
      return;
    }
    await act(async () => {
      setQuote(null);
      const origin=travelKind==="transfer"?transferAircraft.find(t=>t.id===transferAircraftId)?.station:options?.station;
      if(!origin||!options?.capabilities[travelKind])throw Error("Refresh travel options before requesting a quote.");
      const result=await api.bookingQuote({
        kind: travelKind,destination: target,
        ...(travelKind==="transfer"&&transferAircraftId?{aircraft_id:transferAircraftId}:{})
      });
      if(result.kind!==travelKind||result.destination!==target||result.origin!==origin||!result.quote_id||!(Date.parse(result.expires_at)>Date.now()))
        throw Error("The airline quote does not match this move. Refresh and retry.");
      setQuote(result);
    });
  }
  async function confirmQuote() {
    if (quote && (!options?.capabilities[quote.kind] || travelKind!==quote.kind ||
      quote.destination!==(travelKind==="transfer"?options.station:airportCode(destination)) ||
      quote.origin!==(travelKind==="transfer"?transferAircraft.find(t=>t.id===transferAircraftId)?.station:options.station))) {
      setQuote(null);
      setError("This travel option is no longer available. Request a new quote after refreshing.");
      return;
    }
    if (
      !api ||
      !quote ||
      !Number.isFinite(Date.parse(quote.expires_at)) ||
      Date.parse(quote.expires_at) <= Date.now()
    ) {
      setQuote(null);
      setError("Quote expired. Request a new quote.");
      return;
    }
    await act(async () => {
      await api.bookingConfirm({ kind: quote.kind, quote_id: quote.quote_id });
      setQuote(null);
      setNotice("Travel confirmed. Refreshing dispatch…");
      setRefreshVersion((value) => value + 1);
      try {
        await onBooked();
        setNotice("Travel confirmed.");
      } catch {
        setNotice(
          "Travel confirmed, but dispatch could not refresh. Use Refresh Dispatch on the Flight page.",
        );
      }
    });
  }

  const aircraftSearchControl = (
    <label className="booking-search-field booking-aircraft-search" ref={aircraftPickerRef}>
      Aircraft{" "}
      <span>
        <Plane size={16} aria-hidden="true" />
        <input
          value={aircraftFilter}
          onFocus={() => setAircraftPickerOpen(true)}
          onBlur={() => setAircraftPickerOpen(false)}
          onClick={() => setAircraftPickerOpen(true)}
          onChange={(event) => {
            setAircraftFilter(event.target.value);
            setAircraftHighlight(0);
            setAircraftPickerOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setAircraftPickerOpen(false);
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setAircraftPickerOpen(true);
              setAircraftHighlight((value) => Math.min(value + 1, Math.max(0, matchingAircraft.length - 1)));
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setAircraftHighlight((value) => Math.max(0, value - 1));
            }
            if (event.key === "Enter" && aircraftPickerOpen && matchingAircraft[aircraftHighlight]) {
              event.preventDefault();
              chooseAircraftFilter(matchingAircraft[aircraftHighlight]);
            }
          }}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={aircraftPickerOpen}
          aria-controls="booking-aircraft-options"
          aria-activedescendant={
            aircraftPickerOpen && matchingAircraft[aircraftHighlight]
              ? `booking-aircraft-${matchingAircraft[aircraftHighlight].id}`
              : undefined
          }
          placeholder="Type or tail"
          autoComplete="off"
          spellCheck={false}
        />
      </span>
      {aircraftPickerOpen && (
        <ul id="booking-aircraft-options" role="listbox" className="booking-aircraft-options">
          {matchingAircraft.length ? (
            matchingAircraft.map((entry, index) => (
              <li
                key={entry.id}
                id={`booking-aircraft-${entry.id}`}
                role="option"
                aria-selected={index === aircraftHighlight}
                className={index === aircraftHighlight ? "active" : ""}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  chooseAircraftFilter(entry);
                }}
              >
                <strong>{entry.registration}</strong>
                <span>
                  {entry.type} · {entry.station}
                </span>
                {entry.reason && <small>{entry.reason}</small>}
              </li>
            ))
          ) : (
            <li className="booking-aircraft-empty">
              {loading ? "Searching aircraft…" : "No matching aircraft"}
            </li>
          )}
        </ul>
      )}
    </label>
  );

  const free = mode === "free";
  const network = mode === "missions" || mode === "journeys";
  const origin = free ? options?.station : item?.departure;
  const target = free
    ? /^[A-Z0-9]{4}$/.test(airportCode(arrival))
      ? airportCode(arrival)
      : ""
    : item?.arrival;
  const tailId = free ? freeAircraftId : aircraftId;
  const tails = free ? matchingAircraft : item ? allowedAircraft : [];
  const selectedTail = tails.find((tail) => tail.id === tailId);
  const chosen = selectedTail && allowedAircraft.some(t=>t.id===selectedTail.id && !t.reason) ? selectedTail : undefined;
  const remote = free && selectedTail?.station && selectedTail.station!==origin ? selectedTail : null;
  useEffect(() => {
    if (!quote) return;
    const validFor = Date.parse(quote.expires_at) - Date.now();
    const timer = window.setTimeout(
      () => {
        setQuote(null);
        setNotice("Quote expired. Request a new price.");
      },
      Math.max(0, validFor),
    );
    return () => clearTimeout(timer);
  }, [quote]);
  const best=activeView==="schedule"&&options?suggested(options.items,options.station,minutes,allowance):null;
  const [direct,setDirect]=useState<{quote:BookingQuote;label:string;scope:string}|null>(null);
  const quoteScope=JSON.stringify([activeView,origin,target,selected,options?.station,refreshVersion,tailId,aircraftFilter]);
  useEffect(()=>{setDirect(null)},[quoteScope]);
  function quick(tail?:BookingOptions["aircraft"][number],jumpTo=origin){
    if(!api||!origin)return;
    const kind=tail?"transfer":"jumpseat";
    const destination=tail?options?.station:jumpTo;
    if(!destination||!options?.capabilities[kind]||tail?.transfer_reason)return;
    setDirect(null);
    void act(async()=>{
      const q=await api.bookingQuote({kind,destination,...(tail?{aircraft_id:tail.id}:{})});
      if(q.kind!==kind||q.destination!==destination||q.origin!==(tail?.station??options?.station)||!q.quote_id||!(Date.parse(q.expires_at)>Date.now()))throw Error("Quote does not match the requested move.");
      setDirect({quote:q,label:tail?.registration??"Pilot jumpseat",scope:quoteScope});
    });
  }
  function onward(from:string){setMode("schedule");setActiveView("schedule");setDeparture(from);setAircraftFilter("");setMinutes(0);setQ("");setIncludeUnavailable(true);setPage(1)}
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo(0, 0);
  }, [options]);
  return (
    <main className="booking-workspace">
      <header className="bk-bar">
        <button
          type="button"
          className="bk-station"
          title="Travel and transfers"
          onClick={() => setActiveView("travel")}
        >
          <MapPin size={16} />
          {options?.station || "—"}
        </button>
        <div className="booking-tabs" role="group" aria-label="Booking type">
          {modes.map((entry) => (
            <button
              type="button"
              key={entry.id}
              className={activeView === entry.id ? "active" : ""}
              disabled={options?.capabilities[entry.id] === false}
              aria-pressed={activeView === entry.id}
              onClick={() => {
                setAircraftPickerOpen(false);
                if (entry.id !== mode) {
                  setAircraftFilter("");
                  setQ("");
                  setDeparture("");
                  setMinutes(entry.id === "schedule" ? 90 : 0);
                  setIncludeUnavailable(entry.id === "missions" || entry.id === "journeys");
                  setError(null);
                  setInvalidField(null);
                  setNotice(null);
                }
                setMode(entry.id);
                setActiveView(entry.id);
              }}
            >
              <span>
                {entry.id === "schedule" ? (
                  <Clock3 size={17} />
                ) : entry.id === "free" ? (
                  <Route size={17} />
                ) : entry.id === "missions" ? (
                  <Compass size={17} />
                ) : (
                  <BriefcaseBusiness size={17} />
                )}
                {entry.label}
              </span>
            </button>
          ))}
          <button
            type="button"
            className={`booking-travel-tab ${activeView === "travel" ? "active" : ""}`}
            aria-pressed={activeView === "travel"}
            onClick={() => setActiveView("travel")}
          >
            <span>
              <Ticket size={17} /> Travel
            </span>
          </button>
        </div>

        <button
          type="button"
          aria-label="Refresh availability"
          disabled={!api || pending || loading}
          onClick={() => {
            setAircraftId(null);
            setFreeAircraftId(null);
            setQuote(null);
            setRefreshVersion((v) => v + 1);
          }}
        >
          <RefreshCw size={16} />
        </button>
      </header>
      {blocked && (
        <p className="booking-alert" role="status">
          Booking is locked while a flight is active or awaiting recovery.
        </p>
      )}
      {!api && (
        <p className="booking-alert" role="status">
          Connect through OpenSim Suite to book in the app.
        </p>
      )}
      {error && (
        <p id="booking-error" className="booking-alert" role="alert">
          {error}
        </p>
      )}
      {confirmed&&!blocked&&<div className="booking-notice">{confirmed.choices.length>1&&<details><summary>Change scheduled aircraft · {confirmed.choices.find(t=>t.id===confirmed.tail)?.registration}</summary>
        <p>Available before briefing for 30 minutes. Your route and booking stay in place.</p>
        {confirmed.choices.filter(t=>t.id!==confirmed.tail).map(t=><button type="button" key={t.id} disabled={!canAct} onClick={()=>void act(async()=>{
          if(!api)return;
          const changed=await api.changeTail(confirmed.bid,confirmed.tail,t.id);
          if(changed.bid_id!==confirmed.bid||changed.aircraft_id!==t.id)throw Error("Refresh booking to verify your aircraft.");
          booked({...confirmed,tail:t.id});
          setRefreshVersion(x=>x+1);
          await onBooked();
          setNotice("Aircraft changed to "+t.registration);
        })}>Switch to {t.registration} · {t.type} · {t.station}</button>)}
      </details>}<PlanningButton flight={confirmed.flight} tail={confirmed.tail} disabled={pending||loading}/></div>}
      {notice && (
        <p className="booking-notice" role="status">
          {notice}
        </p>
      )}

      {activeView === "travel" ? (
        <div className="booking-travel-layout">
          <section className="booking-travel-form">
            <div className="booking-section-head">
              <div>
                <span>Travel desk</span>
                <h2>Reposition</h2>
              </div>
              <Ticket size={20} aria-hidden="true" />
            </div>
            <p>Review the quote before confirming.</p>
            <div className="booking-travel-kind" role="group" aria-label="Travel action">
              <button
                type="button"
                className={travelKind === "jumpseat" ? "active" : ""}
                disabled={pending || options?.capabilities.jumpseat === false}
                aria-pressed={travelKind === "jumpseat"}
                onClick={() => {
                  setTravelKind("jumpseat");
                  setDestination("");
                  setQuote(null);
                }}
              >
                Jumpseat
              </button>
              <button
                type="button"
                className={travelKind === "transfer" ? "active" : ""}
                disabled={pending || options?.capabilities.transfer === false}
                aria-pressed={travelKind === "transfer"}
                onClick={() => {
                  setTravelKind("transfer");
                  setTransferSearch("");
                  setDestination(options?.station ?? "");
                  setTransferAircraftId(null);
                  setQuote(null);
                }}
              >
                Aircraft transfer
              </button>
            </div>
            <fieldset disabled={pending} className="booking-travel-fields">
              {travelKind === "transfer" ? (
                <label>
                  Pilot station <input value={options?.station ?? ""} readOnly />
                </label>
              ) : (
                <AirportInput
                  api={api}
                  label="Destination"
                  value={destination}
                  onChange={(value) => {
                    setDestination(value);
                    setInvalidField(null);
                    setQuote(null);
                  }}
                  invalid={invalidField === "destination"}
                  inputRef={destinationRef}
                />
              )}
              {travelKind === "transfer" && (
                <>
                  <label>
                    Find remote aircraft{" "}
                    <input
                      value={transferSearch}
                      onChange={(event) => {
                        setTransferSearch(event.target.value);
                        setTransferAircraftId(null);
                        setQuote(null);
                      }}
                      placeholder="Registration, type, station or ID"
                      autoComplete="off"
                    />
                  </label>
                  <label>
                    Remote aircraft{" "}
                    <select
                      value={transferAircraftId ?? ""}
                      onChange={(event) => {
                        setTransferAircraftId(Number(event.target.value) || null);
                        setQuote(null);
                      }}
                    >
                      <option value="">Choose aircraft</option>
                      {remoteTails.map((entry) => (
                        <option value={entry.id} key={entry.id}>
                          {entry.registration} · {entry.type} · {entry.station}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </fieldset>
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                !canAct ||
                options?.capabilities[travelKind] === false ||
                !(travelKind === "transfer" ? options?.station : airportCode(destination)) ||
                (travelKind === "transfer" &&
                  (!transferAircraftId || !remoteTails.some((t) => t.id === transferAircraftId)))
              }
              onClick={() => void getQuote()}
            >
              Get price
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </section>
          <section className="booking-travel-summary">
            <div className="booking-section-head">
              <div>
                <span>Before you confirm</span>
                <h2>Price & details</h2>
              </div>
            </div>
            {quote ? (
              <div className="booking-quote">
                <span>{quote.kind === "transfer" ? "Aircraft transfer" : "Jumpseat"}</span>
                <div className="booking-quote-route">
                  <strong>{quote.origin}</strong>
                  <ArrowRight size={20} aria-hidden="true" />
                  <strong>{quote.destination}</strong>
                </div>
                <div className="booking-quote-price">
                  <strong>{quote.price}</strong>
                  <span>{quote.points} points</span>
                </div>
                <p>Quote expires {new Date(quote.expires_at).toLocaleString()}</p>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={
                    !canAct ||
                    options?.capabilities[quote.kind] === false ||
                    Date.parse(quote.expires_at) <= Date.now()
                  }
                  onClick={() => void confirmQuote()}
                >
                  Confirm {quote.kind} at this price
                </button>
              </div>
            ) : (
              <div className="booking-quote-empty">
                <Ticket size={30} aria-hidden="true" />
                <strong>Awaiting quote</strong>
                <p>Select a destination or aircraft, then get a price.</p>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="bk-panes" key={mode}>
          <section className="bk-browser" aria-label="Available flights">
            {free ? (
              <div className="bk-plan">
                <div className="booking-search-main">
                  <label>
                    From
                    <input readOnly value={options?.station ?? ""} />
                  </label>
                  <AirportInput
                    api={api}
                    label="Destination"
                    value={arrival}
                    onChange={(value) => {
                      setArrival(value);
                      setInvalidField(null);
                      requestKey.current = null;
                    }}
                    invalid={invalidField === "arrival"}
                    inputRef={arrivalRef}
                  />
                </div>
                <div>
                  <AirportInput
                    api={api}
                    label="Alternate"
                    value={alternate}
                    onChange={(value) => {
                      setAlternate(value);
                      requestKey.current = null;
                    }}
                  />
                  <label>
                    Flight type{" "}
                    <select
                      value={flightType}
                      onChange={(event) => {
                        setFlightType(event.target.value as typeof flightType);
                        requestKey.current = null;
                      }}
                    >
                      <option value="C">Charter</option>
                      <option value="H">Cargo</option>
                      <option value="K">Training</option>
                      <option value="P">Positioning</option>
                    </select>
                  </label>
                  <label>
                    Route{" "}
                    <input
                      value={route}
                      onChange={(event) => {
                        setRoute(event.target.value);
                        requestKey.current = null;
                      }}
                      placeholder="Optional ATC route"
                      autoComplete="off"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <>
                <div className="bk-filters">
                  <div className="booking-search-main">
                    <AirportInput
                      api={api}
                      label="From"
                      value={departure}
                      onChange={(value) => {
                        setDeparture(value);
                        setInvalidField(null);
                      }}
                      placeholder={network ? "All airports" : options?.station || "Pilot station"}
                      invalid={invalidField === "departure"}
                      inputRef={departureRef}
                    />
                    <label className="booking-search-field">
                      Search flights{" "}
                      <span>
                        <Search size={16} aria-hidden="true" />
                        <input
                          value={q}
                          onChange={(event) => setQ(event.target.value)}
                          placeholder="Route, airport or title"
                          autoComplete="off"
                        />
                      </span>
                    </label>
                    {aircraftSearchControl}
                  </div>
                  <div className="booking-search-bottom">
                    <div className="booking-presets" role="group" aria-label="Maximum flight length">
                      <Clock3 size={16} aria-hidden="true" />
                      {[
                        [90, "90 min"],
                        [180, "3 hours"],
                        [300, "5 hours"],
                        [0, "Any"],
                      ].map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={minutes === value ? "active" : ""}
                          aria-pressed={minutes === value}
                          onClick={() => setMinutes(Number(value))}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <details className="booking-more-filters">
                      <summary>Filters</summary>
                      <div>
                        <label>
                          Total minutes{" "}
                          <input
                            type="number"
                            min="0"
                            value={minutes}
                            onChange={(event) => setMinutes(Math.max(0, Number(event.target.value) || 0))}
                          />
                        </label>
                        <label>
                          Allowance (min){" "}
                          <input
                            type="number"
                            min="0"
                            value={allowance}
                            onChange={(event) => setAllowance(Math.max(0, Number(event.target.value) || 0))}
                          />
                        </label>
                        <label className="booking-check">
                          <input
                            type="checkbox"
                            checked={includeUnavailable}
                            onChange={(event) => setIncludeUnavailable(event.target.checked)}
                          />{" "}
                          Show unavailable
                        </label>
                      </div>
                    </details>
                  </div>
                </div>
                <div className="bk-summary">
                  <strong>
                    {loading
                      ? "Updating…"
                      : (options?.items.length ?? 0) + (options?.has_more ? "+" : "") + " results"}
                  </strong>
                  <span>
                    {network && !departure && "All airports · "}
                    {minutes ? duration(minutes) + " total · " + allowance + "m buffer" : "No time limit"}
                  </span>
                </div>
                <div ref={listRef} className="bk-list" aria-busy={loading}>
                  {options?.items.map((entry) => (
                    <button
                      type="button"
                      className="bk-row"
                      key={entry.id}
                      aria-pressed={selected === entry.id}
                      onClick={() => {
                        setSelected(entry.id);
                        setAircraftId(null);
                        requestKey.current = null;
                      }}
                    >
                      <span className="bk-pair">
                        {entry.departure}
                        <ArrowRight size={15} />
                        {entry.arrival}
                      </span>
                      <span className="bk-name">
                        {entry.title}
                        {entry===best&&<small className="trip-match">{minutes?"Best time fit":"Shortest available"} · this page</small>}
                        {entry.legs && (
                          <small>
                            {entry.legs.filter((l) => l.completed).length}/{entry.legs.length} legs{" "}
                            {entry.joined && " · Joined"}
                          </small>
                        )}
                      </span>
                      <span className="bk-time">{duration(entry.minutes)}</span>
                      {entry.reason && <small className="bk-problem">{entry.reason}</small>}
                    </button>
                  ))}
                  {!loading && options?.items.length === 0 && (
                    <div className="bk-empty">
                      <Search />
                      <strong>No matches</strong>
                      {network && !departure && !q && !minutes && includeUnavailable && !aircraftFilter
                        ? mode === "journeys"
                          ? "No active or upcoming journeys with remaining legs."
                          : "No open missions."
                        : "Change your filters or try another airport."}
                    </div>
                  )}
                </div>
                {(page > 1 || options?.has_more) && (
                  <div className="booking-pagination">
                    <button
                      type="button"
                      disabled={loading || page === 1}
                      onClick={() => setPage((value) => value - 1)}
                    >
                      Previous
                    </button>
                    <span>Page {page}</span>
                    <button
                      type="button"
                      disabled={loading || !options?.has_more}
                      onClick={() => setPage((value) => value + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
          <section className="bk-inspector" aria-label="Dispatch setup">
            {free || item ? (
              <>
                <header className="bk-ticket">
                  <div>{free ? "Free route" : item?.title}</div>
                  <div className="bk-track">
                    <b>{origin || "—"}</b>
                    <span>
                      <Plane size={20} />
                    </span>
                    <b>{target || "—"}</b>
                  </div>
                </header>
                <div className="bk-options">
                  {api&&origin&&target&&target!==origin&&<TripPreview key={origin+target+(selected??"")} api={api} airports={airports} dark={dark} origin={origin} target={target} item={item} allowance={allowance} plan={plan} setPlan={setPlan} next={onward}/>}
                  {options&&origin&&<details className="trip-stations">
                   <summary>Aircraft at {origin} · {options.aircraft.filter(t=>t.station===origin).length} stationed</summary>
                   {options.aircraft.filter(t=>t.station===origin).map(t=><p key={t.id}><b>{t.registration} · {t.type}</b><span>{eligibilityItem?.aircraft_ids.includes(t.id)?"Eligible":t.reason||"Unavailable for this flight"}</span></p>)}
                   {origin===options.station&&options.capabilities.transfer&&<><strong>Other stations</strong>{options.aircraft.filter(t=>t.station&&t.station!==origin&&!t.transfer_reason).map(t=><p key={t.id}><span>{t.station} · {t.registration} · {t.type}</span><button type="button" disabled={!canAct} onClick={()=>quick(t)}>Quote transfer</button></p>)}</>}
                  </details>}
                  {direct&&direct.scope===quoteScope&&<div className="trip-quote"><strong>{direct.label} · {direct.quote.origin} → {direct.quote.destination}</strong><span>{direct.quote.price} · {direct.quote.points} points · expires {new Date(direct.quote.expires_at).toLocaleTimeString()}</span>
                   <small>{direct.quote.kind==="transfer"?"Move aircraft to departure, then recheck availability.":"Move pilot, then review departures from "+direct.quote.destination+"."}</small>
                   <button type="button" disabled={!canAct} onClick={()=>{const q=direct.quote;if(!api||!options?.capabilities[q.kind]||!(Date.parse(q.expires_at)>Date.now())){setDirect(null);setError("Quote expired or unavailable. Get a fresh quote.");return;}void act(async()=>{await api.bookingConfirm({kind:q.kind,quote_id:q.quote_id});requestKey.current=null;setDirect(null);setRefreshVersion(x=>x+1);setNotice("Positioning confirmed.");try{await onBooked()}catch{setNotice("Positioning confirmed. Refresh dispatch before continuing.")}})}}>Confirm {direct.quote.kind} at this price</button>
                   <button type="button" disabled={pending} onClick={()=>setDirect(null)}>Dismiss quote</button></div>}
                  {free && target && target === origin && (
                    <p className="bk-problem" role="status">
                      Choose a different destination.
                    </p>
                  )}
                  {item &&
                    options?.station &&
                    item.departure !== options.station &&
                    options.capabilities.jumpseat && (
                      <button
                        type="button"
                        disabled={!canAct}
                        onClick={()=>quick()}
                      >
                        {" "}
                        <Ticket size={16} /> Quote jumpseat to {item.departure} <ArrowRight size={16} />
                      </button>
                    )}
                  {item?.detail && <p>{item.detail}</p>}
                  {item?.reason && <p className="bk-problem">{item.reason}</p>}
                  {item?.legs && (
                    <ol>
                      {item.legs.map((leg, i) => (
                        <li key={i}>
                          {leg.departure} → {leg.arrival} {leg.minutes?duration(leg.minutes):""} {leg.completed && " · Done"}
                        </li>
                      ))}
                    </ol>
                  )}

                  {remote && options && !direct && <section className="trip-quote" aria-label="Positioning options">
                    <strong>{remote.registration} is at {remote.station} · Departing {origin}</strong>
                    {remote.transfer_reason && options.capabilities.transfer && <span>{remote.transfer_reason}</span>}
                    {options.capabilities.transfer && !remote.transfer_reason &&
                      <button type="button" disabled={!canAct} onClick={()=>quick(remote)}>Quote transfer to {origin}</button>}
                    {options.capabilities.jumpseat &&
                      <button type="button" disabled={!canAct} onClick={()=>quick(undefined,remote.station)}>Quote jumpseat to {remote.station}</button>}
                  </section>}
                  {free ? (
                    <label>
                      Aircraft
                      <input
                        value={aircraftFilter}
                        placeholder="Filter by type or registration"
                        autoComplete="off"
                        onChange={(event) => {
                          setAircraftFilter(event.target.value);
                          setFreeAircraftId(null);
                        }}
                      />
                    </label>
                  ) : (
                    <strong>Aircraft · {tails.filter((t) => !t.reason).length} available</strong>
                  )}
                  <div className="bk-tails">
                    {tails.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        disabled={!!t.reason && !(free && t.station && t.station !== origin &&
                          (options?.capabilities.jumpseat || (options?.capabilities.transfer && !t.transfer_reason)))}
                        aria-pressed={t.id === tailId}
                        onClick={() => {
                          if (free) setFreeAircraftId(t.id);
                          else setAircraftId(t.id);
                          requestKey.current = null;
                        }}
                      >
                        <b>{t.registration}</b>
                        <span>{t.type}</span>
                        <span>{t.station}</span>
                        {t.reason && <small>{t.reason}</small>}
                      </button>
                    ))}
                    {!loading && !tails.length && <p>No matching aircraft.</p>}
                  </div>
                </div>
                <footer>
                  {mode === "journeys" && item && !item.joined ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!canAct || !!item.reason}
                      onClick={() => void join()}
                    >
                      Join journey
                    </button>
                  ) : free ? (
                    <button
                      className="btn btn-primary"
                      type="button"
                      disabled={
                        !canAct ||
                        !options?.station ||
                        !/^[A-Z0-9]{4}$/.test(airportCode(arrival)) ||
                        airportCode(arrival) === options.station ||
                        !!direct || !freeAircraftId ||
                        !allowedAircraft.some((entry) => entry.id === freeAircraftId && !entry.reason)
                      }
                      onClick={() => void reserve()}
                    >
                      {pending
                        ? "Reserving…"
                        : chosen
                          ? "Reserve free route · " + chosen.registration
                          : remote ? "Check positioning options" : "Select an aircraft"}{" "}
                      <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!canAct || !chosen || !!item?.reason || !item}
                      onClick={() => void reserve()}
                    >
                      {pending
                        ? "Reserving…"
                        : chosen
                          ? (mode === "journeys" ? "Reserve next leg" : "Reserve flight") +
                            " · " +
                            chosen.registration
                          : "Select an aircraft"}{" "}
                      <ArrowRight size={16} />
                    </button>
                  )}
                </footer>
              </>
            ) : (
              <div className="bk-empty">
                <Plane />
                <strong>{loading ? "Checking availability…" : "No sector selected"}</strong>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
