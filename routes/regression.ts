export const day = 86400000;
export const week = day*7;
export type Weather = {temperature:number;rain:number};
export const mean=(a:number[])=>a.reduce((s,x)=>s+x,0)/a.length;

export function features(date:number,history:number[],weather?:Weather){
  const angle=2*Math.PI*date/(365.2425*day);
  return [1,Math.sin(angle),Math.cos(angle),Math.sin(2*angle),Math.cos(2*angle),
    history[history.length-1],mean(history.slice(-4)),mean(history.slice(-12)),
    ...(weather?[weather.temperature,Math.log1p(weather.rain)]:[])];
}

// Ridge regression with training-only standardisation and an unpenalised intercept.
export function fit(xs:number[][],ys:number[]){
  const width=xs[0].length;
  const centers=xs[0].map((_,i)=>i?mean(xs.map(x=>x[i])):0);
  const scales=centers.map((m,i)=>Math.sqrt(mean(xs.map(x=>(x[i]-m)**2)))||1);
  const normalize=(x:number[])=>x.map((v,i)=>(v-centers[i])/scales[i]);
  const rows=xs.map(normalize);
  const matrix=centers.map((_,i)=>[
    ...centers.map((_,j)=>rows.reduce((sum,x)=>sum+x[i]*x[j],0)+(i===j&&i?10:0)),
    rows.reduce((sum,x,k)=>sum+x[i]*ys[k],0)
  ]);
  for(let i=0;i<width;i++){
    const pivot=matrix[i][i];
    matrix[i]=matrix[i].map(v=>v/pivot);
    for(let j=0;j<width;j++){
      if(i===j)continue;
      const factor=matrix[j][i];
      matrix[j]=matrix[j].map((v,k)=>v-factor*matrix[i][k]);
    }
  }
  return (input:number[])=>Math.max(0,normalize(input).reduce((sum,x,i)=>sum+x*matrix[i][width],0));
}

export function summarize(temp:number[],rain:number[]):Weather{
  if(temp.length!==7||rain.length!==7||![...temp,...rain].every(Number.isFinite))throw Error("Incomplete weather");
  return {temperature:mean(temp),rain:mean(rain)*7};
}
