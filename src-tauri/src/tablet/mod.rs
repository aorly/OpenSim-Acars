use rustls::{ServerConfig, ServerConnection, StreamOwned};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::AtomicUsize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::{Duration, Instant};

const TABLET_HTML: &str = include_str!("tablet_efb.html");

#[derive(Debug, Clone, Serialize)]
pub struct TabletServerInfo {
    pub running: bool,
    pub fingerprint: String,
    pub devices: Vec<(String, bool)>,
    pub port: u16,
    pub lan_url: String,
    pub local_url: String,
}

fn device_id(key: &str) -> String {
    hex::encode(Sha256::digest(key.as_bytes()))[..12].to_string()
}
fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| "Random generator unavailable.")?;
    Ok(hex::encode(bytes))
}
#[derive(Default)]
struct Pairing {
    #[cfg(test)]
    cert: Vec<u8>,
    invitation: String,
    edit: bool,
    expires: Option<Instant>,
    devices: std::collections::HashMap<String, bool>,
    fingerprint: String,
}
impl Pairing {
    fn issue(&mut self, edit: bool) -> Result<(), String> {
        self.invitation = random_token()?;
        self.edit = edit;
        self.expires = Some(Instant::now() + Duration::from_secs(300));
        Ok(())
    }
    fn redeem(&mut self, code: &str) -> Option<String> {
        if self.invitation.is_empty()
            || self.invitation != code
            || !self.expires.is_some_and(|t| Instant::now() < t)
            || self.devices.len() >= 16
        {
            return None;
        }
        let key = random_token().ok()?;
        self.devices.insert(key.clone(), self.edit);
        self.invitation.clear();
        Some(key)
    }
}
struct TimedSocket {
    socket: TcpStream,
    deadline: Instant,
}
impl TimedSocket {
    fn timeout(&self) -> std::io::Result<Duration> {
        self.deadline
            .checked_duration_since(Instant::now())
            .filter(|t| !t.is_zero())
            .map(|t| t.min(Duration::from_secs(3)))
            .ok_or(std::io::ErrorKind::TimedOut.into())
    }
}
impl Read for TimedSocket {
    fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> {
        self.socket.set_read_timeout(Some(self.timeout()?))?;
        self.socket.read(b)
    }
}
impl Write for TimedSocket {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        self.socket.set_write_timeout(Some(self.timeout()?))?;
        self.socket.write(b)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        self.socket.flush()
    }
}
pub struct TabletServerManager {
    running: Arc<AtomicBool>,
    port: Mutex<u16>,
    epoch: Arc<AtomicUsize>,
    pairing: Arc<Mutex<Pairing>>,
    state_json: Arc<Mutex<String>>,
    clearance: Arc<Mutex<ClearanceRoom>>,
    ground_json: Arc<Mutex<String>>,
}

impl Default for TabletServerManager {
    fn default() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            epoch: Default::default(),
            pairing: Default::default(),
            port: Mutex::new(17890),
            state_json: Arc::new(Mutex::new("{}".to_string())),
            clearance: Default::default(),
            ground_json: Arc::new(Mutex::new("{}".to_string())),
        }
    }
}

impl TabletServerManager {
    pub fn info(&self) -> TabletServerInfo {
        let port = *self.port.lock().unwrap();
        let ip = detect_lan_ip().unwrap_or_else(|| "127.0.0.1".to_string());
        let pairing = self.pairing.lock().unwrap();
        TabletServerInfo {
            fingerprint: pairing.fingerprint.clone(),
            devices: pairing
                .devices
                .iter()
                .map(|(key, edit)| (device_id(key), *edit))
                .collect(),
            running: self.running.load(Ordering::Relaxed),
            port,
            lan_url: format!("https://{}:{}/#pair={}", ip, port, pairing.invitation),
            local_url: format!("https://127.0.0.1:{}/#pair={}", port, pairing.invitation),
        }
    }

    pub fn invite(&self, edit: bool) -> Result<TabletServerInfo, String> {
        if !self.running.load(Ordering::Acquire) {
            return Err("Start the tablet server first.".into());
        }
        self.pairing
            .lock()
            .map_err(|_| "Pairing unavailable.")?
            .issue(edit)?;
        Ok(self.info())
    }

    pub fn revoke(&self, id: &str) -> TabletServerInfo {
        self.pairing
            .lock()
            .unwrap()
            .devices
            .retain(|key, _| device_id(key) != id);
        self.info()
    }
    pub fn exchange(&self, token: String, fields: Fields) -> Result<Fields, String> {
        let mut room = self
            .clearance
            .lock()
            .map_err(|_| "Clearance sync unavailable")?;
        if room.token != token {
            room.fields.clear();
            room.token = token;
        }
        room.merge(fields)
    }

