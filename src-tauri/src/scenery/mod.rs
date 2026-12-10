pub mod footprints;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledAirport {
    pub icao: String,
    pub tier: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SceneryScanResult {
    pub simulator: String,
    pub scan_hash: String,
    pub scanned_at: String,
    pub airports: Vec<InstalledAirport>,
}

/// Auto-detects MSFS 2020 / MSFS 2024 Community folders from Windows UserCfg.opt.
pub fn detect_msfs_community_folders() -> Vec<String> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let base = PathBuf::from(&local_app_data).join("Packages");
        candidates.push(base.join("Microsoft.Limitless_8wekyb3d8bbwe").join("LocalCache").join("UserCfg.opt"));
        candidates.push(base.join("Microsoft.FlightSimulator_8wekyb3d8bbwe").join("LocalCache").join("UserCfg.opt"));
    }
    if let Ok(app_data) = std::env::var("APPDATA") {
        let base = PathBuf::from(&app_data);
        candidates.push(base.join("Microsoft Flight Simulator 2024").join("UserCfg.opt"));
        candidates.push(base.join("Microsoft Flight Simulator").join("UserCfg.opt"));
    }

    let mut folders = Vec::new();
    for cfg in candidates {
        if let Ok(content) = fs::read_to_string(&cfg) {
            for line in content.lines() {
                let trimmed = line.trim();
                if let Some(rest) = trimmed.strip_prefix("InstalledPackagesPath") {
                    let raw = rest.trim().trim_matches('"');
                    let community = PathBuf::from(raw).join("Community");
                    if community.is_dir() {
                        if let Some(s) = community.to_str() {
                            if !folders.iter().any(|f| f == s) {
                                folders.push(s.to_string());
                            }
                        }
                    }
                }
            }
        }
    }
    folders
}

/// Scans one or more simulator scenery folders (read-only) and extracts installed airport ICAOs.
/// Never returns or uploads local filesystem paths.
pub fn scan_folders(simulator: &str, folders: &[String]) -> SceneryScanResult {
    let mut found: BTreeMap<String, String> = BTreeMap::new();

    for raw_folder in folders {
        let path = PathBuf::from(raw_folder);
        if !path.is_dir() {
            continue;
        }
        if let Ok(entries) = fs::read_dir(&path) {
            for entry in entries.flatten() {
                let entry_path = entry.path();
                if !entry_path.is_dir() {
                    continue;
                }
                if let Some(name) = entry_path.file_name().and_then(|n| n.to_str()) {
                    if let Some(icao) = extract_icao_hint(name, &entry_path) {
                        found.entry(icao).or_insert_with(|| "addon".to_string());
                    }
                }
            }
        }
    }

    let airports: Vec<InstalledAirport> = found
        .into_iter()
        .map(|(icao, tier)| InstalledAirport { icao, tier })
        .collect();

    let mut hasher = Sha256::new();
    for a in &airports {
        hasher.update(a.icao.as_bytes());
        hasher.update(b":");
        hasher.update(a.tier.as_bytes());
        hasher.update(b";");
    }
    let scan_hash = format!("sha256:{}", hex::encode(hasher.finalize()));

    SceneryScanResult {
        simulator: simulator.to_lowercase(),
        scan_hash,
        scanned_at: Utc::now().to_rfc3339(),
        airports,
    }
}

/// Lightweight v0.1 ICAO extractor from MSFS package folder names & manifest.json.
fn extract_icao_hint(folder_name: &str, folder_path: &Path) -> Option<String> {
    let manifest_path = folder_path.join("manifest.json");
    if let Ok(content) = fs::read_to_string(&manifest_path) {
        if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
            if let Some(content_type) = json.get("content_type").and_then(|v| v.as_str()) {
                if !content_type.eq_ignore_ascii_case("SCENERY") {
                    return None;
                }
            }
        }
    }

    for token in folder_name.split(|c: char| !c.is_ascii_alphanumeric()) {
        if token.len() == 4 && token.chars().all(|c| c.is_ascii_alphabetic()) {
            let upper = token.to_ascii_uppercase();
            if is_plausible_icao_prefix(&upper) {
                return Some(upper);
            }
        }
    }

    None
}

fn is_plausible_icao_prefix(code: &str) -> bool {
    let first = code.chars().next().unwrap_or(' ');
    matches!(first, 'A'..='Z') && !matches!(code, "MSFS" | "PACK" | "DATA" | "MAIN" | "BASE" | "CORE" | "ARPT")
}
