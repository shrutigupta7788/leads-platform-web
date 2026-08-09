require("dotenv").config();

const crypto = require("crypto");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { createProxyMiddleware } = require("http-proxy-middleware");
const mongoose = require("mongoose");

const logger = require("./middleware/logger");
const apiKeyAuth = require("./middleware/apiKeyAuth");
const adminAuth = require("./middleware/adminAuth");
const ApiKey = require("./ApiKey");

function validateEnv() {
  const required = ["MONGO_URI", "LEADS_SERVER_URL", "ADMIN_USERNAME", "ADMIN_PASSWORD", "LEADS_SERVER_USERNAME",
  "LEADS_SERVER_PASSWORD",];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing env vars: ${missing.join(", ")}`);
}

async function start() {
  validateEnv();

  await mongoose.connect(process.env.MONGO_URI);
  console.log("Gateway connected to MongoDB");

  console.log("Gateway Database:", mongoose.connection.name);
console.log("Gateway Host:", mongoose.connection.host);
console.log("Leads Server Target:", process.env.LEADS_SERVER_URL);

 const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
  
  app.use(helmet());
  app.use(express.json());
  app.use(logger);

  // Gateway health check — no auth needed
  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      db: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    });
  });

  // Admin routes — manage API keys (Basic Auth)
  const adminRouter = express.Router();
  adminRouter.use(adminAuth);

  adminRouter.get("/keys", async (req, res) => {
    const keys = await ApiKey.find().select("-__v").lean();
    res.json({ keys });
  });

  adminRouter.post("/keys", async (req, res) => {
    const label = typeof req.body.label === "string" ? req.body.label.trim() : "";
    if (!label) return res.status(400).json({ error: "label is required" });

    const key = "sk_" + crypto.randomBytes(24).toString("hex");
    const record = await ApiKey.create({ label, key });
    res.status(201).json({ label: record.label, key: record.key, id: record._id });
  });

  adminRouter.patch("/keys/:id/deactivate", async (req, res) => {
    const record = await ApiKey.findByIdAndUpdate(
      req.params.id,
      { active: false },
      { new: true }
    );
    if (!record) return res.status(404).json({ error: "Key not found" });
    res.json({ id: record._id, label: record.label, active: record.active });
  });

  adminRouter.delete("/keys/:id", async (req, res) => {
    const record = await ApiKey.findByIdAndDelete(req.params.id);
    if (!record) return res.status(404).json({ error: "Key not found" });
    res.json({ success: true });
  });

  app.use("/admin", adminRouter);

  // Sales API — rate limited + API key protected, proxied to leads server
  const salesLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 200,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  });

  const proxy = createProxyMiddleware({
    target: process.env.LEADS_SERVER_URL,
    changeOrigin: true,

    pathRewrite: (path) =>
  `/api/leads${path === "/" ? "" : path}`,
    
    // Forward Basic Auth from leads server env to proxy header
    on: {
      proxyReq: (proxyReq) => {
        const creds = Buffer.from(
          `${process.env.LEADS_SERVER_USERNAME}:${process.env.LEADS_SERVER_PASSWORD}`
        ).toString("base64");
        proxyReq.setHeader("Authorization", `Basic ${creds}`);
        // Remove the API key header before forwarding — backend doesn't know about it
        proxyReq.removeHeader("x-api-key");
      },
     error: (err, req, res) => {
  console.error("Proxy error:", err.message);

  if (!res.headersSent) {
    res.status(502).json({
      error: "Leads server unavailable",
    });
  }
},
    },
  });

  app.use("/api/leads", salesLimiter, apiKeyAuth, proxy);

  // Block everything else
  app.use((req, res) => res.status(404).json({ error: "Not found" }));

  const port = Number(process.env.GATEWAY_PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`API Gateway running on port ${port}`);
  });
}

start().catch((err) => {
  console.error("Gateway failed to start:", err.message);
  process.exit(1);
});
