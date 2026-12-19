import type {GroundLayout} from './groundLayout';

type Point=[number,number];
type Edge={a:number;b:number;name:string;length:number};
export function taxiNetwork(layout:GroundLayout){
  const nodes:Point[]=[], edges:Edge[]=[], ids=new Map<string,number>();
  const stands=new Map<string,Point[]>(), runways=new Map<string,Point>();
  const named=new Set<string>();
  const first=layout.layers.taxiways[0]?.geometry;
  const scale=Math.cos((first?.type==='LineString'?first.coordinates[0][1]:0)*Math.PI/180);
  const [lon,lat]=first?.type==='LineString'?first.coordinates[0]:[0,0];
  const xy=([x,y]:number[]):Point=>[(x-lon)*111320*scale,(y-lat)*111320];
  const lngLat=([x,y]:Point):Point=>[lon+x/(111320*scale),lat+y/111320];
  function node(p:number[]){
    const key=p.join(',');
    let id=ids.get(key);
    if(id===undefined){id=nodes.push(xy(p))-1;ids.set(key,id);}
    return id;
  }
  for(const f of layout.layers.taxiways){
    if(f.geometry.type!=='LineString')continue;
    const label=String(f.properties?.name??'').trim();
    const name=/^(Parking connector|Unnamed ground path|Taxiways?)$/i.test(label)?'':label;
    if(name)named.add(name);
    const line=f.geometry.coordinates;
    for(let i=1;i<line.length;i++){
      const a=node(line[i-1]),b=node(line[i]);
      if(a!==b)edges.push({a,b,name,length:distance(nodes[a],nodes[b])});
    }
  }
  for(const f of layout.layers.stands){
    const label=String(f.properties?.name??'').trim();
    if(!label||label==='Unnamed stand'||f.geometry.type!=='Point')continue;
    const list=stands.get(label)??[];
    list.push(xy(f.geometry.coordinates));stands.set(label,list);
  }
  for(const f of layout.layers.runways){
    if(f.geometry.type!=='LineString')continue;
    const line=f.geometry.coordinates;
    const ends=String(f.properties?.name??'').split('/').map(x=>x.trim().toUpperCase().replace(/^(\d)([LRC]?)$/,'0$1$2'));
    if(ends.length===2){runways.set(ends[0],xy(line[0]));runways.set(ends[1],xy(line[line.length-1]));}
  }
  const sort=(a:string,b:string)=>a.localeCompare(b,'en',{numeric:true});
  return {nodes,edges,xy,lngLat,runways,stands,taxiways:[...named].sort(sort),gates:[...stands.keys()].sort(sort)};
}
type Network=ReturnType<typeof taxiNetwork>;
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Project onto a recorded segment. Crossing lines are connected only at shared vertices.
function project(net:Network,p:Point,limit:number){
  let best:{edge:Edge;point:Point}|undefined;
  for(const edge of net.edges){
    const a=net.nodes[edge.a],b=net.nodes[edge.b],dx=b[0]-a[0],dy=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(edge.length**2)));
    const point:Point=[a[0]+t*dx,a[1]+t*dy];
    const d=distance(point,p);
    if(d<limit){best={edge,point};limit=d;}
  }
  return best;
}
export function suggestTaxi(net:Network,inbound:boolean,stand:string,runway:string,position:Point|null,route=""){
  const requested=route.trim().toUpperCase().split(/[ ,;>→-]+/).filter(Boolean);
  const gates=net.stands.get(stand.trim());
  const gate=gates?.length===1?gates[0]:null;
  const end=inbound?gate:net.runways.get(runway);
  if(!end)return {error:inbound?'Select a unique recorded stand.':'Select a recorded departure runway.'};
  const origin=position?net.xy(position):inbound?null:gate;
  if(!origin)return {error:inbound?'Waiting for an aircraft position on the ground.':'Select a stand or connect the simulator on the ground.'};
  const start=project(net,origin,position?65:25),finish=project(net,end,inbound?25:350);
  if(!start||!finish)return {error:'No nearby connected taxi path. Enter the route manually.'};
  const points=[...net.nodes,start.point,finish.point],from=points.length-2,to=from+1;
  const graph=points.map(()=>[] as {id:number;cost:number;name:string}[]);
  function link(a:number,b:number,name:string){
    const cost=distance(points[a],points[b]);
    if(requested.length && cost>0.5 && name && !requested.includes(name.toUpperCase()))return;
    graph[a].push({id:b,cost,name});graph[b].push({id:a,cost,name});
  }
  for(const e of net.edges) link(e.a,e.b,e.name);
  for(const [id,p] of [[from,start],[to,finish]] as const){
    link(id,p.edge.a,p.edge.name);link(id,p.edge.b,p.edge.name);
  }
  if(start.edge===finish.edge)link(from,to,start.edge.name);
  const costs=points.map(()=>Infinity),prev=new Map<number,{id:number;name:string}>();
  costs[from]=0;
  const open=new Set([from]);
  while(open.size){
    let u=-1;
    for(const id of open)if(u<0||costs[id]<costs[u])u=id;
    if(u===to)break;
    open.delete(u);
    for(const edge of graph[u]){
      const cost=costs[u]+edge.cost;
      if(cost>=costs[edge.id])continue;
      costs[edge.id]=cost;
      prev.set(edge.id,{id:u,name:edge.cost>0.5?edge.name:''});
      open.add(edge.id);
    }
  }
  if(!prev.has(to))return {error:'These paths do not connect. Enter the route manually.'};
  if(costs[to]<5)return {error:'Already near the selected endpoint.'};
  const segments:string[]=[],names:string[]=[],path:Point[]=[points[to]];
  for(let id=to;id!==from;){
    const step=prev.get(id)!;
    segments.unshift(step.name);
    if(step.name&&step.name!==names[0])names.unshift(step.name);
    id=step.id;path.unshift(points[id]);
  }
  if(requested.length && names.join(' ').toUpperCase()!==requested.join(' '))return {error:'Taxiways do not match a connected path in this order.'};
  return {path,segments,coordinates:path.map(net.lngLat),names,metres:Math.round(costs[to]),from:position?'Aircraft':stand,to:inbound?stand:'RWY '+runway+' vicinity'};
}

