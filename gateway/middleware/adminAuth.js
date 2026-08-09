const crypto = require("crypto");

function safeEqual(a, b) {
  const left = Buffer.from(a || "");
  const right = Buffer.from(b || "");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function adminAuth(req, res, next) {
  const header = req.get("authorization") || "";
  if (!header.startsWith("Basic ")) {
    res.set("WWW-Authenticate", 'Basic realm="Gateway Admin"');
    return res.status(401).json({ error: "Admin authentication required" });
  }

  const credentials = Buffer.from(header.slice(6), "base64").toString("utf8");
  const sep = credentials.indexOf(":");
  const username = sep >= 0 ? credentials.slice(0, sep) : "";
  const password = sep >= 0 ? credentials.slice(sep + 1) : "";

  if (
    !safeEqual(username, process.env.ADMIN_USERNAME) ||
    !safeEqual(password, process.env.ADMIN_PASSWORD)
  ) {
    return res.status(401).json({ error: "Invalid admin credentials" });
  }
  next();
}

module.exports = adminAuth;
