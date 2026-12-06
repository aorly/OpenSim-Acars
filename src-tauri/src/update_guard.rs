#[derive(Default)]
pub struct FlightUpdateGate {
    pub active: bool,
    pub starting: bool,
    pub installing: bool,
}
impl FlightUpdateGate {
    pub fn reserve_flight(&mut self)->Result<(),String> {
        if self.installing {return Err("An update is installing. Start your flight after ACARS reopens.".into());}
        if self.starting||self.active {return Err("A flight is already starting or active.".into());}
        self.starting=true;Ok(())
    }
    pub fn set_active(&mut self,active:bool)->Result<(),String> {
        if active&&self.installing {return Err("An update is installing.".into());}
        self.active=active;Ok(())
    }
    pub fn finish_start(&mut self,active:bool) {self.starting=false;self.active=active;}
    pub fn begin_install(&mut self,has_saved_flight:bool)->Result<(),String> {
        if self.active||self.starting||has_saved_flight {
            return Err("Finish, submit or recover your saved flight before installing. The downloaded update will wait.".into());
        }
        if self.installing {return Err("An update is already installing.".into());}
        self.installing=true;Ok(())
    }
}
#[cfg(test)] mod tests {
    use super::*;
    #[test] fn flight_and_installer_cannot_start_together() {
        let mut g=FlightUpdateGate::default();g.reserve_flight().unwrap();assert!(g.begin_install(false).is_err());
        g.finish_start(true);assert!(g.begin_install(false).is_err());g.set_active(false).unwrap();
        assert!(g.begin_install(true).is_err());g.begin_install(false).unwrap();assert!(g.reserve_flight().is_err());assert!(g.set_active(true).is_err());
    }
    #[test] fn failed_flight_start_releases_reservation() {
        let mut g=FlightUpdateGate::default();g.reserve_flight().unwrap();g.finish_start(false);assert!(g.begin_install(false).is_ok());
    }
}

/// An unreadable or damaged recording is still a recording; never discard it for an update.
pub fn saved_recording_present(path:&std::path::Path)->Result<bool,String> {
    for candidate in [path.to_path_buf(),path.with_extension("checkpoint.json"),path.with_extension("previous.json"),path.with_extension("next.json")] {
        match std::fs::metadata(candidate) {
            Ok(info) if info.len()>0=>return Ok(true),
            Ok(_)=>{},Err(error) if error.kind()==std::io::ErrorKind::NotFound=>{},
            Err(_)=>return Err("Could not verify the saved-flight journal. Installation is postponed.".into()),
        }
    }
    Ok(false)
}
#[cfg(test)] mod recording_guard_tests {
    use super::*;
    #[test] fn corrupt_or_previous_recordings_also_block_installation() {
        let path=std::env::temp_dir().join(format!("opensim-update-guard-{}.jsonl",std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        assert!(!saved_recording_present(&path).unwrap());
        let old=path.with_extension("previous.json");std::fs::write(&old,"{corrupt").unwrap();assert!(saved_recording_present(&path).unwrap());std::fs::remove_file(old).unwrap();
    }
}
