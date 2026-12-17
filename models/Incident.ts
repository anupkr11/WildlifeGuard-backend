import mongoose from "mongoose";

export const categories = ["Human–wildlife conflict", "Suspected poaching", "Habitat damage", "Injured animal", "Other"];
const schema = new mongoose.Schema({
  category: { type: String, enum: categories, required: true },
  notes: { type: String, required: true, maxlength: 1200 },
  observedAt: { type: Date, required: true },
  location: {
    type: { type: String, enum: ["Point"], required: true },
    coordinates: { type: [Number], required: true }
  },
  photo: { type: String, select: false },
  fingerprint: String,
  digest: String,
  labels: [String],
  flags: [String],
  audit: [{actor:String,status:String,at:Date}],
  duplicateOf: mongoose.Schema.Types.ObjectId,
  status: { type: String, default: "Pending", enum: ["Pending","Verified","Resolved","Rejected"] }
}, { timestamps: true });
schema.index({location:"2dsphere"});
schema.index({category:1,status:1,observedAt:-1});
schema.index({digest:1},{unique:true,sparse:true});
export default mongoose.model("Incident",schema);
