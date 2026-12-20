import { version as clientVersion } from "../../package.json";
import type {
  ActiveDispatch,
  BootstrapResponse,
  FlightFinishResponse,
  PositionPayload,
  RuleManifest,
  SceneryScanResult,
  StandInfo,
} from "../types/acars";

export interface ClearanceNav {
  icao:string; cycle:string|null;
  runways?: {name:string}[];
  sids?: {name:string;runway_name?:string|null}[];
  stars?: {name:string;runway_name?:string|null}[];
  approaches?: {type:string;arinc_name:string|null;runway_name?:string|null}[];
  fixes?: {ident:string;kind:string;region:string;lat:number;lon:number}[];
}
export type BookingMode = "schedule" | "free" | "missions" | "journeys";
export interface BookingOptions {
  station: string;
  capabilities: Record<BookingMode | "jumpseat" | "transfer", boolean>;
  aircraft: { id: number; registration: string; type: string; station: string; reason: string | null; transfer_reason?: string | null }[];
  items: { id: string; title: string; departure: string; arrival: string; minutes: number | null; reason: string | null; aircraft_ids: number[]; detail: string; time_points?:number|null; bonus_points?:number|null; joined?: boolean; legs?: { departure: string; arrival: string; minutes?:number|null; completed: boolean }[] }[];
  has_more: boolean;
}
export interface BookingReserveRequest {
  mode: BookingMode; id: string; aircraft_id: number; request_key: string;
  dpt_airport_id?: string; arr_airport_id?: string; alt_airport_id?: string;
  flight_type?: "C" | "H" | "K" | "P"; route?: string;
}
export interface BookingQuote { quote_id: string; kind: "jumpseat" | "transfer"; origin: string; destination: string; price: string; points: number; expires_at: string }
export type DispatchDraft = {
  orig:string; dest:string; reg:string; route?:string; altn:string; fl?:number; units:string;
  pax:number; cargo:string; deph:string; depm:string; editable:boolean; capacity:number; hold:number;
  runways?:{orig?:string[];dest?:string[]};
};
export type DispatchEdits = {
  route:string; altn:string; origrwy:string|null; destrwy:string|null; fl:number|null;
  addedfuel:number|null; load?:{passengers:number;cargo:number};
};
export interface BookingApi {
  planDraft(flight:string,tail:number):Promise<{ticket:string;draft:DispatchDraft}>;
  planApply(ticket:string,edits:DispatchEdits):Promise<{prepared:boolean}>;
  planStart(flight:string,tail:number):Promise<{ticket:string}|{saved:true}>;
  planningUrl(ticket:string):string;
  planStatus(ticket:string):Promise<{state:"new"|"launched"|"ready"|"saved"}>;
  bookingPreview?(airports:string,photo:string):Promise<import("./trip6").Preview>;
  bookingOptions(params: { mode: BookingMode; departure: string; minutes: number; allowance: number; q: string; aircraft: string; include_unavailable: boolean; page: number }): Promise<BookingOptions>;
  bookingAirports(q: string): Promise<{ results: { id: string; text: string }[] }>;
  bookingReserve(request: BookingReserveRequest): Promise<{ flight_id: string; bid_id: number; changeable?:boolean }>;
  changeTail(bid_id:number,current:number,aircraft_id:number):Promise<{bid_id:number;aircraft_id:number}>;
  bookingJoin(id: string): Promise<{ joined: true }>;
  bookingQuote(request: { kind: "jumpseat" | "transfer"; destination: string; aircraft_id?: number }): Promise<BookingQuote>;
  bookingConfirm(request: { kind: "jumpseat" | "transfer"; quote_id: string }): Promise<{ confirmed: true }>;
}
export interface BackendAdapter {
  networkIds?():Promise<{vatsim_id?:string;ivao_id?:string}>;
  clearanceNav?(icao:string,fix?:string):Promise<ClearanceNav>;
  bootstrap(): Promise<BootstrapResponse>;
  getRules(): Promise<RuleManifest>;
  getActiveDispatch(): Promise<{ dispatch: ActiveDispatch | null; site_dispatch_url?: string }>;
  getNearestStand(icao: string, lat: number, lon: number): Promise<StandInfo | null>;
  syncScenery(scan: SceneryScanResult): Promise<{ synced: boolean; airport_count: number }>;
  startFlight(dispatch: ActiveDispatch, rulesVersion: string): Promise<{ pirep_id: string }>;
  sendPosition(pirepId: string, payload: PositionPayload): Promise<void>;
  finishFlight(pirepId: string, payload: Record<string, unknown>): Promise<FlightFinishResponse>;
  cancelFlight(pirepId: string): Promise<void>;
}

