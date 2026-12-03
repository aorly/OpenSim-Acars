//! Dedicated read-only WASM channel. NaN means the simulator variable does not exist.
use libloading::Library;
use std::{collections::HashMap, ffi::{c_char,c_void}, time::{Duration,Instant}};
type Map = unsafe extern "system" fn(*mut c_void,*const c_char,u32)->i32;
type Define = unsafe extern "system" fn(*mut c_void,u32,u32,u32,f32,u32)->i32;
type Request = unsafe extern "system" fn(*mut c_void,u32,u32,u32,u32,u32,u32,u32,u32)->i32;
const CHANNEL:u32=20; const DEFINITION:u32=200; const REQUEST:u32=200;
pub struct ReadOnlyLVars { names:Vec<String>, last_seen:Option<Instant>, sequence:Option<u32>, values:HashMap<String,f64> }
fn schema_hash(names:&[String])->u32 {
    names.iter().flat_map(|n|n.bytes().chain(std::iter::once(0))).fold(2166136261,|hash,b|(hash^b as u32).wrapping_mul(16777619))
}
impl ReadOnlyLVars {
    pub unsafe fn attach(lib:&Library,handle:*mut c_void,names:&[&str])->Option<Self> {
        let map=*lib.get::<Map>(b"SimConnect_MapClientDataNameToID").ok()?;
        let define=*lib.get::<Define>(b"SimConnect_AddToClientDataDefinition").ok()?;
        let request=*lib.get::<Request>(b"SimConnect_RequestClientData").ok()?;
        if map(handle,c"OpenSimACARS.ReadOnly.LVars.V1".as_ptr(),CHANNEL)!=0 ||
            define(handle,DEFINITION,0,16+8*names.len() as u32,0.,0)!=0 {return None;}
        // Only fresh ON_SET packets; cached client data must not prove a running module.
        if request(handle,CHANNEL,REQUEST,DEFINITION,3,0,0,0,0)!=0 {return None;}
        Some(Self {names:names.iter().map(|n|n.to_string()).collect(),last_seen:None,sequence:None,values:HashMap::new()})
    }
    pub fn stale(&self)->bool {self.last_seen.is_some()&&!self.fresh()}
    pub fn fresh(&self)->bool {self.last_seen.is_some_and(|t|t.elapsed()<Duration::from_secs(3))}
    pub fn merge(&self,values:&mut HashMap<String,f64>) {
        if self.fresh() {for name in &self.names {values.remove(name);}values.extend(self.values.clone());}
    }
    pub fn receive(&mut self,packet:&[u8]) {
        if packet.len()!=56+8*self.names.len() {return;}
        let u32_at=|i:usize|u32::from_le_bytes(packet[i..i+4].try_into().unwrap());
        if u32_at(12)!=REQUEST || u32_at(40)!=1 || u32_at(44)!=self.names.len() as u32 || u32_at(52)!=schema_hash(&self.names) {return;}
        let sequence=u32_at(48);
        if self.sequence==Some(sequence) {return;}
        self.sequence=Some(sequence);self.last_seen=Some(Instant::now());self.values.clear();
        for (i,name) in self.names.iter().enumerate() {
            let offset=56+8*i;let value=f64::from_le_bytes(packet[offset..offset+8].try_into().unwrap());
            if value.is_finite() {self.values.insert(name.clone(),value);}
        }
    }
}
#[cfg(test)] mod tests {
    use super::*;
    #[test] fn checks_schema_unknown_values_and_heartbeat() {
        let mut b=ReadOnlyLVars{names:vec!["Present".into(),"Missing".into()],last_seen:None,sequence:None,values:HashMap::new()};
        let mut packet=vec![0u8;72];
        for (i,v) in [(12,REQUEST),(40,1),(44,2),(48,1),(52,schema_hash(&b.names))] {packet[i..i+4].copy_from_slice(&v.to_le_bytes());}
        packet[56..64].copy_from_slice(&0f64.to_le_bytes());packet[64..72].copy_from_slice(&f64::NAN.to_le_bytes());
        b.receive(&packet);assert!(b.fresh());assert_eq!(b.values.get("Present"),Some(&0.));assert!(!b.values.contains_key("Missing"));
        let mut values=HashMap::from([("Missing".into(),1.),("Other".into(),2.)]);b.merge(&mut values);assert!(!values.contains_key("Missing"));assert_eq!(values.get("Other"),Some(&2.));
        b.last_seen=Some(Instant::now()-Duration::from_secs(4));b.receive(&packet);assert!(!b.fresh());
        let mut fallback=HashMap::from([("Present".into(),1.)]);b.merge(&mut fallback);assert_eq!(fallback.get("Present"),Some(&1.));assert!(!fallback.contains_key("Missing"));
        packet[48..52].copy_from_slice(&2u32.to_le_bytes());packet[52..56].copy_from_slice(&0u32.to_le_bytes());b.receive(&packet);assert!(!b.fresh());
        packet[52..56].copy_from_slice(&schema_hash(&b.names).to_le_bytes());b.receive(&packet);assert!(b.fresh());
        b.receive(&packet[..71]);assert_eq!(b.sequence,Some(2));
    }
}
