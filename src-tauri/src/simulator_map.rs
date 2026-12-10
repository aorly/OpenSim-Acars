use serde::Serialize;

#[derive(Serialize)]
pub struct Airport {
    pub ident: String,
    pub kind: &'static str,
    pub lat: f64,
    pub lon: f64,
}

// SIMCONNECT_RECV_AIRPORT_LIST has a 28-byte header and packed 36-byte records.
pub fn decode(bytes: &[u8]) -> Option<(u32, u32, Vec<Airport>)> {
    decode_list(bytes,0)
}
pub fn decode_list(bytes:&[u8],kind:u32)->Option<(u32,u32,Vec<Airport>)>{
    let (message,stride,label)=match kind {0=>(18,36,"airport"),1=>(21,40,"fix"),2=>(20,44,"NDB"),3=>(19,80,"VOR"),_=>return None};
    let word = |offset: usize| Some(u32::from_le_bytes(bytes.get(offset..offset+4)?.try_into().ok()?));
    if word(8)? != message || word(12)? != 1 { return None; }
    let count = word(16)? as usize;
    let (page, pages) = (word(20)?, word(24)?);
    let records = bytes.get(28..)?;
    if pages == 0 || pages > 1024 || page >= pages || count > records.len()/stride { return None; }
    let mut airports=Vec::new();
    for row in records.chunks_exact(stride).take(count) {
        let ident=std::str::from_utf8(row[..9].split(|b|*b==0).next()?).ok()?.trim();
        let lat=f64::from_le_bytes(row[12..20].try_into().ok()?);
        let lon=f64::from_le_bytes(row[20..28].try_into().ok()?);
        if !ident.is_empty() && (-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lon) {
            airports.push(Airport{kind:label,ident:ident.to_owned(),lat,lon});
        }
    }
    Some((page,pages,airports))
}

#[tauri::command]
pub async fn nearby_sim_airports() -> Result<Vec<Airport>,String> {
    #[cfg(windows)]
    { tauri::async_runtime::spawn_blocking(crate::sim::simconnect::nearby_airports).await.map_err(|_|"Simulator map reader interrupted".to_string())?.map_err(str::to_owned) }
    #[cfg(not(windows))]
    { Err("Airport facilities require Windows and MSFS SimConnect.".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_packed_sdk_airport_and_rejects_truncation() {
        let mut bytes=vec![0u8;64];
        for (i,n) in [(8,18u32),(12,1),(16,1),(24,1)] {bytes[i..i+4].copy_from_slice(&n.to_le_bytes());}
        bytes[28..32].copy_from_slice(b"LPPT");
        bytes[40..48].copy_from_slice(&38.77f64.to_le_bytes());
        bytes[48..56].copy_from_slice(&(-9.13f64).to_le_bytes());
        let (_,_,rows)=decode(&bytes).unwrap();
        assert_eq!((&rows[0].ident,rows[0].lon),(&"LPPT".to_string(),-9.13));
        assert!(decode(&bytes[..63]).is_none());
    }
}
