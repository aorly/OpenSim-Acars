import {useLayoutEffect,useState} from "react";
import {MoonStar,Sunrise} from "lucide-react";
import "../styles/flightDeck.css";

export function useDeviceFlag(key:string) {
  const [enabled,set]=useState(()=>{try{return localStorage.getItem(key)==="1"}catch{return false}});
  function change(next:boolean){
    set(next);
    try{localStorage.setItem(key,next?"1":"0")}catch{/* session only */}
  }
  return [enabled,change] as const;
}

export function useDisplayMode(base:"light"|"dark") {
  const [night,setNight]=useDeviceFlag("opensim.night.v1");
  const theme=night?"dark":base;
  useLayoutEffect(()=>{
    const root=document.documentElement;
    root.dataset.theme=theme;
    root.toggleAttribute("data-night",night);
    return ()=>{root.removeAttribute("data-night")};
  },[theme,night]);
  return {theme,night,setNight};
}

export function NightSwitch({night,setNight}:ReturnType<typeof useDisplayMode>){
  const Icon=night?Sunrise:MoonStar;
  return <button type="button" className={"icon-btn deck-night"+(night?" active":"")}
    aria-label="Night flying" aria-pressed={night}
    title={night?"Restore regular brightness":"Night flying · dim the display"}
    onClick={()=>setNight(!night)}><Icon aria-hidden="true" size={17}/></button>;
}
