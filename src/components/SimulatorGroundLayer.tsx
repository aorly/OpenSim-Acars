import {useEffect,useState} from "react";
import {loadPreferences} from "../services/preferences";
import {invoke} from "@tauri-apps/api/core";

type XY=[number,number];
interface Stand {pos:XY;radius:number;number:number;kind:number;name:number}
interface Ground {
  origin:XY;
  points:Record<number,XY>;
  stands:Record<number,Stand>;
  names:Record<number,string>;
  paths:{kind:number;start:number;end:number;width:number;center_line:boolean;name_index:number}[];
  runways:{lat:number;lon:number;heading:number;length:number;width:number}[];
}
interface Props { database:string|null; live:boolean; airport:string; refresh:number; range:number; project:(lon:number,lat:number)=>{x:number;y:number} }

export function GroundLayer({airport,refresh,range,project,database,live}:Props){
  const [data,setData]=useState<Ground|null>(null);
  const [outlines,setOutlines]=useState<{kind:string;polygons:XY[][][]}[]>([]);
  useEffect(()=>{
    let current=true;
    setOutlines([]);
    invoke<typeof outlines>("sim_scenery_outlines",{ident:airport,community:loadPreferences(localStorage).sceneryFolder||null}).then(result=>{if(current)setOutlines(result);}).catch(()=>{});
    return ()=>{current=false};
  },[airport,refresh]);
  const [message,setMessage]=useState("Reading airport layout…");
  useEffect(()=>{
    let current=true;
    setData(null);setMessage("Reading airport layout…");
    async function read(){
      if(database){
        try{return await invoke<Ground>("local_ground",{path:localStorage.getItem("lnm-db-path"),choice:database,ident:airport});}
        catch(error){if(!live)throw error;}
      }
      return invoke<Ground>("sim_airport_ground",{ident:airport});
    }
    read().then(result=>{
      if(current){setData(result);setMessage("");}
    },error=>{if(current)setMessage(String(error));});
    return ()=>{current=false;};
  },[airport,refresh,database,live]);
  if(!data)return <text x="12" y="426" fill="currentColor" fontSize="12" role="status">{airport} · {message}</text>;
  const scale=210/(range*1852);
  const origin=project(data.origin[1],data.origin[0]);
  const xy=([east,north]:XY)=>({x:origin.x+east*scale,y:origin.y-north*scale});
  const segments=data.paths.flatMap((p,i)=>{
    const a=data.points[p.start], b=p.kind===3?data.stands[p.end]?.pos:data.points[p.end];
    if(!a||!b||![1,3,4,5,8].includes(p.kind))return [];
    const start=xy(a),end=xy(b);
    return [{i,p,start,end,length:Math.hypot(end.x-start.x,end.y-start.y),name:data.names[p.name_index]}];
  });
  const labels:{x:number;y:number;name:string}[]=[];
  if(range<=10)for(const {start,end,length,name,p} of [...segments].sort((a,b)=>b.length-a.length)){
    const x=(start.x+end.x)/2,y=(start.y+end.y)/2;
    if(!name?.trim()||![1,4,8].includes(p.kind)||length<0.25||x<15||x>625||y<12||y>426)continue;
    if(labels.some(l=>Math.hypot(l.x-x,l.y-y)<(l.name===name?115:21)))continue;
    labels.push({x,y,name});
  }
  return <g aria-label={airport+" ground layout"}>
    {outlines.map((o,i)=><path key={i} d={o.polygons.flat().map(r=>"M"+r.map(([lon,lat])=>{const p=project(lon,lat);return p.x.toFixed(2)+","+p.y.toFixed(2)}).join("L")+"Z").join("")} fill={o.kind==="Terminal"?"#4a6779":"#585e70"} fillRule="evenodd" stroke="#99aab7" strokeWidth=".55" strokeLinejoin="round"><title>{o.kind} · estimated model outline</title></path>)}
    {segments.filter(s=>s.p.kind!==8).map(({i,start,end,p})=><line key={i} x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke={p.kind===5?"#985f59":"#545963"} strokeWidth={Math.max(.7,p.width*scale)} strokeLinecap="round"/>)}
    {range<=2&&segments.filter(s=>s.p.center_line||s.p.kind===8).map(({i,start,end})=><line key={i} x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="#f4c664" strokeWidth=".85"/> )}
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
    {labels.map(l=><g key={l.name+l.x+","+l.y} transform={`translate(${l.x} ${l.y})`}><rect x={-(l.name.length*3.1+3)} y="-6" width={l.name.length*6.2+6} height="12" rx="2" fill="#222530" stroke="#e9b955" strokeWidth=".7"/><text y="3" textAnchor="middle" fill="#ffda77" fontSize="9" fontWeight="bold">{l.name}</text></g>)}
  </g>;
}
