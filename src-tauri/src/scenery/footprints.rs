use i_overlay::{core::fill_rule::FillRule, float::simplify::SimplifyShape};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::Path,
};

type Point = [f64; 2];
type Matrix = [f64; 16];
type Guid = [u8; 16];
const ID: Matrix = [
    1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.,
];
#[derive(Serialize)]
pub struct Outline {
    kind: String,
    polygons: Polygons,
}
struct Placement {
    id: Guid,
    lon: f64,
    lat: f64,
    heading: f64,
    scale: f64,
}

fn word(b: &[u8], i: usize) -> Option<usize> {
    Some(u32::from_le_bytes(b.get(i..i + 4)?.try_into().ok()?) as usize)
}
fn block(f: &mut File, offset: usize, len: usize) -> Option<Vec<u8>> {
    if len > 32 * 1024 * 1024 || offset.checked_add(len)? as u64 > f.metadata().ok()?.len() {
        return None;
    }
    f.seek(SeekFrom::Start(offset as u64)).ok()?;
    let mut b = vec![0; len];
    f.read_exact(&mut b).ok()?;
    Some(b)
}
fn mul(a: Matrix, b: Matrix) -> Matrix {
    std::array::from_fn(|i| (0..4).map(|k| a[i % 4 + 4 * k] * b[4 * (i / 4) + k]).sum())
}
fn transform(n: &Value) -> Matrix {
    if let Some(a) = n["matrix"].as_array().filter(|a| a.len() == 16) {
        return std::array::from_fn(|i| a[i].as_f64().unwrap_or(ID[i]));
    }
    let v = |key: &str, i: usize, d: f64| n[key][i].as_f64().unwrap_or(d);
    let (x, y, z, w) = (
        v("rotation", 0, 0.),
        v("rotation", 1, 0.),
        v("rotation", 2, 0.),
        v("rotation", 3, 1.),
    );
    let mut m = [
        1. - 2. * (y * y + z * z),
        2. * (x * y + z * w),
        2. * (x * z - y * w),
        0.,
        2. * (x * y - z * w),
        1. - 2. * (x * x + z * z),
        2. * (y * z + x * w),
        0.,
        2. * (x * z + y * w),
        2. * (y * z - x * w),
        1. - 2. * (x * x + y * y),
        0.,
        v("translation", 0, 0.),
        v("translation", 1, 0.),
        v("translation", 2, 0.),
        1.,
    ];
    for i in 0..12 {
        m[i] *= v("scale", i / 4, 1.)
    }
    m
}
// Work in model-local metres. A common winding lets overlapping roof, floor
// and facade faces contribute to the same silhouette. Batch before combining
// detailed meshes to bound the number of intersecting edges in each pass.
type Polygons = Vec<Vec<Vec<Point>>>;
#[derive(Default)]
struct Silhouette {
    triangles: Vec<Vec<Point>>,
    parts: Polygons,
    count: usize,
}
impl Silhouette {
    fn triangle(&mut self, mut p: [Point; 3]) -> Option<()> {
        self.count += 1;
        if self.count > 500_000 {
            return None;
        }
        for coord in p.iter_mut().flatten() {
            *coord = (*coord * 20.).round() / 20.;
        }
        let area =
            (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
        if area.abs() < 0.0001 {
            return Some(());
        }
        if area < 0. {
            p.swap(1, 2);
        }
        self.triangles.push(p.to_vec());
        if self.triangles.len() >= 1024 {
            self.flush();
        }
        Some(())
    }
    fn flush(&mut self) {
        if self.triangles.is_empty() {
            return;
        }
        self.parts
            .extend(self.triangles.simplify_shape(FillRule::NonZero));
        self.triangles.clear();
    }
    fn finish(mut self) -> Polygons {
        self.flush();
        self.parts.simplify_shape(FillRule::NonZero)
    }
}
fn model(b: &[u8], selected_nodes: &[&str]) -> Option<Polygons> {
    let g = b.windows(4).position(|w| w == b"glTF")?;
    let b = &b[g..];
    if word(b, 4)? != 2 || b.get(16..20)? != b"JSON" {
        return None;
    }
    let end = 20 + word(b, 12)?;
    let json = b.get(20..end)?;
    let j: Value = serde_json::from_slice(&json[..json.iter().rposition(|v| *v != 0)? + 1]).ok()?;
    if b.get(end + 4..end + 8)? != b"BIN\0" {
        return None;
    }
    let bin = b.get(end + 8..end + 8 + word(b, end)?)?;
    let nodes = j["nodes"].as_array()?;
    let mut stack: Vec<_> = j["scenes"][j["scene"].as_u64().unwrap_or(0) as usize]["nodes"]
        .as_array()?
        .iter()
        .filter_map(|v| Some((v.as_u64()? as usize, ID)))
        .collect();
    let mut visited = 0;
    let mut silhouette = Silhouette::default();
    while let Some((i, parent)) = stack.pop() {
        visited += 1;
        if visited > nodes.len() {
            return None;
        }
        let n = nodes.get(i)?;
        let m = mul(parent, transform(n));
        if let Some(children) = n["children"].as_array() {
            for c in children {
                stack.push((c.as_u64()? as usize, m));
            }
        }
        if !selected_nodes.is_empty() && !selected_nodes.contains(&n["name"].as_str().unwrap_or(""))
        {
            continue;
        }
        let Some(mesh) = n["mesh"].as_u64() else {
            continue;
        };
        for p in j["meshes"][mesh as usize]["primitives"].as_array()? {
            if p["mode"].as_u64().unwrap_or(4) != 4 {
                continue;
            }
            let mut points = Vec::new();
            let a = &j["accessors"][p["attributes"]["POSITION"].as_u64()? as usize];
            if a["componentType"] != 5126 || a["type"] != "VEC3" {
                continue;
            }
            let v = &j["bufferViews"][a["bufferView"].as_u64()? as usize];
            if v["buffer"] != 0 {
                continue;
            }
            let base = v["byteOffset"].as_u64().unwrap_or(0) as usize;
            let data = bin.get(base..base.checked_add(v["byteLength"].as_u64()? as usize)?)?;
            let off = a["byteOffset"].as_u64().unwrap_or(0) as usize;
            let stride = v["byteStride"].as_u64().unwrap_or(12) as usize;
            let count = a["count"].as_u64()? as usize;
            if stride < 12 || count > 500000 {
                return None;
            }
            for k in 0..count {
                let s = off.checked_add(k.checked_mul(stride)?)?;
                let f = |i| word(data, i).map(|v| f32::from_bits(v as u32) as f64);
                let (x, y, z) = (f(s)?, f(s + 4)?, f(s + 8)?);
                let pt = [
                    // The placed model faces +Z. At heading zero, -X is east and +Z north.
                    -(m[0] * x + m[4] * y + m[8] * z + m[12]),
                    m[2] * x + m[6] * y + m[10] * z + m[14],
                ];
                if pt.iter().all(|v| v.is_finite() && v.abs() < 5000.) {
                    points.push(pt)
                } else {
                    return None;
                }
            }
            let ex = &p["extras"]["ASOBO_primitive"];
            let start = ex["StartIndex"].as_u64().unwrap_or(0) as usize;
            let base_vertex = ex["BaseVertexIndex"].as_u64().unwrap_or(0) as usize;
            let mut indices: Vec<usize> = Vec::new();
            if let Some(ai) = p["indices"].as_u64() {
                let acc = &j["accessors"][ai as usize];
                let v = &j["bufferViews"][acc["bufferView"].as_u64()? as usize];
                if v["buffer"] != 0 {
                    continue;
                }
                let base = v["byteOffset"].as_u64().unwrap_or(0) as usize;
                let data = bin.get(base..base.checked_add(v["byteLength"].as_u64()? as usize)?)?;
                let off = acc["byteOffset"].as_u64().unwrap_or(0) as usize;
                let count = acc["count"].as_u64()? as usize;
                if count > 3000000 {
                    return None;
                }
                let width = match acc["componentType"].as_u64()? {
                    5121 => 1,
                    5123 => 2,
                    5125 => 4,
                    _ => continue,
                };
                let data = data.get(off..off.checked_add(count.checked_mul(width)?)?)?;
                for bytes in data.chunks_exact(width) {
                    let mut raw = [0; 4];
                    raw[..width].copy_from_slice(bytes);
                    indices.push(u32::from_le_bytes(raw) as usize);
                }
            } else {
                indices.extend(0..count);
            }
            let available = indices.get(start..)?;
            let n = ex["PrimitiveCount"]
                .as_u64()
                .map(|n| (n as usize).checked_mul(3))
                .unwrap_or(Some(available.len()))?;
            for tri in available.get(..n)?.chunks_exact(3) {
                silhouette.triangle([
                    *points.get(base_vertex.checked_add(tri[0])?)?,
                    *points.get(base_vertex.checked_add(tri[1])?)?,
                    *points.get(base_vertex.checked_add(tri[2])?)?,
                ])?;
            }
        }
    }
    let rings = silhouette.finish();
    (!rings.is_empty()).then_some(rings)
}
type Models = HashMap<Guid, (String, Polygons)>;
fn parse_bgl(path: &Path, placements: &mut Vec<Placement>, models: &mut Models) -> Option<()> {
    let mut f = File::open(path).ok()?;
    let h = block(&mut f, 0, 56)?;
    if word(&h, 0)? != 0x19920201 || word(&h, 4)? != 56 {
        return None;
    }
    let n = word(&h, 20)?;
    if n > 1024 {
        return None;
    }
    for sec in block(&mut f, 56, n * 20)?.chunks_exact(20) {
        let t = word(sec, 0)?;
        if t != 37 && t != 43 {
            continue;
        }
        let subs = block(&mut f, word(sec, 12)?, word(sec, 16)?)?;
        for sub in subs.chunks_exact(16) {
            let off = word(sub, 8)?;
            let count = word(sub, 4)?;
            if t == 37 {
                let b = block(&mut f, off, word(sub, 12)?)?;
                let mut p = 0;
                for _ in 0..count {
                    let rec = b.get(p..)?;
                    let size = u16::from_le_bytes(rec.get(2..4)?.try_into().ok()?) as usize;
                    if size < 4 {
                        return None;
                    }
                    let r = rec.get(..size)?;
                    p += size;
                    if r.len() != 64 || r[0..2] != [11, 0] {
                        continue;
                    }
                    let scale = f32::from_bits(word(r, 60)? as u32) as f64;
                    if scale > 0. && scale < 100. && placements.len() < 200000 {
                        placements.push(Placement {
                            id: r[44..60].try_into().ok()?,
                            lon: word(r, 4)? as f64 * 360. / 805306368. - 180.,
                            lat: 90. - word(r, 8)? as f64 * 180. / 536870912.,
                            heading: u16::from_le_bytes([r[22], r[23]]) as f64
                                * std::f64::consts::TAU
                                / 65536.,
                            scale,
                        });
                    }
                }
            } else {
                if count > 50000 {
                    return None;
                }
                let table = block(&mut f, off, count * 24)?;
                for e in table.chunks_exact(24) {
                    let pos = off + word(e, 16)?;
                    let len = word(e, 20)?;
                    let header = block(&mut f, pos, len.min(1024))?;
                    let header = String::from_utf8_lossy(&header).to_ascii_lowercase();
                    let Some(name) = header
                        .split("<modelinfo")
                        .nth(1)
                        .and_then(|v| v.split('>').next())
                        .and_then(|v| v.split("name=\"").nth(1))
                        .and_then(|v| v.split('"').next())
                    else {
                        continue;
                    };
                    // TMS Porto groups the Newport Maintenance Center with unrelated objects.
                    // Match its library ID and just the two exterior meshes at the west apron.
                    let porto_maintenance = name == "nghia-dhl"
                        && e[..16]
                            == [
                                0x3e, 0xc2, 0xa1, 0x72, 0xa1, 0x76, 0xcf, 0x41, 0x88, 0x10, 0x75,
                                0xdb, 0x55, 0xdd, 0xeb, 0x86,
                            ];
                    let nodes: &[&str] = if porto_maintenance {
                        &["Cube.006", "Cube.169"]
                    } else {
                        &[]
                    };
                    let kind = if porto_maintenance || name.contains("hangar") {
                        "Hangar"
                    } else if name.contains("terminal") {
                        "Terminal"
                    } else {
                        continue;
                    };
                    if ["interior", "-inter-", "_night", "sign", "light"]
                        .iter()
                        .any(|k| name.contains(k))
                    {
                        continue;
                    }
                    if let Some(h) = block(&mut f, pos, len).and_then(|b| model(&b, nodes)) {
                        models.insert(e[..16].try_into().ok()?, (kind.into(), h));
                    }
                }
            }
        }
    }
    Some(())
}
fn scan(root: &Path) -> Vec<Outline> {
    let mut models = Models::new();
    let mut placed = Vec::new();
    let mut dirs = vec![(root.join("scenery"), 0)];
    while let Some((dir, d)) = dirs.pop() {
        if let Ok(entries) = fs::read_dir(dir) {
            for e in entries.flatten() {
                let p = e.path();
                if let Ok(t) = e.file_type() {
                    if t.is_dir() && d < 6 {
                        dirs.push((p, d + 1));
                    } else if t.is_file()
                        && p.extension()
                            .and_then(|s| s.to_str())
                            .is_some_and(|s| s.eq_ignore_ascii_case("bgl"))
                    {
                        parse_bgl(&p, &mut placed, &mut models);
                    }
                }
            }
        }
    }
    let pieces: Vec<_> = placed
        .iter()
        .filter_map(|p| {
            let (kind, shape) = models.get(&p.id)?;
            let (s, c) = p.heading.sin_cos();
            let mut polygons = shape.clone();
            for ring in polygons.iter_mut().flatten() {
                for point in ring.iter_mut() {
                    let [x, y] = *point;
                    *point = [
                        p.lon + (x * c + y * s) * p.scale / (111120. * p.lat.to_radians().cos()),
                        p.lat + (y * c - x * s) * p.scale / 111120.,
                    ];
                }
                ring.push(ring[0]);
            }
            Some(Outline {
                kind: kind.clone(),
                polygons,
            })
        })
        .collect();
    // Adjacent scenery modules often share a roof or overlap. Outline their combined
    // footprint so the building does not acquire a second perimeter at each seam.
    let mut groups: std::collections::BTreeMap<String, Polygons> = Default::default();
    for piece in pieces {
        groups.entry(piece.kind).or_default().extend(piece.polygons);
    }
    groups
        .into_iter()
        .filter_map(|(kind, pieces)| {
            let mut polygons = pieces.simplify_shape(FillRule::NonZero);
            for polygon in &mut polygons {
                for ring in polygon {
                    if ring.first() != ring.last() {
                        ring.push(ring[0]);
                    }
                }
            }
            (!polygons.is_empty()).then_some(Outline { kind, polygons })
        })
        .collect()
}
#[tauri::command]
pub async fn sim_scenery_outlines(
    ident: String,
    community: Option<String>,
) -> Result<Vec<Outline>, String> {
    if ident.len() != 4 || !ident.bytes().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(vec![]);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let detected = super::detect_msfs_community_folders();
        let roots = community
            .into_iter()
            .filter(|s| Path::new(s).is_absolute())
            .chain(detected);
        for folder in roots {
            if let Ok(entries) = fs::read_dir(folder) {
                for e in entries.flatten() {
                    if e.file_name()
                        .to_string_lossy()
                        .split(|c: char| !c.is_ascii_alphanumeric())
                        .any(|s| s.eq_ignore_ascii_case(&ident))
                    {
                        let shapes = scan(&e.path());
                        if !shapes.is_empty() {
                            return shapes;
                        }
                    }
                }
            }
        }
        vec![]
    })
    .await
    .map_err(|_| "Scenery reader interrupted".into())
}
#[cfg(test)]
mod tests {
    #[test]
    fn union_preserves_courtyard_and_detached_wing() {
        let mut mesh = super::Silhouette::default();
        for [l, b, r, t] in [
            [0., 0., 10., 2.],
            [0., 8., 10., 10.],
            [0., 2., 2., 8.],
            [8., 2., 10., 8.],
            [12., 0., 14., 2.],
        ] {
            mesh.triangle([[l, b], [r, b], [r, t]]).unwrap();
            mesh.triangle([[l, b], [l, t], [r, t]]).unwrap();
            mesh.flush();
        }
        let shapes = mesh.finish();
        assert_eq!(shapes.len(), 2);
        assert!(shapes.iter().any(|poly| poly.len() == 2));
    }
    #[test]
    #[ignore = "requires installed TMS Porto scenery"]
    fn porto_terminal_beside_apron() {
        let path = std::env::var("ACARS_TEST_PORTO").unwrap();
        let shapes = super::scan(std::path::Path::new(&path));
        let extents: Vec<_> = shapes
            .iter()
            .filter(|s| s.kind == "Terminal")
            .map(|s| {
                s.polygons.iter().flatten().flatten().fold(
                    [
                        f64::INFINITY,
                        f64::INFINITY,
                        f64::NEG_INFINITY,
                        f64::NEG_INFINITY,
                    ],
                    |b, p| {
                        [
                            b[0].min(p[0]),
                            b[1].min(p[1]),
                            b[2].max(p[0]),
                            b[3].max(p[1]),
                        ]
                    },
                )
            })
            .collect();
        println!("Porto terminal extents: {extents:?}");
        let hangar = shapes
            .iter()
            .find(|s| s.kind == "Hangar")
            .expect("Porto west apron hangar");
        // Independent check inside the Newport building (OSM way 407996122).
        let (x, y) = (-8.68675, 41.23711);
        let inside = |ring: &Vec<super::Point>| {
            ring.windows(2)
                .filter(|edge| {
                    let ([x1, y1], [x2, y2]) = (edge[0], edge[1]);
                    (y1 > y) != (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1
                })
                .count()
                % 2
                == 1
        };
        assert!(hangar
            .polygons
            .iter()
            .any(|poly| inside(&poly[0]) && !poly.iter().skip(1).any(inside)));
        assert!(hangar
            .polygons
            .iter()
            .flatten()
            .flatten()
            .all(|p| (-8.6876..-8.6859).contains(&p[0]) && (41.2366..41.2377).contains(&p[1])));

        println!(
            "Identified hangars: {}",
            shapes.iter().filter(|s| s.kind == "Hangar").count()
        );
        // The large terminal spans the row of independently placed gate modules.
        assert!(extents
            .iter()
            .any(|b| b[0] < -8.6699 && b[2] > -8.6699 && b[1] < 41.2365 && b[3] > 41.2377));
    }
    #[test]
    #[ignore = "requires local airport scenery"]
    fn installed_buildings() {
        let p = std::env::var("ACARS_TEST_SCENERY").unwrap();
        let shapes = super::scan(std::path::Path::new(&p));
        for kind in ["Hangar", "Terminal"] {
            let n = shapes.iter().filter(|s| s.kind == kind).count();
            println!("{kind}: {n}");
            assert!(n > 0);
        }
        assert!(shapes.iter().all(|s| !s.polygons.is_empty()
            && s.polygons
                .iter()
                .flatten()
                .flatten()
                .all(|p| p[0].is_finite() && p[1].is_finite())));
    }
}
