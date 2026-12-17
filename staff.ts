import "dotenv/config";
import mongoose from "mongoose";
import {provision} from "./routes/access.js";
const [name,role]=process.argv.slice(2);
if(!process.env.STAFF_PASSWORD)throw Error("Set STAFF_PASSWORD for this command only");
await mongoose.connect(process.env.MONGO_URI!);
try {await provision(name,process.env.STAFF_PASSWORD,role);console.log("Staff account saved. Previous sessions revoked.")}
finally {await mongoose.disconnect()}
