use serde_json::Value;
use std::time::Duration;

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("OpenSim-ACARS")
        .timeout(Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Could not open network connection.".into())
}

fn online(feed: &Value, id: &str, ivao: bool) -> Result<bool, String> {
    let (list, stamp, field) = if ivao {
        ("/clients/pilots", "/updatedAt", "userId")
    } else {
        ("/pilots", "/general/update_timestamp", "cid")
    };
    let time = feed
        .pointer(stamp)
        .and_then(Value::as_str)
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
        .ok_or("Network feed timestamp unavailable.")?;
    let age = chrono::Utc::now().timestamp() - time.timestamp();
    if !(-60..=300).contains(&age) {
        return Err("Network feed is stale.".into());
    }
    let pilots = feed
        .pointer(list)
        .and_then(Value::as_array)
        .ok_or("Pilot list unavailable.")?;
    Ok(pilots.iter().any(|pilot| {
        pilot[field].as_str() == Some(id)
            || pilot[field]
                .as_u64()
                .is_some_and(|n| Some(n) == id.parse().ok())
    }))
}

#[tauri::command]
pub async fn network_presence(network: String, id: String) -> Result<bool, String> {
    let client = client()?;
    let url = match network.as_str() {
        "IVAO" => "https://api.ivao.aero/v2/tracker/whazzup",
        "VATSIM" => "https://data.vatsim.net/v3/vatsim-data.json",
        _ => return Err("Unknown ATIS source.".into()),
    };
    if id.is_empty() || !id.bytes().all(|c| c.is_ascii_digit()) {
        return Ok(false);
    }
    let data: Value = client
        .get(url)
        .send()
        .await
        .map_err(|_| "Pilot feed unreachable.")?
        .error_for_status()
        .map_err(|_| "Pilot feed unavailable.")?
        .json()
        .await
        .map_err(|_| "Invalid pilot feed.")?;
    online(&data, &id, network == "IVAO")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_a_current_pilot_id_counts_as_online() {
        let now = chrono::Utc::now().to_rfc3339();
        let vatsim = json!({"general":{"update_timestamp":now},"pilots":[{"cid":123}],"controllers":[{"cid":999}],"prefiles":[{"cid":456}]});
        assert_eq!(online(&vatsim, "123", false), Ok(true));
        assert_eq!(online(&vatsim, "999", false), Ok(false));
        assert_eq!(online(&vatsim, "456", false), Ok(false));
        let mut ivao = json!({"updatedAt":now,"clients":{"pilots":[{"userId":"456","id":123}]}});
        assert_eq!(online(&ivao, "456", true), Ok(true));
        assert_eq!(online(&ivao, "123", true), Ok(false));
        ivao["updatedAt"] = json!("2000-01-01T00:00:00Z");
        assert!(online(&ivao, "456", true).is_err());
    }
}
