const ApiKey = require("../ApiKey");

async function apiKeyAuth(req, res, next) {
  const key = req.headers["x-api-key"];
  if (!key) {
    return res.status(401).json({ error: "Missing X-API-Key header" });
  }

  const record = await ApiKey.findOne({ key, active: true });
  if (!record) {
    return res.status(401).json({ error: "Invalid or inactive API key" });
  }

  // track last used
  record.lastUsedAt = new Date();
  await record.save();

  req.apiKeyLabel = record.label;
  next();
}

module.exports = apiKeyAuth;
