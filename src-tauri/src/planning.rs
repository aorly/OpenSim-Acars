use reqwest::Url;
use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder};

fn generation(base: &str, flight: &str, tail: u64) -> Result<Url, String> {
    if tail == 0
        || flight.is_empty()
        || flight.len() > 128
        || !flight
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
    {
        return Err("Select a booked flight and aircraft.".into());
    }
    let mut url = Url::parse(base).map_err(|_| "Invalid airline URL.")?;
    let path = url.path().trim_end_matches('/');
    let root = path
        .strip_suffix("/api/v1/acars")
        .or_else(|| path.strip_suffix("/api"))
        .ok_or("Unsupported airline API path.")?;
    if url.scheme() != "https"
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Use an HTTPS airline.".into());
    }
    let path = format!("{root}/simbrief/generate");
    url.set_path(&path);
    url.set_query(None);
    url.set_fragment(None);
    url.query_pairs_mut()
        .append_pair("flight_id", flight)
        .append_pair("aircraft_id", &tail.to_string());
    Ok(url)
}
fn trusted(url: &Url, base: &Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && (url.origin() == base.origin()
            || (url.port().is_none()
                && url.host_str().is_some_and(|host| {
                    ["simbrief.com", "navigraph.com"]
                        .iter()
                        .any(|d| host == *d || host.ends_with(&format!(".{d}")))
                })))
}
#[tauri::command]
pub async fn open_planning(
    window: tauri::WebviewWindow,
    flight: String,
    tail: u64,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Open from the desktop EFB.".into());
    }
    let base = crate::security::airline_base()?;
    let url = generation(&base, &flight, tail)?;
    let app = window.app_handle().clone();
    if let Some(w) = app.get_webview_window("planning") {
        let _ = w.set_focus();
        return Err("Close the existing planning window before starting a new plan.".into());
    }
    let parent = url.clone();
    let popup = url.clone();
    let child_app = app.clone();
    WebviewWindowBuilder::new(&app, "planning", WebviewUrl::External(url))
        .title("OpenSim ACARS · Airline dispatch")
        .inner_size(1060., 780.)
        .resizable(true)
        .on_navigation(move |u| trusted(u, &parent))
        .on_new_window(move |u, features| {
            if !(trusted(&u, &popup) || u.as_str() == "about:blank") {
                return NewWindowResponse::Deny;
            }
            let origin = popup.clone();
            let child =
                WebviewWindowBuilder::new(&child_app, "planning-auth", WebviewUrl::External(u))
                    .title("OpenSim ACARS · SimBrief")
                    .window_features(features)
                    .on_navigation(move |u| u.as_str() == "about:blank" || trusted(u, &origin))
                    .on_new_window(|_, _| NewWindowResponse::Deny)
                    .build();
            match child {
                Ok(window) => NewWindowResponse::Create { window },
                Err(_) => NewWindowResponse::Deny,
            }
        })
        .build()
        .map_err(|_| "Could not open airline dispatch.")?;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restricts_planning_to_approved_site_and_provider() {
        let url = generation("https://va.example/base/api/v1/acars", "flight_123", 4).unwrap();
        assert_eq!(
            url.as_str(),
            "https://va.example/base/simbrief/generate?flight_id=flight_123&aircraft_id=4"
        );
        assert!(generation("https://va.example/api", "f&test=4", 1).is_err());
        for raw in [
            "https://www.simbrief.com",
            "https://identity.navigraph.com",
            "https://va.example/login",
        ] {
            assert!(trusted(&Url::parse(raw).unwrap(), &url));
        }
        for raw in [
            "https://simbrief.com.example.com",
            "https://va.example:5000",
            "http://va.example",
            "tauri://localhost",
        ] {
            assert!(!trusted(&Url::parse(raw).unwrap(), &url));
        }
    }
}
