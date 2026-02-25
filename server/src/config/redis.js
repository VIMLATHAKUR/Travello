const Redis = require("ioredis");

let redisClient;

const getRedisClient = () => {
  if (redisClient !== undefined) return redisClient;

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    redisClient = null;
    return redisClient;
  }

  redisClient = new Redis(redisUrl, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: false,
  });

  redisClient.on("error", (error) => {
    console.error("Redis connection error:", error.message);
  });

  return redisClient;
};

const isRedisEnabled = () => Boolean(getRedisClient());
const isRedisHealthy = () => {
  const client = getRedisClient();
  if (!client) return false;
  return client.status === "ready" || client.status === "connect";
};

module.exports = { getRedisClient, isRedisEnabled, isRedisHealthy };
