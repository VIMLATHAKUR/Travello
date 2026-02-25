const dotenv = require("dotenv");
const http = require("http");
const mongoose = require("mongoose");
dotenv.config();

const app = require("./app");
const connectDB = require("./config/db");
const setupSocketServer = require("./realtime/socketServer");

const PORT = process.env.PORT || 5000;
const allowedOrigin = process.env.CLIENT_URL || "http://localhost:5173";

const startServer = async () => {
  await connectDB();
  const httpServer = http.createServer(app);
  setupSocketServer(httpServer, allowedOrigin);

  httpServer.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });

  const gracefulShutdown = async (signal) => {
    console.log(`${signal} received. Closing server gracefully...`);

    httpServer.close(async () => {
      try {
        await mongoose.connection.close();
        console.log("MongoDB connection closed");
      } catch (error) {
        console.error("Error while closing MongoDB connection:", error.message);
      }
      process.exit(0);
    });

    setTimeout(() => process.exit(1), 10000);
  };

  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
};

startServer();