    pub fn push_state(&self, json: String) {
        if !self.running.load(Ordering::Acquire) {
            return;
        }
        if let Ok(mut guard) = self.state_json.lock() {
            *guard = json;
        }
    }

    pub fn push_ground(&self, json: String) {
        if !self.running.load(Ordering::Acquire) {
            return;
        }
        if let Ok(mut guard) = self.ground_json.lock() {
            *guard = json;
        }
    }

    pub fn start(&self, preferred_port: Option<u16>) -> Result<TabletServerInfo, String> {
        if self.running.load(Ordering::Relaxed) {
            return Ok(self.info());
        }

        let start_port = preferred_port.unwrap_or(17890);
        let mut bound: Option<(TcpListener, u16)> = None;
        for candidate in start_port..start_port.saturating_add(10) {
            if let Ok(listener) = TcpListener::bind(("0.0.0.0", candidate)) {
                let _ = listener.set_nonblocking(true);
                bound = Some((listener, candidate));
                break;
            }
        }

        let (listener, actual_port) =
            bound.ok_or_else(|| format!("Could not bind tablet EFB port {}", start_port))?;

        let identity = rcgen::generate_simple_self_signed(vec![
            "localhost".to_string(),
            "127.0.0.1".to_string(),
            detect_lan_ip().unwrap_or_else(|| "127.0.0.1".into()),
        ])
        .map_err(|_| "Could not create tablet certificate.")?;
        let cert = identity.cert.der().clone();
        let fingerprint = hex::encode_upper(Sha256::digest(cert.as_ref()));
        #[cfg(test)]
        let certificate = cert.to_vec();
        let tls =
            ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
                .with_safe_default_protocol_versions()
                .map_err(|_| "TLS unavailable.")?
                .with_no_client_auth()
                .with_single_cert(
                    vec![cert],
                    rustls::pki_types::PrivatePkcs8KeyDer::from(identity.key_pair.serialize_der())
                        .into(),
                )
                .map_err(|_| "TLS certificate unavailable.")?;
        let tls = Arc::new(tls);
        *self.clearance.lock().unwrap() = ClearanceRoom::default();
        *self.state_json.lock().unwrap() = "{}".into();
        *self.ground_json.lock().unwrap() = "{}".into();
        {
            let mut pairing = self.pairing.lock().unwrap();
            *pairing = Pairing::default();
            pairing.fingerprint = fingerprint;
            #[cfg(test)]
            {
                pairing.cert = certificate;
            }
            pairing.issue(false)?;
        }
        let pairing = self.pairing.clone();
        let epoch = self.epoch.clone();
        let generation = epoch.fetch_add(1, Ordering::AcqRel) + 1;
        let active = Arc::new(AtomicUsize::new(0));
        *self.port.lock().unwrap() = actual_port;
        self.running.store(true, Ordering::Relaxed);

        let running = Arc::clone(&self.running);
        let state_json = Arc::clone(&self.state_json);
        let ground_json = Arc::clone(&self.ground_json);

        let clearance = Arc::clone(&self.clearance);
        thread::spawn(move || {
            while running.load(Ordering::Acquire) && generation == epoch.load(Ordering::Acquire) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        if stream.set_nonblocking(false).is_err() {
                            continue;
                        }
                        let state_ref = Arc::clone(&state_json);
                        let ground_ref = Arc::clone(&ground_json);
                        if active.load(Ordering::Acquire) >= 16 {
                            continue;
                        }
                        active.fetch_add(1, Ordering::AcqRel);
                        let count = active.clone();
                        let credentials = pairing.clone();
                        let tls = tls.clone();
                        let room = Arc::clone(&clearance);
                        thread::spawn(move || {
                            if let Ok(conn) = ServerConnection::new(tls) {
                                let mut secure = StreamOwned::new(
                                    conn,
                                    TimedSocket {
                                        socket: stream,
                                        deadline: Instant::now() + Duration::from_secs(15),
                                    },
                                );
                                handle_connection(
                                    &mut secure,
                                    &state_ref,
                                    &ground_ref,
                                    &room,
                                    &credentials,
                                );
                                secure.conn.send_close_notify();
                                let _ = secure.flush();
                            }
                            count.fetch_sub(1, Ordering::AcqRel);
                        });
                    }
                    Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(40));
                    }
                    Err(_) => {
                        thread::sleep(Duration::from_millis(100));
                    }
                }
            }
        });

        Ok(self.info())
    }

    pub fn stop(&self) -> TabletServerInfo {
        self.running.store(false, Ordering::Relaxed);
        self.epoch.fetch_add(1, Ordering::AcqRel);
        *self.pairing.lock().unwrap() = Pairing::default();
        *self.clearance.lock().unwrap() = ClearanceRoom::default();
        *self.state_json.lock().unwrap() = "{}".into();
        *self.ground_json.lock().unwrap() = "{}".into();
        self.info()
    }
}

