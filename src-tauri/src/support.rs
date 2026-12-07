use std::{fs::OpenOptions, io::Write, path::Path};

fn save_report(directory: &Path, json: &str) -> Result<String, String> {
    if json.len() > 512 * 1024 { return Err("Support package exceeds the size limit.".into()); }
    let value: serde_json::Value = serde_json::from_str(json).map_err(|_| "Invalid support package.")?;
    if !value.is_object() || value["schema"] != 1 { return Err("Unsupported support package.".into()); }
    let name = format!("OpenSim-ACARS-support-{}-{}.json", chrono::Utc::now().format("%Y%m%dT%H%M%S%.3fZ"), std::process::id());
    let path = directory.join(&name);
    let mut file = OpenOptions::new().write(true).create_new(true).open(&path).map_err(|_| "Could not create support file in Downloads.")?;
    if file.write_all(json.as_bytes()).and_then(|_| file.sync_all()).is_err() {
        drop(file); let _ = std::fs::remove_file(&path);
        return Err("Could not finish saving the support file.".into());
    }
    Ok(name)
}

#[tauri::command]
pub fn export_support_package(json: String, app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let directory = app.path().download_dir().map_err(|_| "Downloads folder is unavailable.")?;
    save_report(&directory, &json)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn support_export_is_bounded_and_never_takes_a_caller_supplied_path() {
        let folder = std::env::temp_dir().join(format!("opensim-support-test-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let report = r#"{"schema":1,"app_version":"test"}"#;
        let name = save_report(&folder, report).unwrap();
        assert_eq!(Path::new(&name).components().count(), 1);
        assert_eq!(std::fs::read_to_string(folder.join(&name)).unwrap(), report);
        assert!(save_report(&folder, &"x".repeat(512 * 1024 + 1)).is_err());
        assert!(save_report(&folder, r#"{"schema":2}"#).is_err());
        std::fs::remove_file(folder.join(name)).unwrap();
        std::fs::remove_dir(folder).unwrap();
    }
}