export type TaxiMapRoute={icao:string;inbound:boolean;coordinates:Point[];segments?:string[];label:string;preview:boolean};
export function taxiOrigin(raw:string):Point|null {
  if(!raw)return null;
  try {
    const p=JSON.parse(raw);
    if(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90)return [p[0],p[1]];
  } catch { /* Older notes have no recorded position. */ }
  return null;
}

function distanceToSegment(p:Point,a:Point,b:Point){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
export function taxiProgress(net:Network,route:Pick<TaxiMapRoute,'coordinates'|'segments'>,position:Point){
  if(!route.segments || route.coordinates.length!==route.segments.length+1 || !position.every(Number.isFinite))return null;
  const p=net.xy(position),points=route.coordinates.map(net.xy);
  const legs=route.segments.map((name,i)=>({name,i,d:distanceToSegment(p,points[i],points[i+1])}))
    .filter(leg=>distance(points[leg.i],points[leg.i+1])>1).sort((a,b)=>a.d-b.d);
  const best=legs[0];
  if(!best || best.d>28 || !best.name)return null;
  if(net.edges.some(e=>e.name!==best.name && distanceToSegment(p,net.nodes[e.a],net.nodes[e.b])<best.d+8))return null;
  let start=best.i,end=best.i+1;
  while(start>0 && route.segments[start-1]===best.name)start--;
  while(end<route.segments.length && route.segments[end]===best.name)end++;
  const next=route.segments.slice(end).find(Boolean);
  let turn='';
  if(next && end<points.length-1){
    const a=points[end-1],b=points[end],c=points[end+1];
    const x=b[0]-a[0],y=b[1]-a[1],u=c[0]-b[0],v=c[1]-b[1];
    if(Math.hypot(x,y)>1 && Math.hypot(u,v)>1){
      const angle=Math.atan2(x*v-y*u,x*u+y*v)*180/Math.PI;
      turn=Math.abs(angle)<20?'Ahead':Math.abs(angle)>150?'Reverse':angle>0?'Left':'Right';
    }
  }
  // Distance along the drawn centreline, not a straight line to the junction.
  const a=points[best.i],b=points[best.i+1];
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const fraction=Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
  let remainingM=(1-fraction)*Math.hypot(dx,dy);
  let nextM=remainingM;
  for(let i=best.i+1;i<points.length-1;i++){
    const length=distance(points[i],points[i+1]);
    remainingM+=length;
    if(i<end) nextM+=length;
  }
  return {current:best.name,next,turn,remainingM:Math.round(remainingM),nextM:next?Math.round(nextM):null,coordinates:route.coordinates.slice(start,end+1)};
}
