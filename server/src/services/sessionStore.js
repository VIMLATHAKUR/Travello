const { getRedisClient, isRedisEnabled } = require("../config/redis");

const memoryStore = new Map();
const memoryUserIndex = new Map();

const addMemoryUserIndex = (userId, sessionId) => {
  const key = userId.toString();
  const current = memoryUserIndex.get(key) || new Set();
  current.add(sessionId);
  memoryUserIndex.set(key, current);
};

const removeMemoryUserIndex = (userId, sessionId) => {
  const key = userId.toString();
  const current = memoryUserIndex.get(key);
  if (!current) return;
  current.delete(sessionId);
  if (current.size === 0) memoryUserIndex.delete(key);
};

const setMemorySession = ({ sessionId, userId, refreshTokenHash, ttlSeconds, userAgent, ipAddress }) => {
  const expiresAt = Date.now() + ttlSeconds * 1000;
  memoryStore.set(sessionId, {
    sessionId,
    userId: userId.toString(),
    refreshTokenHash,
    expiresAt,
    isRevoked: false,
    userAgent,
    ipAddress,
    lastUsedAt: Date.now(),
  });
  addMemoryUserIndex(userId, sessionId);
};

const getMemorySession = (sessionId) => {
  const item = memoryStore.get(sessionId);
  if (!item) return null;
  if (Date.now() > item.expiresAt || item.isRevoked) {
    memoryStore.delete(sessionId);
    removeMemoryUserIndex(item.userId, sessionId);
    return null;
  }
  return item;
};

const deleteMemorySession = (sessionId) => {
  const existing = memoryStore.get(sessionId);
  if (existing) removeMemoryUserIndex(existing.userId, sessionId);
  memoryStore.delete(sessionId);
};

const upsertRefreshSession = async ({
  sessionId,
  userId,
  refreshTokenHash,
  ttlSeconds,
  userAgent,
  ipAddress,
}) => {
  const payload = JSON.stringify({
    sessionId,
    userId: userId.toString(),
    refreshTokenHash,
    expiresAt: Date.now() + ttlSeconds * 1000,
    isRevoked: false,
    userAgent: userAgent || "",
    ipAddress: ipAddress || "",
    lastUsedAt: Date.now(),
  });

  if (isRedisEnabled()) {
    const client = getRedisClient();
    await client.set(`session:${sessionId}`, payload, "EX", ttlSeconds);
    await client.sadd(`user:sessions:${userId.toString()}`, sessionId);
    await client.expire(`user:sessions:${userId.toString()}`, ttlSeconds);
    return;
  }
  setMemorySession({ sessionId, userId, refreshTokenHash, ttlSeconds, userAgent, ipAddress });
};

const getSessionById = async (sessionId) => {
  if (isRedisEnabled()) {
    const client = getRedisClient();
    const raw = await client.get(`session:${sessionId}`);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (session.isRevoked || Date.now() > Number(session.expiresAt)) return null;
    return session;
  }
  return getMemorySession(sessionId);
};

const revokeSessionById = async (sessionId) => {
  if (!sessionId) return;
  if (isRedisEnabled()) {
    const client = getRedisClient();
    const existing = await getSessionById(sessionId);
    if (existing) {
      await client.srem(`user:sessions:${existing.userId}`, sessionId);
    }
    await client.del(`session:${sessionId}`);
    return;
  }
  deleteMemorySession(sessionId);
};

const listUserSessions = async (userId) => {
  if (isRedisEnabled()) {
    const client = getRedisClient();
    const ids = await client.smembers(`user:sessions:${userId.toString()}`);
    if (!ids.length) return [];
    const sessions = await Promise.all(ids.map((id) => getSessionById(id)));
    return sessions.filter(Boolean);
  }

  const ids = Array.from(memoryUserIndex.get(userId.toString()) || []);
  return ids.map((id) => getMemorySession(id)).filter(Boolean);
};

const revokeAllUserSessions = async (userId) => {
  const sessions = await listUserSessions(userId);
  await Promise.all(sessions.map((session) => revokeSessionById(session.sessionId)));
};

const parseRefreshToken = (refreshToken) => {
  if (!refreshToken || typeof refreshToken !== "string") return null;
  const [sessionId, secret] = refreshToken.split(".");
  if (!sessionId || !secret) return null;
  return { sessionId, secret };
};

module.exports = {
  upsertRefreshSession,
  getSessionById,
  revokeSessionById,
  revokeAllUserSessions,
  listUserSessions,
  parseRefreshToken,
};
