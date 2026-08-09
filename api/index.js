const mongoose = require("mongoose");
const path = require("path");
try {
  require("dotenv").config({ path: path.join(__dirname, "../server/.env") });
} catch (e) {}

const { createApp } = require("../server/index");
const { connect } = require("../server/db");

let appInstance = null;

module.exports = async (req, res) => {
  if (mongoose.connection.readyState !== 1 && process.env.MONGO_URI) {
    try {
      await connect(process.env.MONGO_URI);
    } catch (err) {
      console.error("MongoDB Connection Error:", err);
    }
  }

  if (!appInstance) {
    appInstance = createApp();
  }

  return appInstance(req, res);
};
