import {useEffect,useState} from "react";
import {invoke} from "@tauri-apps/api/core";

type XY=[number,number];
interface Stand {pos:XY;radius:number;number:number;kind:number;name:number}
interface Ground {
  origin:XY;
  points:Record<number,XY>;
  stands:Record<number,Stand>;
  paths:{kind:number;start:number;end:number;width:number}[];
  runways:{lat:number;lon:number;heading:number;length:number;width:number}[];
}
interface Props { airport:string; refresh:number; range:number; project:(lon:number,lat:number)=>{x:number;y:number} }

export function GroundLayer({airport,refresh,range,project}:Props){
  const [data,setData]=useState<Ground|null>(null);
  const [message,setMessage]=useState("Reading airport layout…");
  useEffect(()=>{
    let current=true;
    setData(null);setMessage("Reading airport layout…");
    invoke<Ground>("sim_airport_ground",{ident:airport}).then(result=>{
      if(current){setData(result);setMessage("");}
    },error=>{if(current)setMessage(String(error));});
    return ()=>{current=false;};
  },[airport,refresh]);
  if(!data)return <text x="12" y="426" fill="currentColor" fontSize="12" role="status">{airport} · {message}</text>;
  const scale=210/(range*1852);
  const origin=project(data.origin[1],data.origin[0]);
  const xy=([east,north]:XY)=>({x:origin.x+east*scale,y:origin.y-north*scale});
  return <g aria-label={airport+" ground layout"}>
    {data.paths.map((path,i)=>{
      if(![1,3,4,5].includes(path.kind))return null;
      const a=data.points[path.start],b=path.kind===3?data.stands[path.end]?.pos:data.points[path.end];
      if(!a||!b)return null;
      const start=xy(a),end=xy(b);
      return <line key={i} x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke={path.kind===5?"#b76b63":"#b58d50"} strokeWidth={Math.max(.7,path.width*scale)} strokeDasharray={path.kind===5?"3 2":undefined}/>;
    })}
    {data.runways.map((r,i)=>{
      const p=project(r.lon,r.lat),width=r.width*scale,length=r.length*scale;
      if(width<=0||length<=0)return null;
      return <rect key={i} x={-width/2} y={-length/2} width={width} height={length} transform={`translate(${p.x} ${p.y}) rotate(${r.heading})`} fill="#687888" stroke="currentColor" strokeWidth=".8"><title>Runway · {Math.round(r.length)} × {Math.round(r.width)} m</title></rect>;
    })}
    {Object.entries(data.stands).map(([id,s])=>{
      if(s.kind===13)return null;
      const p=xy(s.pos),label=(s.name>=12&&s.name<=37?String.fromCharCode(65+s.name-12):"")+s.number;
      return <g key={id}><title>Stand {label}</title><circle cx={p.x} cy={p.y} r={Math.max(1.3,s.radius*scale)} fill="none" stroke="#4299a2"/>{range<=.5&&<text x={p.x+2} y={p.y-2} fontSize="7" fill="currentColor">{label}</text>}</g>;
    })}
  </g>;
}
