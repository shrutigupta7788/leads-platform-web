const mongoose = require("mongoose");
const path = require("path");
try {
  require("dotenv").config({ path: path.join(__dirname, "../server/.env") });
} catch (e) {}

const { createApp } = require("../server/index");
const { connect } = require("../server/db");

let appInstance = null;
let lastDbError = null;

module.exports = async (req, res) => {
  if (mongoose.connection.readyState !== 1 && process.env.MONGO_URI) {
    try {
      await connect(process.env.MONGO_URI);
      lastDbError = null;
    } catch (err) {
      lastDbError = err.message || String(err);
      console.error("MongoDB Connection Error:", err);
    }
  }

  if (!appInstance) {
    appInstance = createApp();
  }

  req.lastDbError = lastDbError;
  req.hasMongoUri = Boolean(process.env.MONGO_URI);

  return appInstance(req, res);
};
