use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
use std::sync::Mutex;

/// Local Discord Rich Presence IPC manager (pilot-side status).
/// Fails silently if Discord desktop client is not running.
pub struct DiscordRpcManager {
    client: Mutex<Option<DiscordIpcClient>>,
    app_id: String,
}

impl DiscordRpcManager {
    pub fn new(app_id: &str) -> Self {
        Self {
            client: Mutex::new(None),
            app_id: app_id.to_string(),
        }
    }

    pub fn update_flight(
        &self,
        callsign: &str,
        departure: &str,
        arrival: &str,
        aircraft: &str,
        phase: &str,
        altitude_ft: i32,
    ) {
        if self.app_id.is_empty() {
            return;
        }
        let Ok(mut guard) = self.client.lock() else {
            return;
        };

        if guard.is_none() {
            if let Ok(mut c) = DiscordIpcClient::new(&self.app_id) {
                if c.connect().is_ok() {
                    *guard = Some(c);
                }
            }
        }

        if let Some(ref mut client) = *guard {
            let details = format!("{} · {} → {}", callsign, departure, arrival);
            let state = if altitude_ft > 18000 {
                format!("{} · {} · FL{:03}", aircraft, phase, altitude_ft / 100)
            } else {
                format!("{} · {} · {} ft", aircraft, phase, altitude_ft)
            };

            let payload = activity::Activity::new()
                .details(&details)
                .state(&state);

            if client.set_activity(payload).is_err() {
                *guard = None;
            }
        }
    }

    pub fn clear(&self) {
        if let Ok(mut guard) = self.client.lock() {
            if let Some(ref mut client) = *guard {
                let _ = client.clear_activity();
            }
        }
    }
}
