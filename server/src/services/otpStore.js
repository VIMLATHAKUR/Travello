const { getRedisClient, isRedisEnabled } = require("../config/redis");

const memoryStore = new Map();

const toPayload = (item) => ({
  otpHash: item.otpHash,
  expiresAt: item.expiresAt,
  attempts: Number(item.attempts || 0),
});

const saveRideOtp = async ({ rideId, otpHash, expiresAt }) => {
  const ttlSeconds = Math.max(1, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const payload = JSON.stringify({ otpHash, expiresAt: new Date(expiresAt).toISOString(), attempts: 0 });

  if (isRedisEnabled()) {
    const client = getRedisClient();
    await client.set(`ride:otp:${rideId}`, payload, "EX", ttlSeconds);
    return;
  }

  memoryStore.set(rideId.toString(), {
    otpHash,
    expiresAt: new Date(expiresAt).toISOString(),
    attempts: 0,
  });
};

const getRideOtp = async (rideId) => {
  const key = `ride:otp:${rideId}`;
  if (isRedisEnabled()) {
    const client = getRedisClient();
    const raw = await client.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return toPayload(parsed);
  }

  const item = memoryStore.get(rideId.toString());
  if (!item) return null;
  if (new Date(item.expiresAt) < new Date()) {
    memoryStore.delete(rideId.toString());
    return null;
  }
  return toPayload(item);
};

const incrementRideOtpAttempts = async (rideId) => {
  const current = await getRideOtp(rideId);
  if (!current) return;

  const nextAttempts = current.attempts + 1;
  const expiresAtMs = new Date(current.expiresAt).getTime();
  const ttlSeconds = Math.max(1, Math.ceil((expiresAtMs - Date.now()) / 1000));

  if (isRedisEnabled()) {
    const client = getRedisClient();
    await client.set(
      `ride:otp:${rideId}`,
      JSON.stringify({
        otpHash: current.otpHash,
        expiresAt: current.expiresAt,
        attempts: nextAttempts,
      }),
      "EX",
      ttlSeconds,
    );
    return;
  }

  memoryStore.set(rideId.toString(), {
    otpHash: current.otpHash,
    expiresAt: current.expiresAt,
    attempts: nextAttempts,
  });
};

const clearRideOtp = async (rideId) => {
  if (isRedisEnabled()) {
    const client = getRedisClient();
    await client.del(`ride:otp:${rideId}`);
    return;
  }
  memoryStore.delete(rideId.toString());
};

module.exports = {
  saveRideOtp,
  getRideOtp,
  incrementRideOtpAttempts,
  clearRideOtp,
};
