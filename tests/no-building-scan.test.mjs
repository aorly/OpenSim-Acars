import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("taxi maps never request installed scenery model extraction",()=>{
  const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
  for(const file of ["src/components/LocalNavigationLayer.tsx","src/components/SimulatorGroundLayer.tsx","src-tauri/src/lib.rs","src-tauri/src/scenery/mod.rs","src-tauri/Cargo.toml"]){
    assert.doesNotMatch(read(file),/sim_scenery_outlines|installed-airport-buildings|mod footprints|i_overlay/);
  }
  const ground=read("src/components/SimulatorGroundLayer.tsx");
  assert.match(ground,/sim_airport_ground/);
  assert.match(ground,/local_ground/);
  assert.match(read("src/components/TaxiPlanner.tsx"),/suggestTaxi/);
});
