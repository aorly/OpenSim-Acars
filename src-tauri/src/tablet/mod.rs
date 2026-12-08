use serde::Serialize;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::Duration;

const TABLET_HTML: &str = include_str!("tablet_efb.html");

#[derive(Debug, Clone, Serialize)]
pub struct TabletServerInfo {
    pub running: bool,
    pub port: u16,
    pub lan_url: String,
    pub local_url: String,
}

pub struct TabletServerManager {
    running: Arc<AtomicBool>,
    port: Mutex<u16>,
    state_json: Arc<Mutex<String>>,
    ground_json: Arc<Mutex<String>>,
}

impl Default for TabletServerManager {
    fn default() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            port: Mutex::new(17890),
            state_json: Arc::new(Mutex::new("{}".to_string())),
            ground_json: Arc::new(Mutex::new("{}".to_string())),
        }
    }
}

impl TabletServerManager {
    pub fn info(&self) -> TabletServerInfo {
        let port = *self.port.lock().unwrap();
        let ip = detect_lan_ip().unwrap_or_else(|| "127.0.0.1".to_string());
        TabletServerInfo {
            running: self.running.load(Ordering::Relaxed),
            port,
            lan_url: format!("http://{}:{}", ip, port),
            local_url: format!("http://127.0.0.1:{}", port),
        }
    }

    pub fn push_state(&self, json: String) {
        if let Ok(mut guard) = self.state_json.lock() {
            *guard = json;
        }
    }

    pub fn push_ground(&self, json: String) {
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

        *self.port.lock().unwrap() = actual_port;
        self.running.store(true, Ordering::Relaxed);

        let running = Arc::clone(&self.running);
        let state_json = Arc::clone(&self.state_json);
        let ground_json = Arc::clone(&self.ground_json);

        thread::spawn(move || {
            while running.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let state_ref = Arc::clone(&state_json);
                        let ground_ref = Arc::clone(&ground_json);
                        thread::spawn(move || {
                            handle_connection(stream, &state_ref, &ground_ref);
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
        self.push_ground("{}".to_string());
        self.info()
    }
}

fn handle_connection(mut stream: TcpStream, state_json: &Mutex<String>, ground_json: &Mutex<String>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));

    let mut buf = [0u8; 4096];
    let n = match stream.read(&mut buf) {
        Ok(n) if n > 0 => n,
        _ => return,
    };

    let req = String::from_utf8_lossy(&buf[..n]);
    let first_line = req.lines().next().unwrap_or("");
    let path = first_line
        .split_whitespace()
        .nth(1)
        .unwrap_or("/")
        .split('?')
        .next()
        .unwrap_or("/");

    match path {
        "/" | "/index.html" => {
            write_response(&mut stream, "200 OK", "text/html; charset=utf-8", TABLET_HTML.as_bytes());
        }
        "/tablet.js" => write_response(&mut stream, "200 OK", "text/javascript; charset=utf-8",
            include_bytes!(concat!(env!("OUT_DIR"), "/tablet/tablet.js"))),
        "/tablet.css" => write_response(&mut stream, "200 OK", "text/css; charset=utf-8",
            include_bytes!(concat!(env!("OUT_DIR"), "/tablet/tablet.css"))),
        "/map-worker.js" => write_response(&mut stream, "200 OK", "text/javascript; charset=utf-8",
            include_bytes!(concat!(env!("OUT_DIR"), "/tablet/map-worker.js"))),
        "/api/state" | "/api/ground" => {
            let source = if path == "/api/state" { state_json } else { ground_json };
            let body = source
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "{}".to_string());
            write_response(&mut stream, "200 OK", "application/json; charset=utf-8", body.as_bytes());
        }
        "/api/health" => {
            write_response(&mut stream, "200 OK", "application/json; charset=utf-8", br#"{"ok":true}"#);
        }
        _ => {
            write_response(&mut stream, "404 Not Found", "text/plain; charset=utf-8", b"Not Found");
        }
    }
}

fn write_response(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) {
    let header = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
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
