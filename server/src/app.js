const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const { RedisStore } = require("rate-limit-redis");
const mongoose = require("mongoose");

const authRoutes = require("./routes/authRoutes");
const rideRoutes = require("./routes/rideRoutes");
const geoRoutes = require("./routes/geoRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const notFound = require("./middlewares/notFound");
const errorHandler = require("./middlewares/errorHandler");
const { metricsRegistry, metricsMiddleware } = require("./observability/metrics");
const { getRedisClient, isRedisEnabled, isRedisHealthy } = require("./config/redis");

const app = express();

const allowedOrigin = process.env.CLIENT_URL || "http://localhost:5173";

app.use(helmet());
app.use(cors({ origin: allowedOrigin, credentials: true }));
app.use(express.json({ limit: "10kb" }));
app.use(morgan("dev"));
app.use(metricsMiddleware);

const buildApiRateLimiter = () => {
  const baseConfig = {
    windowMs: 15 * 60 * 1000,
    max: 300,
    message: "Too many requests. Please try again later.",
  };

  if (!isRedisEnabled()) {
    return rateLimit(baseConfig);
  }

  const redisClient = getRedisClient();
  return rateLimit({
    ...baseConfig,
    standardHeaders: true,
    legacyHeaders: false,
    store: new RedisStore({
      sendCommand: (...args) => redisClient.call(...args),
    }),
  });
};

app.use("/api", buildApiRateLimiter());

app.get("/health", (_req, res) => {
  res.status(200).json({ success: true, message: "Server is running" });
});

app.get("/health/live", (_req, res) => {
  res.status(200).json({ success: true, status: "live" });
});

app.get("/health/ready", (_req, res) => {
  const isDbReady = mongoose.connection.readyState === 1;
  const redisEnabled = isRedisEnabled();
  const redisReady = redisEnabled ? isRedisHealthy() : true;
  const isReady = isDbReady && redisReady;
  res.status(isReady ? 200 : 503).json({
    success: isReady,
    status: isReady ? "ready" : "not_ready",
    dbReady: isDbReady,
    redisEnabled,
    redisReady,
  });
});

app.get("/metrics", async (_req, res, next) => {
  try {
    res.set("Content-Type", metricsRegistry.contentType);
    const metrics = await metricsRegistry.metrics();
    res.status(200).send(metrics);
  } catch (error) {
    next(error);
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/rides", rideRoutes);
app.use("/api/geo", geoRoutes);
app.use("/api/payments", paymentRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
