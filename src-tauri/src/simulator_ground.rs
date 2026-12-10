use serde::Serialize;
use std::collections::BTreeMap;

pub const FIELDS: &[&str] = &[
    "OPEN AIRPORT", "LATITUDE", "LONGITUDE",
    "OPEN RUNWAY", "LATITUDE", "LONGITUDE", "HEADING", "LENGTH", "WIDTH", "PRIMARY_NUMBER", "PRIMARY_DESIGNATOR", "SECONDARY_NUMBER", "SECONDARY_DESIGNATOR", "CLOSE RUNWAY",
    "OPEN TAXI_POINT", "BIAS_X", "BIAS_Z", "CLOSE TAXI_POINT",
    "OPEN TAXI_PARKING", "BIAS_X", "BIAS_Z", "RADIUS", "NUMBER", "NAME", "TYPE", "CLOSE TAXI_PARKING",
    "OPEN TAXI_PATH", "START", "END", "TYPE", "WIDTH", "CENTER_LINE", "NAME_INDEX", "CLOSE TAXI_PATH",
    "OPEN TAXI_NAME", "NAME", "CLOSE TAXI_NAME", "CLOSE AIRPORT",
];

#[derive(Default,Serialize)]
pub struct Ground {
    origin: Option<[f64;2]>,
    runways: Vec<Runway>,
    points: BTreeMap<u32,[f32;2]>,
    stands: BTreeMap<u32,Stand>,
    paths: Vec<Path>,
    names: BTreeMap<u32,String>,
}
#[derive(Serialize)]
struct Runway { lat:f64, lon:f64, heading:f32, length:f32, width:f32, ends:String }
#[derive(Serialize)]
struct Stand { pos:[f32;2], radius:f32, number:u32, name:u32, kind:u32 }
#[derive(Serialize)]
struct Path { start:u32, end:u32, kind:u32, width:f32, center_line:bool, name_index:u32 }

fn runway_name(n:u32,d:u32)->String { if !(1..=36).contains(&n){return String::new()} format!("{n:02}{}",["","L","R","C","W","A","B"].get(d as usize).unwrap_or(&"")) }

impl Ground {
    pub fn complete(&self)->bool { self.origin.is_some() }
    pub fn receive(&mut self, packet:&[u8])->Result<(),&'static str>{
        const INVALID:&str="Incomplete airport geometry packet";
        let u=|i:usize| packet.get(i..i+4).and_then(|b|b.try_into().ok()).map(u32::from_le_bytes).ok_or(INVALID);
        let f=|i|u(i).map(f32::from_bits).and_then(|n|if n.is_finite(){Ok(n)}else{Err(INVALID)});
        let d=|i:usize|packet.get(i..i+8).and_then(|b|b.try_into().ok()).map(f64::from_le_bytes).filter(|n|n.is_finite()).ok_or(INVALID);
        let index=u(32)?;
        if (u(24)?!=0 && index>100000) || self.paths.len()>100000 || self.runways.len()>256 {return Err("Airport geometry exceeds supported size");}
        match u(24)? {
            0=>self.origin=Some([d(40)?,d(48)?]),
            1=>self.runways.push(Runway{lat:d(40)?,lon:d(48)?,heading:f(56)?,length:f(60)?,width:f(64)?, ends:format!("{}/{}",runway_name(u(68)?,u(72)?),runway_name(u(76)?,u(80)?))}),
            14=>{self.points.insert(index,[f(40)?,f(44)?]);},
            15=>{self.stands.insert(index,Stand{pos:[f(40)?,f(44)?],radius:f(48)?,number:u(52)?,name:u(56)?,kind:u(60)?});},
            16=>self.paths.push(Path{start:u(40)?,end:u(44)?,kind:u(48)?,width:f(52)?, center_line:u(56)?!=0, name_index:u(60)?}),
            17=>{let raw=packet.get(40..72).ok_or(INVALID)?; let end=raw.iter().position(|b|*b==0).unwrap_or(raw.len()); self.names.insert(index,String::from_utf8_lossy(&raw[..end]).trim().to_owned());},
            _=>{}
        }
        Ok(())
    }
}

#[tauri::command]
pub async fn sim_airport_ground(ident:String)->Result<Ground,String>{
    if ident.is_empty() || ident.len()>8 || !ident.bytes().all(|c|c.is_ascii_alphanumeric()){return Err("Invalid airport identifier".into());}
    #[cfg(windows)]
    {tauri::async_runtime::spawn_blocking(move||crate::sim::simconnect::read_ground(&ident)).await.map_err(|_|"Airport reader interrupted".to_string())?.map_err(str::to_owned)}
    #[cfg(not(windows))]
    {Err("Airport geometry requires MSFS on Windows".into())}
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]fn taxi_points_keep_the_simulator_index(){
        let mut bytes=[0u8;48]; bytes[24..28].copy_from_slice(&14u32.to_le_bytes()); bytes[32..36].copy_from_slice(&7u32.to_le_bytes());
        bytes[40..44].copy_from_slice(&(-12.0f32).to_le_bytes());bytes[44..48].copy_from_slice(&8.0f32.to_le_bytes());
        let mut result=Ground::default();result.receive(&bytes).unwrap();assert_eq!(result.points.get(&7),Some(&[-12.,8.]));
        assert!(result.receive(&bytes[..47]).is_err());
    }
}

#[cfg(all(test,windows))]
#[test]
#[ignore = "requires a running MSFS instance"]
fn live_ground_layout() {
    let airport=std::env::var("ACARS_TEST_AIRPORT").unwrap_or_else(|_|"LPPT".into());
    let data=crate::sim::simconnect::read_ground(&airport).expect("live airport request");
    let linked=data.paths.iter().filter(|p|data.points.contains_key(&p.start) && if p.kind==3 {data.stands.contains_key(&p.end)} else {data.points.contains_key(&p.end)}).count();
    println!("{airport}: {} runways, {} taxi nodes, {} of {} links resolved, {} stands",data.runways.len(),data.points.len(),linked,data.paths.len(),data.stands.len());
    println!("Taxi names: {:?}", data.names.values().filter(|n|!n.trim().is_empty()).collect::<Vec<_>>());
    println!("{} taxi names, {} named links, {} marked centrelines",data.names.len(),data.paths.iter().filter(|p|data.names.get(&p.name_index).is_some_and(|s|!s.is_empty())).count(),data.paths.iter().filter(|p|p.center_line).count());
    assert!(data.complete() && !data.runways.is_empty() && linked>0 && !data.stands.is_empty());
}
