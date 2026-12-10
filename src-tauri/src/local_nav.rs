use crate::simulator_map::Airport;
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::Serialize;
use serde_json::{json, Value};
use std::path::PathBuf;

fn database(choice: &str, path: Option<&str>) -> Result<Connection, String> {
    let dir =
        PathBuf::from(std::env::var_os("APPDATA").ok_or("Little Navmap profile unavailable")?)
            .join("ABarthel/little_navmap_db");
    let names = match choice {
        "local" => vec![
            "little_navmap_navigraph.sqlite",
            "little_navmap_msfs24.sqlite",
            "little_navmap_msfs.sqlite",
        ],
        "scenery" => vec!["little_navmap_msfs24.sqlite", "little_navmap_msfs.sqlite"],
        _ => return Err("Unknown navigation database".into()),
    };
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(raw) = path.filter(|s| !s.trim().is_empty()) {
        let p = PathBuf::from(raw);
        if !p.is_absolute() {
            return Err("Enter an absolute Little Navmap database path.".into());
        }
        if p.is_file() {
            if !p
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|s| s.eq_ignore_ascii_case("sqlite"))
            {
                return Err("Choose a Little Navmap .sqlite database.".into());
            }
            if choice == "local" {
                candidates.push(p.clone());
            }
            if choice == "scenery" {
                if let Some(dir) = p.parent() {
                    candidates.extend(names.iter().map(|n| dir.join(n)));
                }
            }
        } else {
            candidates.extend(names.iter().map(|n| p.join(n)));
        }
    } else {
        candidates.extend(names.iter().map(|n| dir.join(n)));
    }
    for candidate in candidates {
        if let Ok(db) = Connection::open_with_flags(
            candidate,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        ) {
            if db
                .query_row("SELECT 1 FROM airport,metadata WHERE airport.laty IS NOT NULL AND metadata.db_version_major IS NOT NULL LIMIT 1", [], |row| {
                    row.get::<_, i64>(0)
                })
                .is_ok()
            {
                return Ok(db);
            }
        }
    }
    Err("No populated Little Navmap database found at the selected path.".into())
}
#[derive(Serialize)]
pub struct View {
    points: Vec<Airport>,
    cycle: Option<String>,
    source: String,
    center: [f64; 2],
}
fn view(
    choice: &str,
    path: Option<&str>,
    lat: Option<f64>,
    lon: Option<f64>,
    radius: f64,
    ident: Option<String>,
) -> Result<View, String> {
    let db = database(choice, path)?;
    let result = (|| -> rusqlite::Result<View> {
        let (source, cycle) = db.query_row(
            "SELECT COALESCE(data_source,'Little Navmap'),airac_cycle FROM metadata LIMIT 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let (lat, lon) = if let Some(id) = ident.filter(|s| !s.is_empty()) {
            db.query_row(
                "SELECT laty,lonx FROM airport WHERE ident=?1 COLLATE NOCASE LIMIT 1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?
        } else if let (Some(y), Some(x)) = (lat, lon) {
            (y, x)
        } else {
            return Err(rusqlite::Error::QueryReturnedNoRows);
        };
        let rad = radius.clamp(2., 160.);
        let dy = rad / 60.;
        let dx = (dy / lat.to_radians().cos().abs().max(0.01)).min(180.);
        let mut points = Vec::new();
        for (table, kind) in [
            ("airport", "airport"),
            ("vor", "VOR"),
            ("ndb", "NDB"),
            ("waypoint", "fix"),
        ] {
            let sql=format!("SELECT ident,laty,lonx FROM {table} WHERE laty BETWEEN ?1 AND ?2 AND (lonx BETWEEN ?3 AND ?4 OR lonx BETWEEN ?3-360 AND ?4-360 OR lonx BETWEEN ?3+360 AND ?4+360) AND length(ident)>0 ORDER BY abs(laty-?5)+min(abs(lonx-?6),360-abs(lonx-?6))*?7 LIMIT 400");
            let mut query = db.prepare(&sql)?;
            let rows = query.query_map(
                params![
                    lat - dy,
                    lat + dy,
                    lon - dx,
                    lon + dx,
                    lat,
                    lon,
                    lat.to_radians().cos().abs()
                ],
                |r| {
                    Ok(Airport {
                        kind,
                        ident: r.get(0)?,
                        lat: r.get(1)?,
                        lon: r.get(2)?,
                    })
                },
            )?;
            for row in rows {
                points.push(row?);
            }
        }
        Ok(View {
            source,
            cycle,
            points,
            center: [lat, lon],
        })
    })();
    result.map_err(|e| {
        if matches!(e, rusqlite::Error::QueryReturnedNoRows) {
            "Enter an airport ICAO found in the selected database.".into()
        } else {
            format!("Little Navmap database could not be read: {e}")
        }
    })
}
#[tauri::command]
pub async fn local_navigation(
    choice: String,
    path: Option<String>,
    lat: Option<f64>,
    lon: Option<f64>,
    radius: f64,
    ident: Option<String>,
) -> Result<View, String> {
    tauri::async_runtime::spawn_blocking(move || {
        view(&choice, path.as_deref(), lat, lon, radius, ident)
    })
    .await
    .map_err(|_| "Navigation reader interrupted".to_string())?
}
#[tauri::command]
pub async fn sim_navigation() -> Result<Vec<Airport>, String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let mut points = Vec::new();
            for kind in [3, 2, 1] {
                if let Ok(mut rows) = crate::sim::simconnect::nearby_facilities(kind) {
                    points.append(&mut rows)
                }
            }
            if points.is_empty() {
                Err("No navigation aids returned by MSFS".to_owned())
            } else {
                Ok(points)
            }
        })
        .await
        .map_err(|_| "MSFS reader interrupted".to_string())?
    }
    #[cfg(not(windows))]
    {
        Err("MSFS requires Windows".into())
    }
}
fn ground(choice: &str, path: Option<&str>, ident: &str) -> Result<Value, String> {
    let db = database(choice, path)?;
    let read = || -> rusqlite::Result<Value> {
        let (id, lat, lon): (i64, f64, f64) = db
            .query_row(
                "SELECT airport_id,laty,lonx FROM airport WHERE ident=?1 COLLATE NOCASE LIMIT 1",
                [ident],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?
            .ok_or(rusqlite::Error::QueryReturnedNoRows)?;
        let mut q=db.prepare("SELECT r.laty,r.lonx,r.heading,r.length*0.3048,r.width*0.3048,coalesce(p.name,'')||'/'||coalesce(s.name,'') FROM runway r LEFT JOIN runway_end p ON p.runway_end_id=r.primary_end_id LEFT JOIN runway_end s ON s.runway_end_id=r.secondary_end_id WHERE r.airport_id=?1 LIMIT 128")?;
        let runs=q.query_map([id],|r|Ok(json!({"lat":r.get::<_,f64>(0)?,"lon":r.get::<_,f64>(1)?,"heading":r.get::<_,f64>(2)?,"length":r.get::<_,f64>(3)?,"width":r.get::<_,f64>(4)?,"ends":r.get::<_,String>(5)?})))?.collect::<rusqlite::Result<Vec<_>>>()?;
        let xy = |x: f64, y: f64| {
            [
                ((x - lon + 540.).rem_euclid(360.) - 180.) * 111120. * lat.to_radians().cos(),
                (y - lat) * 111120.,
            ]
        };
        let mut points = vec![];
        let mut paths = vec![];
        let mut names = vec![];
        let mut q=db.prepare("SELECT start_lonx,start_laty,end_lonx,end_laty,coalesce(width,0)*0.3048,coalesce(name,''),type FROM taxi_path WHERE airport_id=?1 LIMIT 18000")?;
        let mut rows = q.query([id])?;
        while let Some(r) = rows.next()? {
            let t: String = r.get(6)?;
            if !matches!(t.as_str(), "T" | "P" | "PT" | "TAXI" | "PATH" | "PARKING") {
                continue;
            }
            let i = points.len();
            points.push(xy(r.get(0)?, r.get(1)?));
            points.push(xy(r.get(2)?, r.get(3)?));
            paths.push(json!({"start":i,"end":i+1,"kind":1,"width":r.get::<_,f64>(4)?,"center_line":false,"name_index":names.len()}));
            names.push(r.get::<_, String>(5)?);
        }
        let mut q=db.prepare("SELECT lonx,laty,coalesce(radius,0)*0.3048,coalesce(number,0) FROM parking WHERE airport_id=?1 LIMIT 5000")?;
        let stands=q.query_map([id],|r|Ok(json!({"pos":xy(r.get(0)?,r.get(1)?),"radius":r.get::<_,f64>(2)?,"number":r.get::<_,i64>(3)?,"kind":0,"name":0})))?.collect::<rusqlite::Result<Vec<_>>>()?;
        if runs.is_empty() && paths.is_empty() && stands.is_empty() {
            return Err(rusqlite::Error::QueryReturnedNoRows);
        }
        Ok(
            json!({"origin":[lat,lon],"runways":runs,"points":points,"paths":paths,"names":names,"stands":stands}),
        )
    };
    read().map_err(|e| format!("Local airport layout unavailable: {e}"))
}
#[tauri::command]
pub async fn local_ground(
    choice: String,
    path: Option<String>,
    ident: String,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || ground(&choice, path.as_deref(), &ident))
        .await
        .map_err(|_| "Ground reader interrupted".to_owned())?
}
/// Trace unambiguous consecutive fix legs of the filed procedure. Vectors, holds
/// and curved legs break the trace rather than creating a spurious straight leg.
#[tauri::command]
pub async fn local_procedure(
    choice: String,
    path: Option<String>,
    icao: String,
    name: String,
    runway: String,
    arrival: bool,
) -> Result<Vec<Vec<[f64; 2]>>, String> {
    tauri::async_runtime::spawn_blocking(move||{
    let db=database(&choice,path.as_deref())?;
    let read=||->rusqlite::Result<Vec<Vec<[f64;2]>>>{
      let mut q=db.prepare("SELECT approach_id,coalesce(runway_name,'') FROM approach WHERE airport_ident=?1 AND ((type='GPS' AND suffix=?2) OR type=?3) AND (fix_ident=?4 OR arinc_name=?4) AND (?5='' OR coalesce(runway_name,'') IN ('',?5)) ORDER BY (runway_name=?5) DESC LIMIT 2")?;
      let ids=q.query_map(params![icao,if arrival{"A"}else{"D"},if arrival{"STAR"}else{"SID"},name,runway],|r|Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
      if ids.is_empty() || (ids.len()>1 && (runway.is_empty() || ids[0].1==ids[1].1)){return Ok(vec![])}
      let mut legs=db.prepare("SELECT type,fix_lonx,fix_laty FROM approach_leg WHERE approach_id=?1 AND coalesce(is_missed,0)=0 ORDER BY approach_leg_id")?;
      let mut rows=legs.query([ids[0].0])?;let mut lines=Vec::new();let mut previous=None;
      while let Some(r)=rows.next()?{
        let kind:String=r.get(0)?;let x:Option<f64>=r.get(1)?;let y:Option<f64>=r.get(2)?;
        let point=x.zip(y).filter(|(x,y)|x.abs()<=180. && y.abs()<=90.).map(|(x,y)|[x,y]);
        if matches!(kind.as_str(),"TF"|"DF"){if let(Some(a),Some(b))=(previous,point){if a!=b{lines.push(vec![a,b]);}}}
        previous=point;
      }
      Ok(lines)
    };read().map_err(|e|e.to_string())
 }).await.map_err(|_|"Procedure reader interrupted".to_string())?
}

#[tauri::command]
pub async fn local_catalog(
    path: Option<String>,
    choice: String,
    icao: Option<String>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move||{
    let db=database(&choice,path.as_deref())?;
    let read=||->rusqlite::Result<Value>{
       let (provider,cycle):(Option<String>,Option<String>)=db.query_row("SELECT data_source,airac_cycle FROM metadata LIMIT 1",[],|r|Ok((r.get(0)?,r.get(1)?)))?;
       let mut sids=vec![];let mut stars=vec![];let mut runways=vec![];
       let mut q=db.prepare("SELECT DISTINCT coalesce(nullif(fix_ident,''),arinc_name),coalesce(runway_name,''),CASE WHEN suffix='D' OR type='SID' THEN 1 ELSE 0 END FROM approach WHERE airport_ident=?1 AND ((type='GPS' AND suffix IN ('D','A')) OR type IN ('SID','STAR')) ORDER BY 1,2")?;
       if let Some(id)=icao.as_deref(){
        let mut rows=q.query([id])?;
        while let Some(r)=rows.next()?{let name:Option<String>=r.get(0)?;if let Some(n)=name{let p=json!({"name":n,"runway_name":r.get::<_,String>(1)?});if r.get::<_,bool>(2)?{sids.push(p)}else{stars.push(p)}}}
        let mut rw=db.prepare("SELECT DISTINCT e.name FROM runway_end e JOIN runway r ON e.runway_end_id IN(r.primary_end_id,r.secondary_end_id) JOIN airport a ON a.airport_id=r.airport_id WHERE a.ident=?1 ORDER BY e.name")?;
        for name in rw.query_map([id],|r|r.get::<_,String>(0))?{runways.push(json!({"name":name?}));}
       }
       Ok(json!({"icao":icao,"cycle":cycle,"provider":provider,"sids":sids,"stars":stars,"runways":runways}))
    };read().map_err(|e|e.to_string())
 }).await.map_err(|_|"Local database reader interrupted".to_string())?
}
#[cfg(test)]
mod tests {
    #[cfg(windows)]
    #[test]
    #[ignore = "requires live MSFS"]
    fn installed_simulator_navigation() {
        for kind in [3, 2, 1] {
            let points = crate::sim::simconnect::nearby_facilities(kind).unwrap();
            println!("{}: {} facilities", kind, points.len());
            assert!(points
                .iter()
                .all(|p| p.lat.abs() <= 90. && p.lon.abs() <= 180.));
        }
    }
    #[test]
    #[ignore = "uses the pilot's installed Little Navmap databases"]
    fn installed_local_navigation() {
        let dir = std::path::PathBuf::from(std::env::var_os("APPDATA").unwrap())
            .join("ABarthel/little_navmap_db");
        for path in [dir.clone(), dir.join("little_navmap_navigraph.sqlite")] {
            let path = Some(path.to_string_lossy().to_string());
            let cat = tauri::async_runtime::block_on(super::local_catalog(
                path.clone(),
                "local".into(),
                Some("LPPR".into()),
            ))
            .unwrap();
            for (list, arrival) in [("sids", false), ("stars", true)] {
                let options = cat[list]
                    .as_array()
                    .unwrap()
                    .iter()
                    .filter(|v| v["runway_name"] == "17");
                let mut traced = 0;
                for option in options {
                    let name = option["name"].as_str().unwrap();
                    let legs = tauri::async_runtime::block_on(super::local_procedure(
                        "local".into(),
                        path.clone(),
                        "LPPR".into(),
                        name.into(),
                        "17".into(),
                        arrival,
                    ))
                    .unwrap();
                    if !legs.is_empty() {
                        traced += 1;
                    }
                }
                println!("LPPR 17: {traced} drawable {list}");
                assert!(traced > 0);
            }
        }
        for choice in ["local", "scenery"] {
            let v = super::view(choice, None, None, None, 30., Some("LPPT".into())).unwrap();
            assert!(v.points.iter().any(|a| a.kind == "fix"));
            let g = super::ground(choice, None, "LPPT").unwrap();
            println!(
                "{choice}: {} {:?}, {} facilities and {} runways",
                v.source,
                v.cycle,
                v.points.len(),
                g["runways"].as_array().unwrap().len()
            );
        }
    }
}
