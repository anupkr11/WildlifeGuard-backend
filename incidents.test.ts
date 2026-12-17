import { provision } from "./routes/access.js";
import {compare} from "./routes/outlook.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import sharp from "sharp";
import app from "./app.js";
import Incident, {categories} from "./models/Incident.js";
import { forecast } from "./routes/forecast.js";

test("weather model uses prior observations and compares against rolling baseline",()=>{
  const weather=Array.from({length:51},(_,i)=>({temperature:(i*17)%23,rain:4}));
  const counts=Array.from({length:52},(_,i)=>i<2?0:weather[i-2].temperature);
  const result=compare(counts,weather,Date.UTC(2026,0,1));
  assert.ok(result.mae<result.baseline);
  assert.equal(result.weather,weather[50]);
  assert.ok(Number.isFinite(result.estimate));
});

test("sparse areas are suppressed, recent reports have double weight",()=>{
  const now = Date.now();
  const rows = [1,2,8,10,32,60,90].map(days=>({location:{coordinates:[79.7,29.1]},observedAt:new Date(now-days*86400000)}));
  assert.deepEqual(forecast(rows.slice(0,2),now),[]);
  assert.equal(forecast(rows.slice(0,4),now)[0].estimate,null);
  assert.deepEqual(forecast(rows,now),[{lat:29,lng:79,total:6,recent:4,estimate:0.625,level:"Elevated"}]);
});

test("private evidence, duplicate handling, review transitions and public aggregation",async t=>{
  const db = "wg_test_"+randomUUID().replaceAll("-","");
  await mongoose.connect("mongodb://127.0.0.1:27017/"+db,{serverSelectionTimeoutMS:3000});
  t.after(async()=>{if(mongoose.connection.name===db)await mongoose.connection.dropDatabase();await mongoose.disconnect()});
  await Incident.init();
  const password=randomUUID();

  await provision("ranger",password,"reviewer");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>{server.close()});
  await new Promise(resolve=>server.once("listening",()=>resolve(true)));
  const url="http://127.0.0.1:"+(server.address() as {port:number}).port+"/incidents";
  const login=async(name:string)=>{
    const result=await fetch(url+"/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,password})});
    assert.equal(result.status,200);
    return {Authorization:"Bearer "+(await result.json()).token,"Content-Type":"application/json"};
  };
  const pending=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lat:20,lng:40,notes:"test report",category:categories[0],observedAt:new Date()})});
  assert.equal(pending.status,503);
  await provision("manager",password,"admin");
  const auth=await login("manager");
  const ranger=await login("ranger");
  const stream=await fetch(url+"/review/events",{headers:ranger});
  const reader=stream.body!.getReader();
  await reader.read();
  const post=(body:object)=>fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const report={category:categories[0],observedAt:new Date(),lat:29.522,lng:79.311,notes:"private evidence of snare"};
  const photo=async(background:string)=>"data:image/jpeg;base64,"+(await sharp({create:{width:50,height:40,channels:3,background}}).jpeg().toBuffer()).toString("base64");
  assert.equal((await post({...report,lat:95})).status,400);
  assert.equal((await post({...report,photo:"data:image/jpeg;base64,bad"})).status,400);
  const first={...report,photo:await photo("red")};
  for(const body of [first,first,{...report,photo:await photo("blue")},report,report]){
    assert.equal((await post(body)).status,202);
  }
  assert.match(new TextDecoder().decode((await reader.read()).value),/refresh/);
  await reader.cancel();
  const queue=url+"/review?status=Pending";
  assert.equal((await fetch(queue)).status,401);
  const {items}=await (await fetch(queue,{headers:auth})).json();
  assert.equal(items.length,4);
  assert.match(items[0].flags[0],/hunting/);
  assert.equal((await fetch(url+"/review/"+items[0]._id,{method:"PATCH",headers:ranger,body:JSON.stringify({status:"Resolved"})})).status,403);
  await fetch(url+"/review/session",{method:"DELETE",headers:ranger});
  assert.equal((await fetch(queue,{headers:ranger})).status,401);
  assert.equal(items.filter(i=>i.duplicateOf).length,1);
  assert.deepEqual(await (await fetch(url+"/risk")).json(),[]);
  for(const row of items){
    const patch=(status:string)=>fetch(url+"/review/"+row._id,{method:"PATCH",headers:auth,body:JSON.stringify({status})});
    assert.equal((await patch("Resolved")).status,409);
    assert.equal((await patch(row.duplicateOf?"Rejected":"Verified")).status,204);
    if(!row.duplicateOf) assert.equal((await patch("Resolved")).status,204);
  }
  assert.deepEqual(await (await fetch(url+"/risk")).json(),[{lat:29,lng:79,total:3,recent:3,estimate:null,level:"Limited data"}]);
});
