import mongoose from "mongoose";

const schema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 80 },
  phone: { type: String, required: true, unique: true },
  area: { type: String, required: true, maxlength: 120 },
  availability: { type: String, default: "", maxlength: 300 },
  status: { type: String, enum: ["pending", "contacted", "closed"], default: "pending" },
  consentAt: { type: Date, required: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });
export default mongoose.model("DriverApplication", schema);
