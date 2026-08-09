const mongoose = require("mongoose");
const dns = require("dns");

const connect = async (uri) => {
  const dnsServers = (process.env.DNS_SERVERS || "")
    .split(",")
    .map((server) => server.trim())
    .filter(Boolean);

  if (dnsServers.length) dns.setServers(dnsServers);

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });

  console.log("MongoDB connected");
  console.log("Database:", mongoose.connection.name);
  console.log("Host:", mongoose.connection.host);
};

const disconnect = () => mongoose.disconnect();

module.exports = { connect, disconnect };
