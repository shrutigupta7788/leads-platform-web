const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../server/.env") });

const { createApp } = require("../server/index");
const { connect } = require("../server/db");

let appInstance = null;
let isConnected = false;

module.exports = async (req, res) => {
  if (!isConnected && process.env.MONGO_URI) {
    try {
      await connect(process.env.MONGO_URI);
      isConnected = true;
    } catch (err) {
      console.error("MongoDB Connection Error:", err);
    }
  }

  if (!appInstance) {
    appInstance = createApp();
  }

  return appInstance(req, res);
};