const DEFAULT_FALLBACK_RULES: RuleManifest = {
  version: "phpvms-default-1",
  base_score: 100,
  rules: [
    {
      id: "max_speed_below_10k",
      name: "250 kt below 10,000 ft",
      enabled: true,
      phases: ["climb", "descent", "approach"],
      condition: {
        all: [
          { metric: "altitude_msl_ft", op: "lt", value: 10000 },
          { metric: "ias_kt", op: "gt", value: 260 },
        ],
      },
      min_duration_sec: 10,
      cooldown_sec: 60,
      severity: "penalty",
      points: -5,
    },
  ],
};

function resolveDevProxyUrl(rawUrl: string): string {
  const trimmed = rawUrl.replace(/\/+$/, "");
  const isBrowserDev =
    typeof window !== "undefined" &&
    !("__TAURI_INTERNALS__" in window) &&
    window.location.hostname === "localhost";

  if (
    isBrowserDev &&
    (trimmed.startsWith("https://www.jetsgoportugal.pt") ||
      trimmed.startsWith("https://jetsgoportugal.pt"))
  ) {
    return trimmed.replace(/^https:\/\/(www\.)?jetsgoportugal\.pt/, "/jgo-live");
  }
  return trimmed;
}

export class JgoApiAdapter implements BackendAdapter {
  private readonly acarsBase: string;
  private readonly phpvmsApiBase: string;
  private readonly siteBase: string;
  private useLegacyPhpVms = false;
  get supportsSafeRetry() { return !this.useLegacyPhpVms; }

  constructor(
    baseUrl: string,
    private readonly apiKey: string,
  ) {
    const resolved = resolveDevProxyUrl(baseUrl);
    this.acarsBase = resolved;
    this.phpvmsApiBase = resolved.replace(/\/v1\/acars$/i, "");
    this.siteBase = baseUrl.replace(/\/api(\/v1\/acars)?\/?$/i, "");
  }

