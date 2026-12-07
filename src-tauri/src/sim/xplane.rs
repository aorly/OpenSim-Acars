use std::net::UdpSocket;
use std::time::Duration;

use super::{SimProvider, SimSnapshot};

/// Native X-Plane 11/12 UDP DATA packet receiver (no third-party plugin required).
/// Pilots enable UDP data output to 127.0.0.1:49003 in X-Plane Settings -> Data Output.
pub struct XPlaneUdpProvider {
    socket: Option<UdpSocket>,
    last: SimSnapshot,
}

impl XPlaneUdpProvider {
    pub fn new(bind_addr: &str) -> Self {
        let socket = UdpSocket::bind(bind_addr).ok();
        if let Some(ref s) = socket {
            let _ = s.set_nonblocking(true);
            let _ = s.set_read_timeout(Some(Duration::from_millis(50)));
        }

        Self {
            socket,
            last: SimSnapshot {
                simulator: "xplane (udp)".to_string(),
                ..SimSnapshot::default()
            },
        }
    }

    fn parse_data_packet(last: &mut SimSnapshot, buf: &[u8]) {
        if buf.len() < 5 || &buf[0..4] != b"DATA" {
            return;
        }
        last.connected = true;
        let mut offset = 5;
        while offset + 36 <= buf.len() {
            let index = i32::from_le_bytes([
                buf[offset],
                buf[offset + 1],
                buf[offset + 2],
                buf[offset + 3],
            ]);
            let mut vals = [0.0f32; 8];
            for (i, slot) in vals.iter_mut().enumerate() {
                let start = offset + 4 + i * 4;
                *slot = f32::from_le_bytes([
                    buf[start],
                    buf[start + 1],
                    buf[start + 2],
                    buf[start + 3],
                ]);
            }

            match index {
                // Index 3: Speeds (Vind kias, Vtrue ktas, Vtrue gnd)
                3 => {
                    last.ias_kt = vals[0] as f64;
                    last.gs_kt = vals[3] as f64;
                }
                // Index 4: Mach, VVI (fpm), G-load normal
                4 => {
                    last.vs_fpm = vals[2] as f64;
                    if vals[4].is_finite() && vals[4] > 0.0 {
                        last.g_force = vals[4] as f64;
                    }
                }
                // Index 17: Pitch, Roll, Heading true
                17 => {
                    last.pitch_deg = vals[0] as f64;
                    last.bank_deg = vals[1] as f64;
                    last.heading_true = vals[2] as f64;
                    last.heading_magnetic = if vals[3].is_finite() && vals[3]>=0.0 && vals[3]<=360.0 {Some(vals[3] as f64)} else {None};
                }
                // Index 20: Lat, Lon, Alt MSL (ft), Alt AGL (ft)
                20 => {
                    last.lat = vals[0] as f64;
                    last.lon = vals[1] as f64;
                    last.altitude_msl_ft = vals[2] as f64;
                    last.altitude_agl_ft = vals[3] as f64;
                    last.on_ground = last.altitude_agl_ft < 12.0;
                }
                // Index 63: Fuel weight (lbs -> kg)
                63 => {
                    let lbs: f64 = vals.iter().filter(|v| v.is_finite() && **v > 0.0).map(|v| *v as f64).sum();
                    last.fuel_kg = lbs * 0.45359237;
                }
                _ => {}
            }

            offset += 36;
        }
    }
}

impl SimProvider for XPlaneUdpProvider {
    fn name(&self) -> &'static str {
        "xplane (udp)"
    }

    fn read_snapshot(&mut self) -> SimSnapshot {
        let mut buf = [0u8; 2048];
        if let Some(ref sock) = self.socket {
            while let Ok(len) = sock.recv(&mut buf) {
                Self::parse_data_packet(&mut self.last, &buf[..len]);
            }
        }
        self.last.clone()
    }
}
