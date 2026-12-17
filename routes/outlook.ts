import {features,fit,mean,summarize,week,day,type Weather} from "./regression.js";

type Cell={lat:number;lng:number;estimate:number|null;level:string};
type Row={observedAt:Date;location?:{coordinates:number[]}};
type Daily={temperature_2m_mean:number[];precipitation_sum:number[]};
const date=(ts:number)=>new Date(ts).toISOString().slice(0,10);

async function history(c:Cell,end:number){
  const query=new URLSearchParams({latitude:String(c.lat+0.5),longitude:String(c.lng+0.5),
    daily:"temperature_2m_mean,precipitation_sum",timezone:"UTC",start_date:date(end-51*week),end_date:date(end-1)});
  const res=await fetch("https://archive-api.open-meteo.com/v1/archive?"+query,{signal:AbortSignal.timeout(4500)});
  if(!res.ok)throw Error("Weather unavailable");
  const {daily}:{daily:Daily}=await res.json();
  return Array.from({length:51},(_,i)=>summarize(daily.temperature_2m_mean.slice(7*i,7*i+7),daily.precipitation_sum.slice(7*i,7*i+7)));
}

export function compare(counts:number[],weather:Weather[],end:number){
  // Use a two-week lag to allow for publication delays in weather archives.
  const input=(i:number)=>features(end+(i-52)*week,counts.slice(0,i),weather[i-2]);
  const xs=counts.map((_,i)=>i).slice(12).map(input);
  const ys=counts.slice(12);
  const predict=fit(xs.slice(0,-8),ys.slice(0,-8));
  const errors=ys.slice(-8).map((y,i)=>{
    const k=44+i;
    const base=(mean(counts.slice(k-4,k))+mean(counts.slice(k-12,k-4)))/2;
    return [Math.abs(y-predict(input(k))),Math.abs(y-base)];
  });
  const mae=mean(errors.map(e=>e[0]));
  const baseline=mean(errors.map(e=>e[1]));
  const estimate=fit(xs,ys)(input(52));
  return {mae,baseline,estimate,weather:weather[50]};
}

const cache=new Map<string,{until:number;data:Promise<Weather[]>}>();
export async function enhance(cells:Cell[],rows:Row[],now:number){
  const end=Math.floor(now/day)*day;
  const byArea=new Map<string,number[]>();
  for(const row of rows){
    if(!row.location)continue;
    const i=Math.floor((row.observedAt.getTime()-end)/week)+52;
    if(i<0||i>=52)continue;
    const [lng,lat]=row.location.coordinates.map(Math.floor);
    const key=lat+","+lng;
    const counts=byArea.get(key)??Array(52).fill(0);
    counts[i]++;
    byArea.set(key,counts);
  }
  const enabled=cells.filter(c=>c.estimate!==null).slice(0,5);
  await Promise.all(enabled.map(async c=>{
    const key=c.lat+","+c.lng;
    const counts=byArea.get(key);
    if(!counts||counts.filter(Boolean).length<20||!counts.slice(0,8).some(Boolean))return;
    try{
      const id=key+","+end;
      for(const [k,v] of cache)if(v.until<now)cache.delete(k);
      if(!cache.has(id))cache.set(id,{until:now+3600000,data:history(c,end-week)});
      const series=await cache.get(id)!.data;
      const result=compare(counts,series,end);
      const useModel=result.mae<result.baseline;
      Object.assign(c,{model:{mae:result.mae,baseline:result.baseline,weather:result.weather,useModel}});
      if(useModel){
        c.estimate=result.estimate;
        c.level=c.estimate>=1?"High":c.estimate>=0.5?"Elevated":"Lower";
      }
    }catch{ /* Keep the transparent baseline when archive coverage is incomplete. */ }
  }));
  return cells.sort((a,b)=>(b.estimate??-1)-(a.estimate??-1));
}
