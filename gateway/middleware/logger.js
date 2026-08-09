function logger(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    const key = req.apiKeyLabel || "no-key";
    console.log(`${req.method} ${req.path} — ${res.statusCode} — ${ms}ms — [${key}]`);
  });
  next();
}

module.exports = logger;
