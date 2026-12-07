import type { StyleSpecification } from "maplibre-gl";
export const OPEN_MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
export function aviationColors(dark: boolean) {
  return dark ? { land:"#19152d",water:"#0d0a1c",border:"#443959",airport:"#272139",runway:"#9690ad",route:"#c7b9ff",track:"#84c959",waypoint:"#ff8299" }
    : { land:"#f5f4fa",water:"#e0e1ef",border:"#b7b2c9",airport:"#e5e2ef",runway:"#78748a",route:"#230c93",track:"#397624",waypoint:"#b32343" };
}
/** Preserve geography/attribution, omit street clutter and label/font requests. */
export function quietBasemapStyle(style: StyleSpecification, dark: boolean): StyleSpecification {
  const c=aviationColors(dark);
  const layers=style.layers.filter(layer => layer.type === "background" || (layer.type !== "symbol" && /^(water|waterway|boundary_2|aeroway)/.test(layer.id))).map(layer => {
    const airport=layer.id.startsWith("aeroway");
    if(layer.type === "background") return {...layer,paint:{...layer.paint,"background-color":c.land}};
    if(layer.type === "fill") return {...layer,paint:{...layer.paint,"fill-color":airport?c.airport:c.water}};
    if(layer.type === "line") return {...layer,paint:{...layer.paint,"line-color":airport?c.runway:layer.id.startsWith("boundary")?c.border:c.water}};
    return layer;
  });
  const used=new Set(layers.flatMap(layer => "source" in layer ? [layer.source] : []));
  const {sprite:_sprite,glyphs:_glyphs,...rest}=style;
  return {...rest,sources:Object.fromEntries(Object.entries(style.sources).filter(([id])=>used.has(id))),layers};
}
export function buildAviationStyle(dark: boolean, pmtilesUrl: string|null, _cartoKey: string|null=null): StyleSpecification|string {
  if(!pmtilesUrl) {
    const c=aviationColors(dark);
    // Inline style loads before remote TileJSON/tiles; route overlays must not wait on a provider.
    return {version:8,sources:{openmaptiles:{type:'vector',url:'https://tiles.openfreemap.org/planet',attribution:'OpenFreeMap © OpenMapTiles Data from OpenStreetMap'}},layers:[
      {id:'background',type:'background',paint:{'background-color':c.land}},
      {id:'water',type:'fill',source:'openmaptiles','source-layer':'water',filter:['==','$type','Polygon'],paint:{'fill-color':c.water}},
      {id:'waterway',type:'line',source:'openmaptiles','source-layer':'waterway',paint:{'line-color':c.water,'line-width':1}},
      {id:'boundary_2',type:'line',source:'openmaptiles','source-layer':'boundary',filter:['==','admin_level',2],paint:{'line-color':c.border,'line-width':1}},
      {id:'aeroway-area',type:'fill',source:'openmaptiles','source-layer':'aeroway',filter:['==','$type','Polygon'],paint:{'fill-color':c.airport}},
      {id:'aeroway-line',type:'line',source:'openmaptiles','source-layer':'aeroway',filter:['==','$type','LineString'],paint:{'line-color':c.runway,'line-width':2}}
    ]};
  }
  const c=aviationColors(dark);
  return {version:8,sources:{basemap:{type:"vector",url:`pmtiles://${pmtilesUrl}`}},layers:[
    {id:"background",type:"background",paint:{"background-color":c.water}},
    {id:"land-fill",type:"fill",source:"basemap","source-layer":"earth",paint:{"fill-color":c.land}},
    {id:"water",type:"fill",source:"basemap","source-layer":"water",paint:{"fill-color":c.water}}
  ]};
}
