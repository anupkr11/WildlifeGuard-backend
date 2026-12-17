import {writeFile} from "node:fs/promises";
import {features,fit,mean,summarize,week,day} from "./routes/regression.js";
const start=Date.UTC(2019,0,7);
const split=Date.UTC(2025,0,6);
const end=Date.UTC(2025,11,29);
async function download(url:string){
  const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error("Dataset fetch failed "+response.status);
  return response.json();
}
const calls=await download("https://data.cityofnewyork.us/resource/fuhs-xmg2.json?%24select=date_and_time_of_initial,species_status&%24limit=50000");
if(calls.length>=50000)throw Error("Paginate before retraining");
const counts=Array((end-start)/week).fill(0);
for(const call of calls){
  const i=Math.floor((Date.parse(call.date_and_time_of_initial?.slice(0,10))-start)/week);
  if(i>=0&&i<counts.length&&call.species_status==="Native")counts[i]++;
}
const {daily}=await download("https://archive-api.open-meteo.com/v1/archive?latitude=40.75&longitude=-73.98&start_date=2019-01-01&end_date=2025-12-31&daily=temperature_2m_mean,precipitation_sum&timezone=America%2FNew_York");
const xs:number[][]=[],ys:number[]=[],baseline:number[]=[];
for(let i=12;i<counts.length;i++){
  const date=start+i*week;
  // Weather from the previous complete week, never the target week.
  const j=(date-Date.UTC(2019,0,1))/day-7;
  const weather=summarize(daily.temperature_2m_mean.slice(j,j+7),daily.precipitation_sum.slice(j,j+7));
  xs.push(features(date,counts.slice(0,i),weather));
  ys.push(counts[i]);
  baseline.push(mean(counts.slice(i-4,i)));
}
const cut=(split-start)/week-12;
const predict=fit(xs.slice(0,cut),ys.slice(0,cut));
const mae=(predicted:number[])=>Number(mean(ys.slice(cut).map((y,i)=>Math.abs(y-predicted[i]))).toFixed(2));
const metrics={records:counts.reduce((a,b)=>a+b),trainWeeks:cut,testWeeks:ys.length-cut,
  mae:mae(xs.slice(cut).map(predict)),baseline:mae(baseline.slice(cut))};
console.log(metrics);
await writeFile("routes/benchmark.json",JSON.stringify(metrics,null,2)+"\n");