  private async rawRequest<T>(fullUrl: string, init?: RequestInit): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-API-Key": this.apiKey,
      ...((init?.headers as Record<string, string>) ?? {}),
    };

    const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

    let status: number;
    let rawText: string;

    if (isTauri) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const nativeRes = await invoke<{ status: number; body: string }>("native_http_request", {
          req: {
            url: fullUrl,
            method: (init?.method ?? "GET").toUpperCase(),
            headers,
            body: typeof init?.body === "string" ? init.body : null,
          },
        });
        status = nativeRes.status;
        rawText = nativeRes.body;
      } catch (e) {
        throw new Error(`Network error reaching ${fullUrl}: ${String(e)}`);
      }
    } else {
      let res: Response;
      try {
        res = await fetch(fullUrl, { ...init, headers });
      } catch {
        throw new Error(
          `Network/CORS error reaching ${fullUrl}. If running in browser dev mode, restart "npm run dev" so the Vite proxy is active.`,
        );
      }
      status = res.status;
      rawText = await res.text();
    }

    if (status < 200 || status >= 300) {
      let msg = `HTTP ${status}`;
      try {
        const body = JSON.parse(rawText);
        msg = body?.error?.message ?? body?.message ?? msg;
      } catch {
        // ignore JSON parse error
      }
      const err = new Error(msg) as Error & { status?: number };
      err.status = status;
      throw err;
    }

    return { status, data: (rawText ? JSON.parse(rawText) : {}) as T };
  }

  async bookingOptions(params: Parameters<BookingApi["bookingOptions"]>[0]): Promise<BookingOptions> {
    const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value === true ? 1 : value === false ? 0 : value)]));
    return (await this.rawRequest<BookingOptions>(`${this.acarsBase}/booking/options?${query}`)).data;
  }
  async bookingPreview(airports:string,photo:string){
    const query=new URLSearchParams({airports,photo});
    return (await this.rawRequest<import("./trip6").Preview>(this.acarsBase+"/booking/preview?"+query)).data;
  }
  async bookingAirports(q: string) { return (await this.rawRequest<Awaited<ReturnType<BookingApi["bookingAirports"]>>>(`${this.acarsBase}/booking/airports?q=${encodeURIComponent(q)}`)).data; }
  private async bookingPost<T>(path: string, body: unknown): Promise<T> {
    return (await this.rawRequest<T>(`${this.acarsBase}/booking/${path}`, { method: "POST", body: JSON.stringify(body) })).data;
  }
  planDraft(flight:string,tail:number) {
    return this.bookingPost<{ticket:string;draft:DispatchDraft}>("plan",{flight_id:flight,aircraft_id:tail,editor:true});
  }
  planApply(ticket:string,edits:DispatchEdits) {
    return this.bookingPost<{prepared:boolean}>("plan",{ticket,...edits});
  }
  planStart(flight:string,tail:number) {
    return this.bookingPost<{ticket:string}|{saved:true}>("plan",{flight_id:flight,aircraft_id:tail});
  }
  planningUrl(ticket:string) {
    const url=new URL(this.acarsBase+"/planning");
    if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||!/^[a-f0-9]{64}$/.test(ticket))throw Error("Invalid planning URL");
    url.hash=ticket;
    return url.href;
  }
  planStatus(ticket:string) {
    return this.bookingPost<{state:"new"|"launched"|"ready"|"saved"}>("plan-status",{ticket});
  }
  changeTail(bid_id:number,current:number,aircraft_id:number){
    return this.bookingPost<{bid_id:number;aircraft_id:number}>("change-tail",{bid_id,current,aircraft_id});
  }
  async bookingReserve(request: BookingReserveRequest) { return this.bookingPost<Awaited<ReturnType<BookingApi["bookingReserve"]>>>("reserve", request); }
  async bookingJoin(id: string) { return this.bookingPost<{ joined: true }>("join", { id }); }
  async bookingQuote(request: Parameters<BookingApi["bookingQuote"]>[0]) { return this.bookingPost<BookingQuote>("quote", request); }
  async bookingConfirm(request: Parameters<BookingApi["bookingConfirm"]>[0]) { return this.bookingPost<{ confirmed: true }>("confirm", request); }

  async networkIds(){
    const {data}=await this.rawRequest<{data:{vatsim_id?:string;ivao_id?:string}}>(this.phpvmsApiBase+'/user');
    return {vatsim_id:data.data.vatsim_id,ivao_id:data.data.ivao_id};
  }

  async bootstrap(): Promise<BootstrapResponse> {
    try {
      const { data } = await this.rawRequest<BootstrapResponse>(`${this.acarsBase}/bootstrap`, {
        headers: {
          "X-ACARS-Version": clientVersion,
          "X-ACARS-Platform": "windows-x64",
        },
      });
      this.useLegacyPhpVms = false;
      return data;
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      // Fallback to standard phpVMS v7 /api/user if OpenSimAcarsServer module isn't deployed yet
      if (status === 404 || status === 405) {
        const { data } = await this.rawRequest<{
          data: {
            id: number;
            pilot_id?: number;
            ident?: string;
            name: string;
            rank?: { name?: string };
            avatar?: string | null;
          };
        }>(`${this.phpvmsApiBase}/user`);

        this.useLegacyPhpVms = true;
        const u = data.data;
        return {
          pilot: {
            id: u.id,
            pilot_id: u.ident ?? String(u.pilot_id ?? u.id),
            name: u.name,
            rank: u.rank?.name ?? null,
            avatar_url: u.avatar ?? null,
          },
          rules: { version: DEFAULT_FALLBACK_RULES.version, hash: "sha256:fallback" },
          airac: { cycle: "Unknown", pack_url: null, pack_sha256: null, pack_size_bytes: 0 },
          basemap: { version: "local", pmtiles_url: null, pmtiles_sha256: null },
          features: {
            discord_rpc_enabled: true,
            scenery_scanner_enabled: false,
            position_interval_sec: 15,
          },
        };
      }
      throw err;
    }
  }

  async getRules(): Promise<RuleManifest> {
    if (this.useLegacyPhpVms) {
      return DEFAULT_FALLBACK_RULES;
    }
    const { data } = await this.rawRequest<RuleManifest>(`${this.acarsBase}/rules`);
    return data;
  }

  async getActiveDispatch(): Promise<{ dispatch: ActiveDispatch | null; site_dispatch_url?: string }> {
    if (!this.useLegacyPhpVms) {
      const { data } = await this.rawRequest<{
        dispatch: ActiveDispatch | null;
        site_dispatch_url?: string;
      }>(`${this.acarsBase}/dispatch/active`);
      return data;
    }

    const { data } = await this.rawRequest<{ data: Array<Record<string, any>> }>(
      `${this.phpvmsApiBase}/user/bids`,
    );
    const bid = data.data?.[0];
    if (!bid || !bid.flight) {
      return { dispatch: null, site_dispatch_url: `${this.siteBase}/flights` };
    }

    const f = bid.flight;
    const ac = bid.aircraft;
    const callsign = f.callsign || `${f.airline?.icao ?? "JGO"}${f.flight_number ?? ""}`;

    return {
      dispatch: {
        bid_id: bid.id,
        flight_id: String(f.id),
        source: String(f.flight_type ?? "scheduled").toLowerCase(),
        flight_number: `${f.airline?.icao ?? "JGO"}${f.flight_number ?? ""}`,
        callsign,
        aircraft: ac
          ? {
              id: ac.id,
              icao: ac.icao ?? "",
              registration: ac.registration ?? "",
              name: ac.name ?? "",
            }
          : null,
        departure: {
          icao: f.dpt_airport_id,
          name: f.dpt_airport?.name ?? f.dpt_airport_id,
          lat: f.dpt_airport?.lat != null ? Number(f.dpt_airport.lat) : null,
          lon: f.dpt_airport?.lon != null ? Number(f.dpt_airport.lon) : null,
          elevation_ft: Number(f.dpt_airport?.elevation ?? 0),
        },
        arrival: {
          icao: f.arr_airport_id,
          name: f.arr_airport?.name ?? f.arr_airport_id,
          lat: f.arr_airport?.lat != null ? Number(f.arr_airport.lat) : null,
          lon: f.arr_airport?.lon != null ? Number(f.arr_airport.lon) : null,
          elevation_ft: Number(f.arr_airport?.elevation ?? 0),
        },
        alternate_icao: f.alt_airport_id ?? null,
        simbrief: {
          ofp_id: null,
          route: f.route ?? null,
          cruise_fl: f.level ? Number(f.level) : null,
          planned_flight_time_min: f.flight_time ? Number(f.flight_time) : null,
        },
        site_dispatch_url: `${this.siteBase}/flights/bids`,
      },
    };
  }

  async clearanceNav(icao:string,fix?:string):Promise<ClearanceNav> {
    const query=new URLSearchParams({icao});
    if(fix) query.set('fix',fix);
    const {data}=await this.rawRequest<ClearanceNav>(this.acarsBase+'/airac/clearance?'+query);
    if(data?.icao!==icao || !(fix ? Array.isArray(data.fixes) :
      [data.runways,data.sids,data.stars,data.approaches].every(Array.isArray))) {
      throw new Error('Invalid AIRAC response');
    }
    return data;
  }

  async getNearestStand(icao: string, lat: number, lon: number): Promise<StandInfo | null> {
    if (this.useLegacyPhpVms) return null;
    try {
      const qs = new URLSearchParams({
        icao,
        lat: String(lat),
        lon: String(lon),
      });
      const { data } = await this.rawRequest<{ stand: StandInfo | null }>(
        `${this.acarsBase}/stand?${qs.toString()}`,
      );
      return data.stand ?? null;
    } catch {
      return null;
    }
  }

  async syncScenery(scan: SceneryScanResult) {
    if (this.useLegacyPhpVms) {
      return { synced: false, airport_count: scan.airports.length };
    }
    const { data } = await this.rawRequest<{ synced: boolean; airport_count: number }>(
      `${this.acarsBase}/pilot/scenery`,
      { method: "POST", body: JSON.stringify(scan) },
    );
    return data;
  }

  async startFlight(dispatch: ActiveDispatch, rulesVersion: string) {
    if (this.useLegacyPhpVms) {
      const { data } = await this.rawRequest<{ data: { id: string } }>(
        `${this.phpvmsApiBase}/pireps/prefile`,
        {
          method: "POST",
          body: JSON.stringify({
            flight_number: dispatch.flight_number,
            dpt_airport_id: dispatch.departure.icao,
            arr_airport_id: dispatch.arrival.icao,
            aircraft_id: dispatch.aircraft?.id,
            route: dispatch.simbrief.route,
            source_name: "JGO ACARS",
          }),
        },
      );
      return { pirep_id: data.data.id };
    }

    const { data } = await this.rawRequest<{ pirep_id: string }>(`${this.acarsBase}/flights/start`, {
      method: "POST",
      body: JSON.stringify({
        flight_id: dispatch.flight_id,
        aircraft_id: dispatch.aircraft?.id ?? null,
        flight_number: dispatch.flight_number,
        dpt_airport_id: dispatch.departure.icao,
        arr_airport_id: dispatch.arrival.icao,
        alt_airport_id: dispatch.alternate_icao,
        route: dispatch.simbrief.route,
        cruise_fl: dispatch.simbrief.cruise_fl,
        rules_version: rulesVersion,
      }),
    });
    return data;
  }

  async sendPosition(pirepId: string, payload: PositionPayload) {
    if (this.useLegacyPhpVms) {
      await this.rawRequest(`${this.phpvmsApiBase}/pireps/${encodeURIComponent(pirepId)}/acars/position`, {
        method: "POST",
        body: JSON.stringify({
          positions: [
            {
              lat: payload.lat,
              lon: payload.lon,
              altitude: payload.altitude_msl_ft,
              gs: Math.round(payload.gs_kt),
              ias: Math.round(payload.ias_kt),
              vs: payload.vs_fpm,
              heading: Math.round(payload.heading_true),
              fuel: payload.fuel_kg,
              distance: payload.distance_flown_nm,
              sim_time: payload.timestamp,
            },
          ],
        }),
      });
      return;
    }

    await this.rawRequest(`${this.acarsBase}/flights/${encodeURIComponent(pirepId)}/position`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async finishFlight(pirepId: string, payload: Record<string, unknown>, progress?:(value:string)=>void): Promise<FlightFinishResponse> {
    if (this.useLegacyPhpVms) {
      const summary = (payload.summary as Record<string, number>) ?? {};
      const landing = (payload.landing_metrics as Record<string, number>) ?? {};
      const {data:response}=await this.rawRequest<{data?:{id:string;state:number;score?:number}}>(`${this.phpvmsApiBase}/pireps/${encodeURIComponent(pirepId)}/file`, {
        method: "POST",
        body: JSON.stringify({
          flight_time: Math.round((summary.flight_time_sec ?? 0) / 60),
          fuel_used: summary.fuel_used_kg ?? 0,
          distance: summary.distance_nm ?? 0,
          landing_rate: landing.touchdown_vs_fpm ?? null,
        }),
      });
      const filed=response?.data;
      if(!filed||filed.id!==pirepId||![1,2,6].includes(Number(filed.state)))
        throw Error("The standard phpVMS response did not confirm filing. Check the logbook before retrying.");
      return {
        pirep_id: pirepId,
        state: Number(filed.state),
        score: typeof filed.score==="number"?filed.score:null,
        summary_only:true,
        trace_stored: false,
        debrief_url: `${this.siteBase}/pireps/${pirepId}`,
      };
    }

    const traces=payload.phase_traces as Record<string,unknown>|undefined;
    let staged=false;
    if(traces && crypto.subtle){
      const url=this.acarsBase+"/flights/"+encodeURIComponent(pirepId)+"/recordings";
      type Manifest={parts?:Record<string,string>;filed?:boolean;digest?:string};
      const post=async(body:unknown)=>(await this.rawRequest<Manifest>(url,{method:"POST",body:JSON.stringify(body)})).data;
      let manifest:Manifest|undefined;
      try{manifest=await post({})}
      catch(e){if(![404,405].includes((e as {status:number}).status))throw e}
      if(manifest?.parts){
        const header={...traces},parts:Record<string,string>={};
        for(const name of ["departure","whole_flight","approach_landing","lvar_events"]){
          if(traces[name]==null)continue;
          const data=JSON.stringify(traces[name]);
          const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data));
          const digest=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
          const label=name.replaceAll("_"," ");
          if(manifest.parts[name]!==digest){
            progress?.("Uploading "+label);
            try{
              const saved=await post({name,data,digest});
              if(saved.digest!==digest)throw Error("Missing recording acknowledgement.");
            }catch(error){progress?.("Retry needed · "+label);throw error}
          }
          parts[name]=digest;
          delete header[name];
        }
        staged=Object.keys(parts).length>0;
        if(staged)payload={...payload,phase_traces:header,staged_parts:parts};
      }
    }
    progress?.("Verifying airline receipt");
    const { data } = await this.rawRequest<FlightFinishResponse>(
      `${this.acarsBase}/flights/${encodeURIComponent(pirepId)}/finish`,
      { method: "POST", body: JSON.stringify(payload) },
    );
    if(staged&&!data.recording_counts)throw Error("Missing recording counts. Local copy retained.");
    return data;
  }

  async cancelFlight(pirepId: string) {
    if (this.useLegacyPhpVms) {
      await this.rawRequest(`${this.phpvmsApiBase}/pireps/${encodeURIComponent(pirepId)}/cancel`, {
        method: "PUT",
      });
      return;
    }

    await this.rawRequest(`${this.acarsBase}/flights/${encodeURIComponent(pirepId)}/cancel`, {
      method: "POST",
    });
  }
}

