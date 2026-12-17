import mongoose from "mongoose";
import {randomBytes, createHash, scrypt, timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
import type {RequestHandler} from "express";
import {EventEmitter} from "node:events";

export const changes = new EventEmitter();
const derive = promisify(scrypt);
const digest = (key:string)=>createHash("sha256").update(key).digest("hex");
const Staff = mongoose.model("Staff",new mongoose.Schema({
  name:{type:String,unique:true,required:true}, salt:String, password:String,
  role:{type:String,enum:["admin","reviewer"],required:true}, revision:String
}));
const Session = mongoose.model("DeskSession",new mongoose.Schema({
  token:{type:String,unique:true},name:String,revision:String,expires:{type:Date,expires:0}
}));

export async function provision(name:string,password:string,role:string) {
  if(!/^[a-z0-9_-]{3,40}$/.test(name)||password.length<14||password.length>128||!["admin","reviewer"].includes(role)) throw Error("Invalid name, role or password length");
  const salt=randomBytes(16).toString("hex");
  const key=await derive(password,salt,64) as Buffer;
  await Staff.updateOne({name},{$set:{salt,password:key.toString("hex"),role,revision:randomBytes(16).toString("hex")}},{upsert:true});
  await Session.deleteMany({name});
}

export async function staffed(){
  return Boolean(await Staff.exists({role:"admin"}));
}

export const login:RequestHandler=async(req,res)=>{
  const {name,password}=req.body??{};
  if(typeof name!=="string"||typeof password!=="string"||password.length>128){res.sendStatus(400);return}
  const user=await Staff.findOne({name});
  const key=await derive(password,user?.salt??"missing",64) as Buffer;
  if(!user||!timingSafeEqual(key,Buffer.from(user.password,"hex"))){res.sendStatus(401);return}
  const token=randomBytes(32).toString("hex");
  await Session.create({token:digest(token),name,revision:user.revision,expires:new Date(Date.now()+3600000)});
  res.set("Cache-Control","no-store").json({token,role:user.role});
};

export const authorize:RequestHandler=async(req,res,next)=>{
  res.set("Cache-Control","no-store");
  const bearer=req.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if(!bearer){res.sendStatus(401);return}
  const token=digest(bearer);
  const session=await Session.findOne({token,expires:{$gt:new Date()}});
  const user=session && await Staff.findOne({name:session.name,revision:session.revision});
  if(!user){res.sendStatus(401);return}
  res.locals.staff={name:user.name,role:user.role,token};
  next();
};
export const logout:RequestHandler=async(_,res)=>{
  await Session.deleteOne({token:res.locals.staff.token});res.sendStatus(204);
};

// No report data in notifications. Short streams periodically recheck access.
export const events:RequestHandler=(_,res)=>{
  res.writeHead(200,{"Content-Type":"text/event-stream","X-Accel-Buffering":"no"});
  res.write(": ready\n\n");
  const send=()=>res.write("data: refresh\n\n");
  changes.on("report",send);
  const timer=setTimeout(()=>res.end(),25000);
  res.on("close",()=>{clearTimeout(timer);changes.off("report",send)});
};
