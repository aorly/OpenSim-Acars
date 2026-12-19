import type {GroundLayout} from "./groundLayout";
type XY=[number,number];
export function surfaceSummary(layout:GroundLayout,own:XY,traffic:XY[],span?:number|null,hold?:XY|null){
 const valid=(p:number[])=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
 if(!valid(own))return {gates:[],contacts:[],holdM:null};
 const scale=Math.cos(own[1]*Math.PI/180)*111120;
 const dist=(a:number[],b:number[])=>Math.hypot((((a[0]-b[0]+540)%360)-180)*scale,(a[1]-b[1])*111120);
 const contacts=traffic.filter(p=>valid(p)&&dist(own,p)>5&&dist(own,p)<5500);
 const gates=layout.layers.stands.flatMap(f=>{
   if(f.geometry.type!=="Point"||!valid(f.geometry.coordinates))return [];
   const pos=f.geometry.coordinates;
   const radius=Number(f.properties?.radius);
   const diameter=radius>0&&radius<=160?2*radius:null;
   return [{name:String(f.properties?.name??"Stand"),pos,diameter,meters:Math.round(dist(own,pos)),busy:false,
     fits:span&&Number.isFinite(span)&&span>0&&diameter!=null?span<=diameter:null}];
 }).filter(g=>g.meters<=5000).sort((a,b)=>a.meters-b.meters);
 for(const p of contacts){
   let best=Infinity,idx=-1;
   gates.forEach((g,i)=>{const d=dist(g.pos,p);if(d<best&&d<=Math.min(35,(g.diameter??30)/2)){idx=i;best=d;}});
   if(idx>=0)gates[idx].busy=true;
 }
 const holdM=hold&&valid(hold)?Math.round(dist(own,hold)):null;
 return {gates,contacts,holdM};
}