export class DemoApiAdapter implements BackendAdapter {
  async bootstrap(): Promise<BootstrapResponse> {
    return {
      pilot: {
        id: 1,
        pilot_id: "JGO001",
        name: "Demo Captain",
        rank: "Senior Captain",
        avatar_url: null,
      },
      rules: { version: "2026.12.01-1", hash: "sha256:demo" },
      airac: { cycle: "2612", pack_url: null, pack_sha256: null, pack_size_bytes: 0 },
      basemap: { version: "2026.11", pmtiles_url: null, pmtiles_sha256: null },
      features: {
        discord_rpc_enabled: true,
        scenery_scanner_enabled: true,
        position_interval_sec: 15,
      },
    };
  }

  async getRules(): Promise<RuleManifest> {
    return {
      version: "2026.12.01-1",
      base_score: 100,
      rules: [
        {
          id: "max_speed_below_10k",
          name: "250 kt below 10,000 ft",
          enabled: true,
          phases: ["climb", "descent", "approach"],
          condition: {
            all: [
              { metric: "altitude_msl_ft", op: "lt", value: 10000 },
              { metric: "ias_kt", op: "gt", value: 260 },
            ],
          },
          min_duration_sec: 0,
          cooldown_sec: 30,
          severity: "penalty",
          points: -5,
        },
        {
          id: "landing_lights_below_10k",
          name: "Landing lights required below 10,000 ft",
          enabled: true,
          phases: ["takeoff", "climb", "approach", "landing"],
          condition: {
            all: [
              { metric: "altitude_msl_ft", op: "lt", value: 10000 },
              { metric: "landing_lights_on", op: "eq", value: false },
            ],
          },
          min_duration_sec: 0,
          cooldown_sec: 60,
          severity: "warning",
          points: -2,
        },
      ],
    };
  }

