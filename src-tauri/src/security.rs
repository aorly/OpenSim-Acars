use crate::{NativeHttpRequest, NativeHttpResponse};
use reqwest::{redirect::Policy, Url};
use std::sync::Mutex;
static AIRLINE: Mutex<Option<String>> = Mutex::new(None);

fn web_url(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw).map_err(|_| "Invalid URL.")?;
    if raw.chars().any(|c| c.is_control())
        || !matches!(url.scheme(), "http" | "https")
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Use a web URL without embedded credentials.".into());
    }
    Ok(url)
}
pub fn open_link(raw: &str) -> Result<(), String> {
    let url = web_url(raw)?;
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
        let target = wide(url.as_str());
        let verb = wide("open");
        let result = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                verb.as_ptr(),
                target.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        };
        if result as isize <= 32 {
            return Err("Windows could not open this link.".into());
        }
    }
    Ok(())
}
#[tauri::command]
pub fn approve_airline(base: String) -> Result<(), String> {
    let url = web_url(&base)?;
    if url.scheme() != "https"
        && !(cfg!(debug_assertions)
            && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")))
    {
        return Err("Airline HTTPS required.".into());
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err("Invalid airline API base.".into());
    }
    let mut saved = AIRLINE.lock().map_err(|_| "Airline unavailable.")?;
    if saved.as_deref() == Some(url.as_str()) {
        return Ok(());
    }
    if url.as_str()
        != serde_json::from_str::<serde_json::Value>(include_str!("../../brand.config.json"))
            .unwrap()["defaultApiBaseUrl"]
            .as_str()
            .unwrap_or("")
    {
        #[cfg(windows)]
        {
            use windows_sys::Win32::UI::WindowsAndMessaging::{
                MessageBoxW, IDYES, MB_ICONQUESTION, MB_YESNO,
            };
            let msg = format!(
                "Allow OpenSim ACARS to connect to this airline?\n{}",
                url.as_str()
            )
            .encode_utf16()
            .chain(Some(0))
            .collect::<Vec<_>>();
            if unsafe {
                MessageBoxW(
                    std::ptr::null_mut(),
                    msg.as_ptr(),
                    "OpenSim ACARS"
                        .encode_utf16()
                        .chain(Some(0))
                        .collect::<Vec<_>>()
                        .as_ptr(),
                    MB_YESNO | MB_ICONQUESTION,
                )
            } != IDYES
            {
                return Err("Airline connection declined.".into());
            }
        }
        #[cfg(not(windows))]
        return Err("Custom airline approval requires Windows.".into());
    }
    *saved = Some(url.to_string());
    Ok(())
}

pub(crate) fn airline_base()->Result<String,String>{
    AIRLINE.lock().map_err(|_|"Airline unavailable.")?.clone().ok_or_else(||"Connect to your airline first.".into())
}

fn permitted(req: &NativeHttpRequest, base: Option<&str>) -> Result<Url, String> {
    let url = web_url(&req.url)?;
    let airline=base.and_then(|s|Url::parse(s).ok()).is_some_and(|b|{
        if b.origin()!=url.origin(){return false;}
        let path=url.path(); let method=req.method.as_str();
        let base=b.path().trim_end_matches('/');
        let core=base.strip_suffix("/v1/acars").unwrap_or(base);
        let id=|s:&str|!s.is_empty() && s.len()<=128 && s.bytes().all(|c|c.is_ascii_alphanumeric() || matches!(c,b'-'|b'_'));
        let module=path.strip_prefix(&format!("{base}/")).map(|p|p.split('/').collect::<Vec<_>>()).unwrap_or_default();
        let standard=path.strip_prefix(&format!("{core}/")).map(|p|p.split('/').collect::<Vec<_>>()).unwrap_or_default();
        matches!((method,module.as_slice()),("GET",["bootstrap"]|["rules"]|["dispatch","active"]|["airac","clearance"]|["stand"]|["booking","options"]|["booking","preview"]|["booking","airports"])|("POST",["pilot","scenery"]|["flights","start"]|["booking","reserve"]|["booking","join"]|["booking","quote"]|["booking","confirm"]|["booking","plan"]|["booking","plan-status"]|["booking","change-tail"])) ||
        matches!((method,module.as_slice()),("POST",["flights",p,"position"|"finish"|"cancel"|"recordings"]) if id(p)) ||
        matches!((method,standard.as_slice()),("GET",["user"]|["user","bids"]|["acars"])|("POST",["pireps","prefile"])) ||
        matches!((method,standard.as_slice()),("POST",["pireps",p,"file"]|["pireps",p,"acars","position"])|("PUT",["pireps",p,"cancel"]) if id(p))
    });
    let hoppie = url.as_str() == "https://www.hoppie.nl/acars/system/connect.html";
    let public = url.scheme() == "https"
        && url.port().is_none()
        && matches!(
            url.host_str(),
            Some(
                "api.open-meteo.com"
                    | "aviationweather.gov"
                    | "metar.vatsim.net"
                    | "data.vatsim.net"
                    | "api.rainviewer.com"
                    | "tfr.faa.gov"
            )
        );
    if !(airline && matches!(req.method.as_str(), "GET" | "POST" | "PUT")
        || public && req.method == "GET"
        || hoppie && req.method == "POST")
    {
        return Err("Request outside configured ACARS services.".into());
    }
    for k in req.headers.keys() {
        let k = k.to_ascii_lowercase();
        if !matches!(k.as_str(), "accept" | "content-type")
            && !(airline
                && matches!(
                    k.as_str(),
                    "x-api-key" | "x-acars-version" | "x-acars-platform"
                ))
        {
            return Err("Unsupported request header.".into());
        }
    }
    if req
        .body
        .as_ref()
        .is_some_and(|b| req.method == "GET" || b.len() > 32 * 1024 * 1024)
    {
        return Err("Invalid request body.".into());
    }
    Ok(url)
}
pub async fn http(req: NativeHttpRequest) -> Result<NativeHttpResponse, String> {
    let url = permitted(
        &req,
        AIRLINE
            .lock()
            .map_err(|_| "Airline unavailable.")?
            .as_deref(),
    )?;
    let client = reqwest::Client::builder()
        .user_agent("OpenSim-ACARS")
        .redirect(Policy::none())
        .timeout(std::time::Duration::from_secs(if url.host_str()==Some("www.hoppie.nl"){15}else{20}))
        .build()
        .map_err(|_| "HTTP client unavailable.")?;
    let mut request = client.request(req.method.parse().map_err(|_| "Invalid method.")?, url);
    for (k, v) in req.headers {
        request = request.header(k, v);
    }
    if let Some(body) = req.body {
        request = request.body(body);
    }
    let mut response = request.send().await.map_err(|_| "Request failed.")?;
    let status = response.status().as_u16();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "Incomplete response.")? {
        if bytes.len() + chunk.len() > 24 * 1024 * 1024 {
            return Err("Response exceeds size limit.".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(NativeHttpResponse {
        status,
        body: String::from_utf8(bytes).map_err(|_| "Invalid text response.")?,
    })
}
#[cfg(windows)]
fn credential(name: &str) -> Result<keyring::Entry, String> {
    if !matches!(name, "airline" | "hoppie") {
        return Err("Unknown credential.".into());
    }
    keyring::Entry::new("OpenSim ACARS", name)
        .map_err(|_| "Windows Credential Manager unavailable.".into())
}
#[tauri::command]
pub fn secret_read(name: String) -> Result<String, String> {
    #[cfg(windows)]
    match credential(&name)?.get_password() {
        Ok(v) => Ok(v),
        Err(keyring::Error::NoEntry) => Ok(String::new()),
        Err(_) => Err("Cannot read Windows credential.".into()),
    }
    #[cfg(not(windows))]
    Err("Windows Credential Manager required.".into())
}
#[tauri::command]
pub fn secret_write(name: String, value: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        let c = credential(&name)?;
        if value.is_empty() {
            match c.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
                Err(_) => Err("Cannot forget credential.".into()),
            }
        } else {
            c.set_password(&value)
                .map_err(|_| "Cannot save credential in Windows Credential Manager.".into())
        }
    }
    #[cfg(not(windows))]
    Err("Windows Credential Manager required.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn req(url: &str, method: &str) -> NativeHttpRequest {
        NativeHttpRequest {
            url: url.into(),
            method: method.into(),
            headers: Default::default(),
            body: None,
        }
    }
    #[test]
    fn services_and_headers_stay_with_their_owner() {
        let base = Some("https://airline.test/api/v1/acars");
        assert!(permitted(
            &req("https://airline.test/api/v1/acars/bootstrap", "GET"),
            base
        )
        .is_ok());
        assert!(permitted(&req("https://airline.test/api/arbitrary", "POST"), base).is_err());
        assert!(permitted(
            &req("https://external.test/api/v1/acars/bootstrap", "GET"),
            base
        )
        .is_err());
        assert!(permitted(
            &req("https://www.hoppie.nl/acars/system/connect.html", "POST"),
            base
        )
        .is_ok());
        let mut public = req("https://api.open-meteo.com/v1/forecast", "GET");
        public.headers.insert("X-API-Key".into(), "fixture".into());
        assert!(permitted(&public, base).is_err());
        assert!(web_url("https://www.jetsgoportugal.pt/explore-preview/report/abc").is_ok());
        assert!(web_url("file:///example").is_err());
        assert!(web_url("https://user@example.com").is_err());
    }
    #[test]
    fn booking_routes_are_exact_and_scoped_to_approved_airline() {
        let base = Some("https://airline.test/api/v1/acars");
        for path in ["options", "airports", "preview"] {
            assert!(permitted(&req(&format!("https://airline.test/api/v1/acars/booking/{path}?q=EDDK&page=1"), "GET"), base).is_ok());
            assert!(permitted(&req(&format!("https://airline.test/api/v1/acars/booking/{path}"), "POST"), base).is_err());
        }
        for path in ["reserve", "join", "quote", "confirm", "plan", "plan-status", "change-tail"] {
            assert!(permitted(&req(&format!("https://airline.test/api/v1/acars/booking/{path}"), "POST"), base).is_ok());
            assert!(permitted(&req(&format!("https://airline.test/api/v1/acars/booking/{path}"), "GET"), base).is_err());
        }
        for url in [
            "https://airline.test/api/v1/acars/booking/delete",
            "https://airline.test/api/v1/acars/booking/options/extra",
            "https://airline.test/api/v1/acars/booking/options/",
            "https://external.test/api/v1/acars/booking/options",
            "https://airline.test/api/booking/options",
        ] { assert!(permitted(&req(url, "GET"), base).is_err(), "{url}"); }
    }
    #[cfg(windows)]
    #[test]
    fn credential_manager_round_trip_with_isolated_fixture() {
        let id = format!("security-test-{}", std::process::id());
        let entry = keyring::Entry::new("OpenSim ACARS tests", &id).unwrap();
        entry.set_password("synthetic-value").unwrap();
        assert_eq!(entry.get_password().unwrap(), "synthetic-value");
        entry.delete_credential().unwrap();
        assert!(matches!(entry.get_password(), Err(keyring::Error::NoEntry)));
    }
}
