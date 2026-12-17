import express from "express";
import { rateLimit } from "express-rate-limit";
import { triage } from "./triage.js";
import { authorize, login, logout, events, changes, staffed } from "./access.js";
import { createHash } from "node:crypto";
import sharp from "sharp";
import Incident, { categories } from "../models/Incident.js";
import { enhance } from "./outlook.js";
import benchmark from "./benchmark.json" with {type:"json"};
import { forecast } from "./forecast.js";

const router = express.Router();
const limit = (count:number) => rateLimit({ windowMs: 60000, limit: count });
const hash = (s:string) => createHash("sha256").update(s).digest();
const day = 86400000;

router.get("/benchmark",(_,res)=>{res.json(benchmark)});
router.get("/risk", limit(60), async (_,res) => {
  const now=Date.now();
  const rows = await Incident.find({
    status: {$in:["Verified","Resolved"]}, category:categories[0],
    observedAt: {$gt:new Date(now-365*day)}, duplicateOf:null
  }).select("observedAt location").lean();
  res.json(await enhance(forecast(rows,now),rows,now));
});

export function similar(a:string,b:string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i=0;i<a.length;i++) if(a[i]!==b[i]) diff++;
  return diff <= 5;
}

router.post("/", limit(10), express.json({limit:"2mb"}), async (req,res) => {
  const {lat,lng,category,notes,photo,observedAt,labels} = req.body ?? {};
  const time = Date.parse(observedAt);
  if (!Number.isFinite(lat) || Math.abs(lat)>=90 || !Number.isFinite(lng) || Math.abs(lng)>=180 ||
    !categories.includes(category) || typeof notes !== "string" || notes.trim().length<8 || notes.length>1200 ||
    typeof observedAt !== "string" || !Number.isFinite(time) || time>Date.now()+60000 || time<Date.now()-365*day ||
    (photo != null && (typeof photo !== "string" || !photo.startsWith("data:image/jpeg;base64,")))) {
    res.status(400).json({error:"Check the coordinates, observation date (past year) and description."}); return;
  }

  if(!await staffed()){
    res.status(503).json({error:"Reporting is paused until a review administrator is configured."});return;
  }
  const location = {type:"Point",coordinates:[lng,lat]};
  let image:string, fingerprint:string, digest:string;
  let duplicateOf;
  if (photo) {
    try {
      const input = sharp(Buffer.from(photo.slice(23),"base64"),{limitInputPixels: 6000000});
      if ((await input.metadata()).format !== "jpeg") throw Error();
      const bytes = await input.rotate().resize({width:1280,height:1280,fit:"inside",withoutEnlargement:true}).jpeg().toBuffer();
      image = "data:image/jpeg;base64,"+bytes.toString("base64");
      digest = hash(image).toString("hex");
      const pixels = await sharp(bytes).resize(9,8,{fit:"fill"}).greyscale().raw().toBuffer();
      fingerprint = Array.from(pixels,(p,i)=> i%9===8 ? "" : Number(p>pixels[i+1]).toString()).join("");
    } catch {
      res.status(400).json({error:"Photo could not be decoded."}); return;
    }
    const nearby = await Incident.find({
      category, status:{$ne:"Rejected"}, duplicateOf:null, fingerprint:{$exists:true},
      location:{$near:{$geometry:location,$maxDistance:2000}},
      observedAt:{$gte:new Date(time-day),$lte:new Date(time+day)}
    }).select("fingerprint").limit(100);
    duplicateOf = nearby.find(item=>similar(item.fingerprint,fingerprint))?._id;
  }
  const hints = photo && Array.isArray(labels) ? labels.filter(x=>typeof x==="string" && /^[a-z ]+ \d{1,3}%$/.test(x)).slice(0,6) : [];
  try {
    await Incident.create({category,notes:notes.trim(),observedAt:new Date(time),location,photo:image,
      fingerprint,digest,duplicateOf,labels:hints,flags:triage(notes)});
    changes.emit("report");
  } catch (e) {
    if ((e as {code?:number}).code !== 11000) throw e;
    // Same response prevents probing whether a private photograph is on file.
  }
  res.status(202).json({received:true});
});

router.post("/login",limit(8),express.json({limit:"2kb"}),login);
router.use("/review",limit(90),authorize);
router.delete("/review/session",logout);
router.get("/review/events",events);
router.get("/review",async(req,res)=>{
  const status = String(req.query.status);
  if (!["Pending","Verified","Rejected","Resolved"].includes(status)) {res.sendStatus(400);return;}
  const page = Math.min(10000,Math.max(0,Number.parseInt(String(req.query.page),10)||0));
  const rows = await Incident.find({status}).select("+photo -digest -fingerprint").sort({createdAt:-1,_id:-1}).skip(page*6).limit(7).lean();
  res.json({items:rows.slice(0,6),more:rows.length>6});
});
router.patch("/review/:id",express.json(),async(req,res)=>{
  const status = req.body?.status;
  if(!/^[0-9a-f]{24}$/.test(req.params.id) || !["Verified","Rejected","Resolved"].includes(status)){
    res.sendStatus(400);return;
  }
  if(status==="Resolved" && res.locals.staff.role!=="admin"){res.sendStatus(403);return}
  // Verifying a flagged report explicitly confirms it as a separate incident.
  const row = await Incident.findOneAndUpdate({_id:req.params.id,status:status==="Resolved"?"Verified":"Pending"},
    {$set:{status},$push:{audit:{actor:res.locals.staff.name,status,at:new Date()}},...(status==="Verified"?{$unset:{duplicateOf:1}}:{})});
  if(row)changes.emit("report");
  res.sendStatus(row?204:409);
});
router.use(((err,req,res,next)=>{
  const code = err.status===413 ? 413 : err.status===400 ? 400 : 500;
  res.status(code).json({error:code===413?"Photo too large.":"Unable to process incident."});
}) as express.ErrorRequestHandler);
export default router;