fn handle_connection<S: Read + Write>(
    mut stream: &mut S,
    state_json: &Mutex<String>,
    ground_json: &Mutex<String>,
    room: &Mutex<ClearanceRoom>,
    pairing: &Mutex<Pairing>,
) {
    let mut buf = Vec::new();
    let mut part = [0u8; 4096];
    while !buf.windows(4).any(|w| w == b"\r\n\r\n") {
        let n = match stream.read(&mut part) {
            Ok(n) if n > 0 => n,
            _ => return,
        };
        buf.extend_from_slice(&part[..n]);
        if buf.len() > 12288 {
            return;
        }
    }
    let n = buf.len();
    let req = String::from_utf8_lossy(&buf[..n]);
    let first_line = req.lines().next().unwrap_or("");
    let path = first_line
        .split_whitespace()
        .nth(1)
        .unwrap_or("/")
        .split('?')
        .next()
        .unwrap_or("/");

    let header = |key: &str| {
        req.split("\r\n\r\n")
            .next()?
            .lines()
            .skip(1)
            .filter_map(|l| l.split_once(':'))
            .find(|(k, _)| k.eq_ignore_ascii_case(key))
            .map(|(_, v)| v.trim())
    };
    if path == "/api/pair" {
        let same = header("host").map(|host| format!("https://{host}"));
        let session = if first_line.starts_with("POST ")
            && same.is_some()
            && same.as_deref() == header("origin")
        {
            header("x-pair-code").and_then(|code| pairing.lock().ok()?.redeem(code))
        } else {
            None
        };
        if let Some(key) = session {
            let _=write!(stream,"HTTP/1.1 204 No Content\r\nSet-Cookie: __Host-efb={key}; Secure; HttpOnly; SameSite=Strict; Path=/\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
            let _ = stream.flush();
        } else {
            write_response(
                stream,
                "403 Forbidden",
                "text/plain",
                b"Request a new invitation on the PC.",
            );
        }
        return;
    }
    let mut can_edit = false;
    if path.starts_with("/api/") {
        let cookie = header("cookie").and_then(|v| {
            v.split(';')
                .map(str::trim)
                .find_map(|p| p.strip_prefix("__Host-efb="))
        });
        let permission = cookie.and_then(|key| pairing.lock().ok()?.devices.get(key).copied());
        can_edit = permission == Some(true);
        if permission.is_none() {
            write_response(
                stream,
                "403 Forbidden",
                "text/plain",
                b"Pair from desktop settings.",
            );
            return;
        }
    }
    if path == "/api/clearance" {
        let response = tablet_exchange(&mut stream, &buf[..n], room, can_edit);
        match response {
            Ok(data) => write_response(&mut stream, "200 OK", "application/json", &data),
            Err(()) => write_response(
                &mut stream,
                "400 Bad Request",
                "text/plain",
                b"Clearance sync unavailable",
            ),
        }
        return;
    }
    match path {
        "/" | "/index.html" => {
            write_response(
                &mut stream,
                "200 OK",
                "text/html; charset=utf-8",
                TABLET_HTML.as_bytes(),
            );
        }
        "/tablet.js" => write_response(
            &mut stream,
            "200 OK",
            "text/javascript; charset=utf-8",
            include_bytes!(concat!(env!("OUT_DIR"), "/tablet/tablet.js")),
        ),
        "/tablet.css" => write_response(
            &mut stream,
            "200 OK",
            "text/css; charset=utf-8",
            include_bytes!(concat!(env!("OUT_DIR"), "/tablet/tablet.css")),
        ),
        "/map-worker.js" => write_response(
            &mut stream,
            "200 OK",
            "text/javascript; charset=utf-8",
            include_bytes!(concat!(env!("OUT_DIR"), "/tablet/map-worker.js")),
        ),
        "/api/state" | "/api/ground" => {
            let source = if path == "/api/state" {
                state_json
            } else {
                ground_json
            };
            let body = source
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "{}".to_string());
            if path == "/api/state" {
                if let Ok(mut snapshot) = serde_json::from_str::<serde_json::Value>(&body) {
                    if let Some(obj) = snapshot.as_object_mut() {
                        obj.insert("clearanceEditing".into(), can_edit.into());
                    }
                    write_response(
                        stream,
                        "200 OK",
                        "application/json",
                        snapshot.to_string().as_bytes(),
                    );
                    return;
                }
            }
            write_response(
                &mut stream,
                "200 OK",
                "application/json; charset=utf-8",
                body.as_bytes(),
            );
        }
        "/api/health" => {
            write_response(
                &mut stream,
                "200 OK",
                "application/json; charset=utf-8",
                br#"{"ok":true}"#,
            );
        }
        _ => {
            write_response(
                &mut stream,
                "404 Not Found",
                "text/plain; charset=utf-8",
                b"Not Found",
            );
        }
    }
}

