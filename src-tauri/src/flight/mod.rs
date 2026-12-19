use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;

use crate::sim::SimSnapshot;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FlightPhase {
    Boarding,
    Pushback,
    TaxiOut,
    Takeoff,
    Climb,
    Cruise,
    Descent,
    Approach,
    Landing,
    TaxiIn,
    Shutdown,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct OooiTimes {
    pub out_utc: Option<String>,
    pub off_utc: Option<String>,
    pub on_utc: Option<String>,
    pub in_utc: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PhaseTransition {
    pub from: FlightPhase,
    pub to: FlightPhase,
    pub timestamp_utc: String,
}

/// Deterministic OOOI flight phase state machine.
pub struct FlightStateMachine {
    pub phase: FlightPhase,
    pub oooi: OooiTimes,
    pub max_altitude_msl_ft: f64,
    pub has_been_airborne: bool,
}

impl Default for FlightStateMachine {
    fn default() -> Self {
        Self {
            phase: FlightPhase::Boarding,
            oooi: OooiTimes::default(),
            max_altitude_msl_ft: 0.0,
            has_been_airborne: false,
        }
    }
}

impl FlightStateMachine {
    pub fn update(&mut self, snap: &SimSnapshot, planned_cruise_fl: Option<u32>) -> Option<PhaseTransition> {
        if snap.altitude_msl_ft > self.max_altitude_msl_ft {
            self.max_altitude_msl_ft = snap.altitude_msl_ft;
        }
        if !snap.on_ground && snap.altitude_agl_ft > 50.0 {
            self.has_been_airborne = true;
        }

        let cruise_alt_ft = planned_cruise_fl.map(|fl| (fl as f64) * 100.0).unwrap_or(18000.0);
        let next = self.compute_next_phase(snap, cruise_alt_ft);

        if next != self.phase {
            let now = Utc::now().to_rfc3339();
            let prev = self.phase;
            self.phase = next;

            match next {
                FlightPhase::Pushback | FlightPhase::TaxiOut if self.oooi.out_utc.is_none() => {
                    self.oooi.out_utc = Some(now.clone());
                }
                FlightPhase::Takeoff | FlightPhase::Climb if self.oooi.off_utc.is_none() && !snap.on_ground => {
                    self.oooi.off_utc = Some(now.clone());
                }
                FlightPhase::Landing | FlightPhase::TaxiIn if self.oooi.on_utc.is_none() && self.has_been_airborne && snap.on_ground => {
                    self.oooi.on_utc = Some(now.clone());
                }
                FlightPhase::Shutdown if self.oooi.in_utc.is_none() => {
                    self.oooi.in_utc = Some(now.clone());
                }
                _ => {}
            }

            return Some(PhaseTransition {
                from: prev,
                to: next,
                timestamp_utc: now,
            });
        }

        None
    }

    fn compute_next_phase(&self, snap: &SimSnapshot, cruise_alt_ft: f64) -> FlightPhase {
        match self.phase {
            FlightPhase::Boarding => {
                if !snap.parking_brake && snap.gs_kt > 1.5 {
                    if snap.engines_running {
                        FlightPhase::TaxiOut
                    } else {
                        FlightPhase::Pushback
                    }
                } else {
                    FlightPhase::Boarding
                }
            }
            FlightPhase::Pushback => {
                if snap.engines_running && snap.gs_kt > 4.0 {
                    FlightPhase::TaxiOut
                } else {
                    FlightPhase::Pushback
                }
            }
            FlightPhase::TaxiOut => {
                if !snap.on_ground || snap.gs_kt > 45.0 {
                    FlightPhase::Takeoff
                } else {
                    FlightPhase::TaxiOut
                }
            }
            FlightPhase::Takeoff => {
                if !snap.on_ground && snap.altitude_agl_ft > 400.0 {
                    FlightPhase::Climb
                } else {
                    FlightPhase::Takeoff
                }
            }
            FlightPhase::Climb => {
                if snap.altitude_msl_ft >= (cruise_alt_ft - 1000.0) && snap.vs_fpm.abs() < 300.0 {
                    FlightPhase::Cruise
                } else if snap.vs_fpm < -500.0 && self.max_altitude_msl_ft > 3000.0 {
                    FlightPhase::Descent
                } else {
                    FlightPhase::Climb
                }
            }
            FlightPhase::Cruise => {
                if snap.vs_fpm < -400.0 && snap.altitude_msl_ft < (self.max_altitude_msl_ft - 500.0) {
                    FlightPhase::Descent
                } else {
                    FlightPhase::Cruise
                }
            }
            FlightPhase::Descent => {
                if snap.altitude_agl_ft <= 2500.0 {
                    FlightPhase::Approach
                } else {
                    FlightPhase::Descent
                }
            }
            FlightPhase::Approach => {
                if snap.on_ground {
                    FlightPhase::Landing
                } else {
                    FlightPhase::Approach
                }
            }
            FlightPhase::Landing => {
                if snap.on_ground && snap.gs_kt < 30.0 {
                    FlightPhase::TaxiIn
                } else {
                    FlightPhase::Landing
                }
            }
            FlightPhase::TaxiIn => {
                if snap.on_ground && snap.gs_kt < 1.0 && snap.parking_brake && !snap.engines_running {
                    FlightPhase::Shutdown
                } else {
                    FlightPhase::TaxiIn
                }
            }
            FlightPhase::Shutdown => FlightPhase::Shutdown,
        }
    }
}

static JOURNAL_LOCK:std::sync::Mutex<()>=std::sync::Mutex::new(());
/// Two durable checkpoints; the previous complete recording survives an interrupted replacement.
pub struct FlightJournal {
    path: PathBuf,
}

impl FlightJournal {
    pub fn default_path() -> PathBuf {
        let base = std::env::var("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| std::env::temp_dir());
        base.join("JGO-ACARS").join("active_flight.jsonl")
    }

    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }

    pub fn append(&self, entry: &serde_json::Value) -> Result<(), String> {
        let _guard=JOURNAL_LOCK.lock().map_err(|e|e.to_string())?;
        if let Some(parent)=self.path.parent(){fs::create_dir_all(parent).map_err(|e|e.to_string())?;}
        let current=self.path.with_extension("checkpoint.json");let previous=self.path.with_extension("previous.json");let next=self.path.with_extension("next.json");
        let bytes=serde_json::to_vec(entry).map_err(|e|e.to_string())?;
        let mut file=OpenOptions::new().create(true).truncate(true).write(true).open(&next).map_err(|e|e.to_string())?;
        file.write_all(&bytes).and_then(|_|file.sync_all()).map_err(|e|e.to_string())?;drop(file);
        if current.exists(){if previous.exists(){fs::remove_file(&previous).map_err(|e|e.to_string())?;}fs::rename(&current,&previous).map_err(|e|e.to_string())?;}
        if let Err(error)=fs::rename(&next,&current){if previous.exists(){let _=fs::rename(&previous,&current);}return Err(error.to_string());}
        Ok(())
    }

    pub fn read_all(&self) -> Result<Vec<serde_json::Value>, String> {
        let _guard=JOURNAL_LOCK.lock().map_err(|e|e.to_string())?;
        // An interrupted rename may leave the synced new snapshot beside the previous one.
        for path in [self.path.with_extension("next.json"),self.path.with_extension("checkpoint.json"),self.path.with_extension("previous.json")] {
            if let Ok(bytes)=fs::read(path) {if let Ok(value)=serde_json::from_slice::<serde_json::Value>(&bytes){return Ok(vec![value]);}}
        }
        if !self.path.exists() {
            if [self.path.with_extension("checkpoint.json"),self.path.with_extension("previous.json"),self.path.with_extension("next.json")].iter().any(|path|path.exists()) {
                return Err("Saved flight checkpoints are unreadable. Files were preserved for recovery.".into());
            }
            return Ok(Vec::new());
        }
        let content = fs::read_to_string(&self.path).map_err(|e| e.to_string())?;
        let mut entries = Vec::new();
        for line in content.lines() {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(line) {
                entries.push(val);
            }
        }
        if entries.is_empty() && !content.trim().is_empty() {
            return Err("Saved flight journal is unreadable. File was preserved for recovery.".into());
        }
        Ok(entries)
    }

    pub fn clear(&self) -> Result<(), String> {
        let _guard=JOURNAL_LOCK.lock().map_err(|e|e.to_string())?;
        for path in [self.path.clone(),self.path.with_extension("checkpoint.json"),self.path.with_extension("previous.json"),self.path.with_extension("next.json")] {
            if path.exists(){fs::remove_file(path).map_err(|e|e.to_string())?;}
        }
        Ok(())
    }
}

#[cfg(test)] mod journal_tests {
    #[test]
    fn corrupt_checkpoint_is_preserved_and_not_reported_as_no_flight() {
        let root=std::env::temp_dir().join(format!("opensim-corrupt-checkpoint-{}",std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let journal=FlightJournal::new(root.join("flight.jsonl"));
        let checkpoint=journal.path.with_extension("checkpoint.json");
        fs::write(&checkpoint,b"broken JSON").unwrap();
        assert!(journal.read_all().is_err());
        assert_eq!(fs::read(&checkpoint).unwrap(),b"broken JSON");
        fs::remove_dir_all(root).unwrap();
    }

    use super::*;
    #[test]
    fn synced_next_survives_interrupted_rotation() {
        let path=std::env::temp_dir().join(format!("os-rotation-{}.json",std::process::id()));
        let journal=FlightJournal::new(path.clone());
        journal.append(&serde_json::json!({"n":1})).unwrap();
        std::fs::write(path.with_extension("next.json"),br#"{"n":2}"#).unwrap();
        assert_eq!(journal.read_all().unwrap()[0]["n"],2);
        std::fs::write(path.with_extension("next.json"),b"{").unwrap();
        assert_eq!(journal.read_all().unwrap()[0]["n"],1);
        journal.clear().unwrap();
    }
    #[test] fn checkpoint_recovers_previous_complete_recording() {
        let id=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let path=std::env::temp_dir().join(format!("opensim-journal-test-{}-{}.jsonl",std::process::id(),id));let journal=FlightJournal::new(path.clone());
        journal.append(&serde_json::json!({"recording":{"samples":[1,2]},"pending_finish_payload":{"id":"stable"}})).unwrap();
        journal.append(&serde_json::json!({"recording":{"samples":[1,2,3]}})).unwrap();
        assert_eq!(journal.read_all().unwrap()[0]["recording"]["samples"].as_array().unwrap().len(),3);
        fs::write(path.with_extension("checkpoint.json"),"{partial").unwrap();
        assert_eq!(journal.read_all().unwrap()[0]["pending_finish_payload"]["id"],"stable");journal.clear().unwrap();
    }
}