  async getActiveDispatch() {
    return {
      dispatch: {
        bid_id: 1084,
        flight_id: "demo-flight-1",
        source: "scheduled",
        flight_number: "JGO412",
        callsign: "JGO412",
        aircraft: {
          id: 12,
          icao: "A320",
          registration: "CS-JGA",
          name: "Airbus A320-214",
        },
        departure: {
          icao: "LPPT",
          name: "Humberto Delgado",
          lat: 38.7813,
          lon: -9.1359,
          elevation_ft: 374,
        },
        arrival: {
          icao: "LPPR",
          name: "Francisco Sa Carneiro",
          lat: 41.2481,
          lon: -8.6814,
          elevation_ft: 228,
          // Synthetic geometry solely for exercising the demo approach view.
          runways:[{ident:"DEMO",lat:41.232,lon:-8.6814,end_lat:41.26,end_lon:-8.6814}],
        },
        alternate_icao: "LPFR",
        alternate: {icao:"LPFR",lat:37.0144,lon:-7.9659},
        simbrief: {
          ofp_id: "demo-ofp",
          arrival_rwy:"DEMO",
          route: "Demo route — synthetic waypoints, not published navigation",
          sid: "DEMO-SID",
          star: "DEMO-STAR",
          waypoints: [
            {ident:"DEMO-D1",lat:38.82,lon:-9.12,altitude_ft:1500,via:"DEMO-SID",is_sid_star:true},
            {ident:"DEMO-D2",lat:39.25,lon:-9.02,altitude_ft:6500,via:"DEMO-SID",is_sid_star:true},
            {ident:"DEMO-E1",lat:39.95,lon:-8.88,altitude_ft:28000,via:"DEMO"},
            {ident:"DEMO-A1",lat:40.75,lon:-8.76,altitude_ft:11000,via:"DEMO-STAR",is_sid_star:true},
            {ident:"DEMO-A2",lat:41.18,lon:-8.69,altitude_ft:1100,via:"DEMO-STAR",is_sid_star:true}
          ],
          cruise_fl: 280,
          planned_flight_time_min: 48,
        },
        site_dispatch_url: "https://www.jetsgoportugal.pt/flights/bids",
      },
    };
  }

  async getNearestStand(icao: string): Promise<StandInfo | null> {
    return {
      icao,
      name: "Stand 108",
      distance_m: 8.2,
      lat: 38.7813,
      lon: -9.1359,
      source: "AiracManager (Demo)",
    };
  }

  async syncScenery(scan: SceneryScanResult) {
    return { synced: true, airport_count: scan.airports.length };
  }

  async startFlight() {
    return { pirep_id: "demo-"+crypto.randomUUID() };
  }

  async sendPosition() {
    return;
  }

  async finishFlight(pirepId: string, payload: Record<string, unknown>): Promise<FlightFinishResponse> {
    const events = (payload.rule_events as Array<{ points: number }>) ?? [];
    const score = Math.max(
      0,
      Math.min(100, 100 + events.reduce((acc, e) => acc + (e.points ?? 0), 0)),
    );
    return {
      pirep_id: pirepId,
      state: 1,
      score,
      trace_stored: true,
      debrief_url: "",
    };
  }

  async cancelFlight() {
    return;
  }
}