fn write_response(stream: &mut impl Write, status: &str, content_type: &str, body: &[u8]) {
    let header = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
        status,
        content_type,
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn detect_lan_ip() -> Option<String> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    let addr = socket.local_addr().ok()?;
    Some(addr.ip().to_string())
}

pub type Fields = std::collections::BTreeMap<String, (u64, String, String)>;
#[derive(Default)]
struct ClearanceRoom {
    token: String,
    fields: Fields,
}
impl ClearanceRoom {
    fn merge(&mut self, fields: Fields) -> Result<Fields, String> {
        let stages = [
            "departure",
            "taxiOut",
            "enroute",
            "arrival",
            "missed",
            "taxiIn",
            "legacy",
        ];
        let keys = [
            "taxiOrigin",
            "taxiDetail",
            "approach",
            "direct",
            "instruction",
            "altitude",
            "altitudeUnit",
            "heading",
            "speed",
            "squawk",
            "frequency",
            "runway",
            "notes",
            "holdShort",
        ];
        if fields.len() > 100
            || fields.iter().any(|(key, (time, id, value))| {
                !key.split_once('.')
                    .is_some_and(|(s, k)| stages.contains(&s) && keys.contains(&k))
                    || id.len() > 64
                    || value.len() > 10000
                    || *time > chrono::Utc::now().timestamp_millis() as u64 + 300000
            })
        {
            return Err("Invalid clearance update".into());
        }
        for (k, v) in fields {
            if self
                .fields
                .get(&k)
                .is_none_or(|old| (&v.0, &v.1) > (&old.0, &old.1))
            {
                self.fields.insert(k, v);
            }
        }
        Ok(self.fields.clone())
    }
}
#[derive(serde::Deserialize)]
struct Exchange {
    token: String,
    fields: Fields,
}
fn tablet_exchange(
    stream: &mut impl Read,
    first: &[u8],
    room: &Mutex<ClearanceRoom>,
    can_edit: bool,
) -> Result<Vec<u8>, ()> {
    let mut bytes = first.to_vec();
    let mut chunk = [0; 4096];
    let offset = loop {
        if let Some(i) = bytes.windows(4).position(|w| w == b"\r\n\r\n") {
            break i + 4;
        }
        if bytes.len() > 8192 {
            return Err(());
        }
        let n = stream.read(&mut chunk).map_err(|_| ())?;
        if n == 0 {
            return Err(());
        }
        bytes.extend_from_slice(&chunk[..n]);
    };
    let head = std::str::from_utf8(&bytes[..offset]).map_err(|_| ())?;
    if !head.starts_with("POST /api/clearance HTTP/1.") {
        return Err(());
    }
    let header = |key: &str| {
        head.lines()
            .filter_map(|line| line.split_once(':'))
            .find(|(k, _)| k.eq_ignore_ascii_case(key))
            .map(|(_, v)| v.trim())
    };
    if header("content-type") != Some("application/json")
        || header("origin") != Some(format!("https://{}", header("host").ok_or(())?).as_str())
    {
        return Err(());
    }
    let len: usize = header("content-length")
        .ok_or(())?
        .parse()
        .map_err(|_| ())?;
    if len > 182000 {
        return Err(());
    }
    while bytes.len() < offset + len {
        let n = stream.read(&mut chunk).map_err(|_| ())?;
        if n == 0 {
            return Err(());
        }
        bytes.extend_from_slice(&chunk[..n]);
    }
    let body: Exchange = serde_json::from_slice(&bytes[offset..offset + len]).map_err(|_| ())?;
    if !can_edit && !body.fields.is_empty() {
        return Err(());
    }
    let mut room = room.lock().map_err(|_| ())?;
    if room.token.is_empty() || body.token != room.token {
        return Err(());
    }
    serde_json::to_vec(&room.merge(body.fields).map_err(|_| ())?).map_err(|_| ())
}

