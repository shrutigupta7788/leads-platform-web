const mongoose = require("mongoose");

const apiKeySchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    key: { type: String, required: true, unique: true },
    active: { type: Boolean, default: true },
    lastUsedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ApiKey", apiKeySchema);
