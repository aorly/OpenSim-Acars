use libloading::Library;
use std::{collections::{HashMap, HashSet}, ffi::{c_char,c_void,CString}, time::{Duration,Instant,SystemTime,UNIX_EPOCH}};

type Map = unsafe extern "system" fn(*mut c_void,*const c_char,u32)->i32;
type Define = unsafe extern "system" fn(*mut c_void,u32,u32,u32,f32,u32)->i32;
type Request = unsafe extern "system" fn(*mut c_void,u32,u32,u32,u32,u32,u32,u32,u32)->i32;
type Set = unsafe extern "system" fn(*mut c_void,u32,u32,u32,u32,u32,*const c_void)->i32;
const COMMAND:u32=10; const RESPONSE:u32=11; const PRIVATE_COMMAND:u32=12; const PRIVATE_RESPONSE:u32=13; const VALUES:u32=14;
const PRIVATE_COMMAND_DEF:u32=103; const COMMAND_DEF:u32=100; const RESPONSE_DEF:u32=101; const PRIVATE_RESPONSE_DEF:u32=102;
const RESPONSE_REQ:u32=100; const PRIVATE_RESPONSE_REQ:u32=101; const VALUE_BASE:u32=1000;
const HEADER:usize=40;

pub struct MobiFlightBridge {
    handle:*mut c_void, map:Map, define:Define, request:Request, set:Set,
    name:String, names:Vec<String>, slots:Vec<String>, registered:bool, available:HashSet<String>, enumerating:HashSet<String>,
    listed:bool, last_ping:Instant, last_list:Instant, last_seen:Option<Instant>,
}