#[cfg(test)]
mod clearance_tests {
    use super::*;
    use std::io::Read;
    #[test]
    fn loopback_tls_requires_pairing_and_matches_displayed_fingerprint() {
        let manager = TabletServerManager::default();
        let info = manager.start(Some(19780)).unwrap();
        let cert = manager.pairing.lock().unwrap().cert.clone();
        assert_eq!(hex::encode_upper(Sha256::digest(&cert)), info.fingerprint);
        let mut roots = rustls::RootCertStore::empty();
        roots.add(cert.into()).unwrap();
        let config = rustls::ClientConfig::builder_with_provider(Arc::new(
            rustls::crypto::ring::default_provider(),
        ))
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_root_certificates(roots)
        .with_no_client_auth();
        let client =
            rustls::ClientConnection::new(Arc::new(config), "localhost".try_into().unwrap())
                .unwrap();
        let mut request = StreamOwned::new(
            client,
            TcpStream::connect(("127.0.0.1", info.port)).unwrap(),
        );
        request
            .write_all(b"GET /api/state HTTP/1.1\r\nHost: localhost\r\n\r\n")
            .unwrap();
        let mut response = String::new();
        request.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 403"));
        manager.stop();
    }
    #[test]
    fn tablet_edits_sync_with_desktop_and_old_tokens_expire() {
        let manager = TabletServerManager::default();
        let stamp = |t, txt: &str| (t, "desktop".to_owned(), txt.to_owned());
        manager
            .exchange(
                "test-pair".into(),
                Fields::from([("taxiOut.runway".into(), stamp(10, "27"))]),
            )
            .unwrap();
        struct Wire {
            incoming: std::io::Cursor<Vec<u8>>,
            reply: Vec<u8>,
        }
        impl Read for Wire {
            fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
                self.incoming.read(out)
            }
        }
        impl Write for Wire {
            fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
                self.reply.extend_from_slice(b);
                Ok(b.len())
            }
            fn flush(&mut self) -> std::io::Result<()> {
                Ok(())
            }
        }
        let request = |raw: String| {
            let mut wire = Wire {
                incoming: std::io::Cursor::new(raw.into_bytes()),
                reply: vec![],
            };
            handle_connection(
                &mut wire,
                &manager.state_json,
                &manager.ground_json,
                &manager.clearance,
                &manager.pairing,
            );
            String::from_utf8(wire.reply).unwrap()
        };
        let get = |cookie: &str| {
            request(format!(
                "GET /api/state HTTP/1.1\r\nHost: efb\r\nCookie: __Host-efb={cookie}\r\n\r\n"
            ))
        };
        assert!(get("").contains("403 Forbidden"));
        let pair = |edit: bool| {
            let code = {
                let mut p = manager.pairing.lock().unwrap();
                p.issue(edit).unwrap();
                p.invitation.clone()
            };
            let msg=format!("POST /api/pair HTTP/1.1\r\nHost: efb\r\nOrigin: https://efb\r\nX-Pair-Code: {code}\r\n\r\n");
            let res = request(msg.clone());
            assert!(res.contains("204 No Content"));
            assert!(request(msg).contains("403 Forbidden"));
            res.split("__Host-efb=")
                .nth(1)
                .unwrap()
                .split(';')
                .next()
                .unwrap()
                .to_string()
        };
        let viewer = pair(false);
        assert!(get(&viewer).contains("200 OK"));
        let editor = pair(true);
        let write = |cookie: &str| {
            let body =
                r#"{"token":"test-pair","fields":{"taxiOut.instruction":[12,"ipad","A B"]}}"#;
            request(format!("POST /api/clearance HTTP/1.1\r\nHost: efb\r\nOrigin: https://efb\r\nCookie: __Host-efb={cookie}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",body.len()))
        };
        assert!(write(&viewer).contains("400 Bad Request"));
        assert!(write(&editor).contains("200 OK"));
        assert_eq!(
            manager.exchange("test-pair".into(), Fields::new()).unwrap()["taxiOut.instruction"].2,
            "A B"
        );
        manager.revoke(&device_id(&editor));
        assert!(get(&editor).contains("403 Forbidden"));
        manager.stop();
        assert!(get(&viewer).contains("403 Forbidden"));
        assert!(manager.clearance.lock().unwrap().fields.is_empty());
    }
}
