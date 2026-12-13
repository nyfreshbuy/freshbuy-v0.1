import express from "express";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import DriverApplication from "../models/driver_application.js";
import { requireLogin } from "../middlewares/auth.js";

export function validateApplication(body = {}) {
  const bounded = (value, max) => typeof value === "string" && value.trim().length <= max ? value.trim() : "";
  const name = bounded(body.name, 80);
  const rawPhone = bounded(body.phone, 30);
  let phone = rawPhone.replace(/[\s()+.-]/g, "");
  if (phone.length === 11 && phone.startsWith("1")) phone = phone.slice(1);
  const area = bounded(body.area, 120);
  const availability = bounded(body.availability ?? "", 300);
  if (!name || !area || !/^\d{7,15}$/.test(phone) || body.consent !== true ||
      (body.availability != null && (typeof body.availability !== "string" || body.availability.trim().length > 300))) return null;
  return { name, phone, area, availability };
}

// The public endpoint only receives applications. It never creates a user or grants driver access.
export function createApplicationRouter(Model = DriverApplication) {
  const router = express.Router();
  router.post("/", rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false,
    message: { success: false, message: "提交过于频繁，请稍后重试或拨打 9297070098。" } }), async (req, res) => {
    const data = validateApplication(req.body);
    if (!data) return res.status(400).json({ success: false, message: "请填写有效的姓名、联系电话、配送区域，并确认联系授权。" });
    try {
      // Repeated submissions do not overwrite an existing applicant's information or review status.
      await Model.updateOne({ phone: data.phone }, { $setOnInsert: { ...data, status: "pending", consentAt: new Date() } }, { upsert: true, runValidators: true });
    } catch (error) {
      if (error.code !== 11000) return res.status(503).json({ success: false, message: "暂时无法提交，请稍后重试或拨打 9297070098。" });
    }
    // Same response for new and existing applications; do not expose application/account existence.
    return res.status(202).json({ success: true, message: "申请已收到。如已提交过，我们会继续处理原申请。工作人员将电话联系核实资料；通过后提供登录方式并安排配送。" });
  });
  return router;
}

export function createAdminApplicationRouter(Model = DriverApplication) {
  const router = express.Router();
  router.use(requireLogin, (req, res, next) => req.user.role === "admin" ? next() : res.status(403).json({ success: false, message: "需要管理员权限" }));
  router.get("/", async (req, res) => {
    const page = Math.max(1, Math.min(10000, parseInt(req.query.page, 10) || 1));
    const status = req.query.status || "pending";
    if (!["pending", "contacted", "closed"].includes(status)) return res.status(400).json({ success: false, message: "状态无效" });
    try {
      const filter = { status };
      const [applications, total] = await Promise.all([
        Model.find(filter).sort({ createdAt: -1 }).skip((page - 1) * 20).limit(20).select("name phone area availability status createdAt").lean(),
        Model.countDocuments(filter),
      ]);
      res.json({ success: true, applications, page, total });
    } catch { res.status(503).json({ success: false, message: "申请加载失败" }); }
  });
  router.patch("/:id", async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id) || !["pending", "contacted", "closed"].includes(req.body?.status)) return res.status(400).json({ success: false, message: "参数无效" });
    try {
      const item = await Model.findByIdAndUpdate(req.params.id, { $set: { status: req.body.status, reviewedBy: req.user.id } }, { new: true, runValidators: true });
      if (!item) return res.status(404).json({ success: false, message: "申请不存在" });
      res.json({ success: true });
    } catch { res.status(503).json({ success: false, message: "保存失败" }); }
  });
  return router;
}