impl MobiFlightBridge {
    pub unsafe fn attach(lib:&Library,handle:*mut c_void,names:&[&str])->Option<Self> {
        let mut bridge=Self {handle,map:*lib.get::<Map>(b"SimConnect_MapClientDataNameToID").ok()?,
            define:*lib.get::<Define>(b"SimConnect_AddToClientDataDefinition").ok()?,
            request:*lib.get::<Request>(b"SimConnect_RequestClientData").ok()?,set:*lib.get::<Set>(b"SimConnect_SetClientData").ok()?,
            name:format!("OpenSimACARS_{}_{}",std::process::id(),SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_millis()),
            names:names.iter().map(|s|s.to_string()).collect(),slots:Vec::new(),registered:false,available:HashSet::new(),enumerating:HashSet::new(),listed:false,
            last_ping:Instant::now()-Duration::from_secs(10),last_list:Instant::now(),last_seen:None};
        if !bridge.channel("MobiFlight.Command",COMMAND) || !bridge.channel("MobiFlight.Response",RESPONSE) {return None;}
        if (bridge.define)(handle,COMMAND_DEF,0,1024,0.,0)!=0 || (bridge.define)(handle,RESPONSE_DEF,0,256,0.,0)!=0 {return None;}
        // Request every response write, including repeated identical Pongs.
        (bridge.request)(handle,RESPONSE,RESPONSE_REQ,RESPONSE_DEF,3,0,0,0,0);
        bridge.tick(&mut HashMap::new()); Some(bridge)
    }
    unsafe fn channel(&self,name:&str,id:u32)->bool {
        CString::new(name).map(|name|(self.map)(self.handle,name.as_ptr(),id)==0).unwrap_or(false)
    }
    unsafe fn send(&self,id:u32,command:&str) {
        let mut buffer=[0u8;1024];let bytes=command.as_bytes();if bytes.len()>=buffer.len(){return;}
        buffer[..bytes.len()].copy_from_slice(bytes);
        (self.set)(self.handle,id,if id==PRIVATE_COMMAND {PRIVATE_COMMAND_DEF}else{COMMAND_DEF},0,0,1024,buffer.as_ptr().cast());
    }
    pub unsafe fn tick(&mut self,values:&mut HashMap<String,f64>) {
        if self.last_seen.is_none_or(|t|t.elapsed()>Duration::from_secs(15)){values.clear();}
        if self.last_ping.elapsed()>=Duration::from_secs(5) {
            if self.registered {self.send(PRIVATE_COMMAND,"MF.Ping");}
            else {self.send(COMMAND,"MF.Ping");self.send(COMMAND,&format!("MF.Clients.Add.{}",self.name));}
            self.last_ping=Instant::now();
        }
        if self.registered&&self.last_list.elapsed()>=Duration::from_secs(30) {
            self.send(PRIVATE_COMMAND,"MF.LVars.List");self.last_list=Instant::now();
        }
    }
    pub fn status(&self)->&'static str {
        if !self.registered {"waiting_for_wasm"} else if !self.listed {if self.last_list.elapsed()>Duration::from_secs(20){"stale"}else{"enumerating"}}
        else if self.last_seen.is_none_or(|t|t.elapsed()>Duration::from_secs(15)){"stale"}else{"ready"}
    }
    pub unsafe fn receive(&mut self,packet:&[u8],values:&mut HashMap<String,f64>) {
        if packet.len()<HEADER{return;}
        let request=u32::from_le_bytes(packet[12..16].try_into().unwrap());
        if request==RESPONSE_REQ||request==PRIVATE_RESPONSE_REQ {
            let payload=&packet[HEADER..];let end=payload.iter().position(|b|*b==0).unwrap_or(payload.len());
            let Ok(text)=std::str::from_utf8(&payload[..end])else{return;};
            if std::env::var("OPENSIM_ACARS_DIAGNOSTICS").as_deref()==Ok("1") {eprintln!("MF_RESPONSE {request} {text}");}
            if !self.registered&&text==format!("MF.Clients.Add.{}.Finished",self.name) {
                if !self.channel(&format!("{}.Command",self.name),PRIVATE_COMMAND)||!self.channel(&format!("{}.Response",self.name),PRIVATE_RESPONSE)||!self.channel(&format!("{}.LVars",self.name),VALUES){return;}
                (self.define)(self.handle,PRIVATE_COMMAND_DEF,0,1024,0.,0);
                (self.define)(self.handle,PRIVATE_RESPONSE_DEF,0,256,0.,0);
                (self.request)(self.handle,PRIVATE_RESPONSE,PRIVATE_RESPONSE_REQ,PRIVATE_RESPONSE_DEF,3,0,0,0,0);
                self.registered=true;self.send(PRIVATE_COMMAND,"MF.Ping");
                self.send(PRIVATE_COMMAND,"MF.LVars.List");self.last_list=Instant::now();
            } else if request==PRIVATE_RESPONSE_REQ {
                if text=="MF.Pong" {self.last_seen=Some(Instant::now());}
                else if text=="MF.LVars.List.Start" {self.enumerating.clear();}
                else if text=="MF.LVars.List.End" {
                    self.available=std::mem::take(&mut self.enumerating);self.listed=true;self.last_seen=Some(Instant::now());
                    values.retain(|name,_|self.available.contains(name));
                    for name in &self.names {
                        if !self.available.contains(name)||self.slots.contains(name){continue;}
                        let i=self.slots.len();let id=VALUE_BASE+i as u32;
                        (self.define)(self.handle,id,(i as u32)*4,4,0.,0);
                        self.send(PRIVATE_COMMAND,&format!("MF.SimVars.Add.(L:{})",name));
                        self.slots.push(name.clone());
                    }
                    for i in 0..self.slots.len() {
                        let id=VALUE_BASE+i as u32;
                        (self.request)(self.handle,VALUES,id,id,1,0,0,0,0);
                        (self.request)(self.handle,VALUES,id,id,3,0,0,0,0);
                    }
                } else if self.names.iter().any(|name|name==text) {self.enumerating.insert(text.to_string());}
            }
        } else if let Some((index,value))=decode_value(packet) {
            if let Some(name)=self.slots.get(index) {
                if self.listed&&self.available.contains(name) {values.insert(name.clone(),value);self.last_seen=Some(Instant::now());}
            }
        }
    }
}

fn decode_value(packet:&[u8])->Option<(usize,f64)> {
    if packet.len()<HEADER+4{return None;}
    let request=u32::from_le_bytes(packet[12..16].try_into().ok()?);
    let index=request.checked_sub(VALUE_BASE)? as usize;
    let value=f32::from_le_bytes(packet[HEADER..HEADER+4].try_into().ok()?) as f64;
    value.is_finite().then_some((index,value))
}

#[cfg(test)] mod tests {
    use super::*;
    static CALLS:std::sync::Mutex<Vec<String>>=std::sync::Mutex::new(Vec::new());
    unsafe extern "system" fn map(_: *mut c_void,_:*const c_char,_:u32)->i32 {0}
    unsafe extern "system" fn define(_: *mut c_void,id:u32,offset:u32,size:u32,_:f32,_:u32)->i32 {CALLS.lock().unwrap().push(format!("define:{id}:{offset}:{size}"));0}
    unsafe extern "system" fn request(_: *mut c_void,_:u32,_:u32,_:u32,_:u32,_:u32,_:u32,_:u32,_:u32)->i32 {0}
    unsafe extern "system" fn set(_: *mut c_void,id:u32,def:u32,_:u32,_:u32,size:u32,data:*const c_void)->i32 {
        let bytes=std::slice::from_raw_parts(data.cast::<u8>(),size as usize);let end=bytes.iter().position(|b|*b==0).unwrap_or(bytes.len());
        CALLS.lock().unwrap().push(format!("send:{id}:{def}:{}",String::from_utf8_lossy(&bytes[..end])));0
    }
    fn response(id:u32,text:&str)->Vec<u8>{let mut p=vec![0;HEADER+text.len()+1];p[12..16].copy_from_slice(&id.to_le_bytes());p[HEADER..HEADER+text.len()].copy_from_slice(text.as_bytes());p}
    #[test] fn private_handshake_discovers_real_variables_and_keeps_unknowns_out() {
        CALLS.lock().unwrap().clear();
        let mut b=MobiFlightBridge {handle:std::ptr::null_mut(),map,define,request,set,name:"Fixture".into(),names:vec!["Known".into(),"Missing".into()],slots:vec![],registered:false,available:HashSet::new(),enumerating:HashSet::new(),listed:false,last_ping:Instant::now(),last_list:Instant::now(),last_seen:None};
        let mut values=HashMap::new();
        unsafe {
            b.receive(&response(RESPONSE_REQ,"MF.Clients.Add.Fixture.Finished"),&mut values);
            assert!(b.registered);assert!(b.slots.is_empty());
            b.receive(&response(PRIVATE_RESPONSE_REQ,"MF.LVars.List.Start"),&mut values);
            b.receive(&response(PRIVATE_RESPONSE_REQ,"Known"),&mut values);
            b.receive(&response(PRIVATE_RESPONSE_REQ,"MF.LVars.List.End"),&mut values);
            assert_eq!(b.slots,vec!["Known"]);
            let calls=CALLS.lock().unwrap();assert!(calls.iter().any(|c|c=="define:1000:0:4"));assert!(calls.iter().any(|c|c=="send:12:103:MF.SimVars.Add.(L:Known)"));assert!(!calls.iter().any(|c|c.contains("L:Missing")));drop(calls);
            let mut p=vec![0;HEADER+4];p[12..16].copy_from_slice(&VALUE_BASE.to_le_bytes());p[HEADER..].copy_from_slice(&0f32.to_le_bytes());b.receive(&p,&mut values);
            assert_eq!(values.get("Known"),Some(&0.));b.last_seen=Some(Instant::now()-Duration::from_secs(16));b.tick(&mut values);assert!(values.is_empty());assert_eq!(b.status(),"stale");
        }
    }
    #[test] fn reads_four_byte_slots_without_paired_double_corruption() {
        let mut packet=vec![0;HEADER+4];packet[12..16].copy_from_slice(&(VALUE_BASE+7).to_le_bytes());packet[HEADER..].copy_from_slice(&1f32.to_le_bytes());
        assert_eq!(decode_value(&packet),Some((7,1.)));packet[HEADER..].copy_from_slice(&0f32.to_le_bytes());assert_eq!(decode_value(&packet),Some((7,0.)));
        packet[HEADER..].copy_from_slice(&f32::NAN.to_le_bytes());assert_eq!(decode_value(&packet),None);assert_eq!(decode_value(&packet[..HEADER]),None);
    }
}
