const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { validationResult } = require("express-validator");
const User = require("../models/User");
const UserSession = require("../models/UserSession");
const ApiError = require("../utils/ApiError");
const {
  upsertRefreshSession,
  getSessionById,
  revokeSessionById,
  revokeAllUserSessions,
  parseRefreshToken,
} = require("../services/sessionStore");

const signAccessToken = (id) =>
  jwt.sign({ id }, process.env.ACCESS_TOKEN_SECRET || process.env.JWT_SECRET, {
    expiresIn: process.env.ACCESS_TOKEN_EXPIRES_IN || "15m",
  });

const toPublicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  driverProfile: user.role === "driver" ? user.driverProfile : undefined,
});

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const buildRefreshToken = (sessionId, rawToken) => `${sessionId}.${rawToken}`;

const issueTokensForUser = async (user, sessionContext = {}) => {
  const accessToken = signAccessToken(user._id);
  const rawRefreshToken = crypto.randomBytes(48).toString("hex");
  const refreshTokenHash = hashToken(rawRefreshToken);
  const refreshTokenTtlDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS || 14);
  const ttlSeconds = refreshTokenTtlDays * 24 * 60 * 60;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
  const sessionId = sessionContext.sessionId || crypto.randomUUID();
  const refreshToken = buildRefreshToken(sessionId, rawRefreshToken);

  await upsertRefreshSession({
    sessionId,
    userId: user._id,
    refreshTokenHash,
    ttlSeconds,
    userAgent: sessionContext.userAgent,
    ipAddress: sessionContext.ipAddress,
  });

  await UserSession.findOneAndUpdate(
    { sessionId },
    {
      user: user._id,
      sessionId,
      refreshTokenHash,
      expiresAt,
      isRevoked: false,
      userAgent: sessionContext.userAgent || "",
      ipAddress: sessionContext.ipAddress || "",
      lastUsedAt: new Date(),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  return { accessToken, refreshToken, sessionId };
};

const handleValidation = (req) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array().map((e) => e.msg).join(", "));
  }
};

const register = async (req, res, next) => {
  try {
    handleValidation(req);
    const { name, email, phone, password, role, vehicleType, vehicleNumber, licenseNumber } = req.body;

    const exists = await User.findOne({ $or: [{ email }, { phone }] });
    if (exists) {
      throw new ApiError(409, "User already exists with this email or phone");
    }

    const userPayload = { name, email, phone, password, role: role || "rider" };

    if (userPayload.role === "driver") {
      userPayload.driverProfile = {
        vehicleType,
        vehicleNumber,
        licenseNumber,
      };
    }

    const user = await User.create(userPayload);
    const { accessToken, refreshToken } = await issueTokensForUser(user, {
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: "Registration successful",
      data: {
        token: accessToken,
        accessToken,
        refreshToken,
        user: toPublicUser(user),
      },
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    handleValidation(req);
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      throw new ApiError(401, "Invalid credentials");
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      throw new ApiError(401, "Invalid credentials");
    }

    const { accessToken, refreshToken } = await issueTokensForUser(user, {
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });
    res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        token: accessToken,
        accessToken,
        refreshToken,
        user: toPublicUser(user),
      },
    });
  } catch (error) {
    next(error);
  }
};

const me = async (req, res) => {
  res.status(200).json({
    success: true,
    data: req.user,
  });
};

const refreshSession = async (req, res, next) => {
  try {
    handleValidation(req);
    const { refreshToken } = req.body;
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) {
      throw new ApiError(401, "Invalid refresh token format");
    }

    const refreshTokenHash = hashToken(parsed.secret);
    const cachedSession = await getSessionById(parsed.sessionId);
    const dbSession = await UserSession.findOne({
      sessionId: parsed.sessionId,
      isRevoked: false,
      expiresAt: { $gt: new Date() },
    }).select("+refreshTokenHash");

    if (!dbSession) {
      throw new ApiError(401, "Invalid or expired refresh token");
    }

    const validHash =
      dbSession.refreshTokenHash === refreshTokenHash &&
      (!cachedSession || cachedSession.refreshTokenHash === refreshTokenHash);

    if (!validHash) {
      dbSession.isRevoked = true;
      await dbSession.save();
      await revokeSessionById(dbSession.sessionId);
      throw new ApiError(401, "Refresh token reuse detected. Session revoked.");
    }

    const user = await User.findById(dbSession.user);
    if (!user) throw new ApiError(401, "User not found");

    const tokens = await issueTokensForUser(user, {
      sessionId: dbSession.sessionId,
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });
    res.status(200).json({
      success: true,
      message: "Session refreshed",
      data: {
        token: tokens.accessToken,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        user: toPublicUser(user),
      },
    });
  } catch (error) {
    next(error);
  }
};

const logout = async (req, res, next) => {
  try {
    const parsed = parseRefreshToken(req.body?.refreshToken || "");
    if (parsed) {
      await UserSession.updateOne(
        { sessionId: parsed.sessionId, user: req.user._id },
        { isRevoked: true },
      );
      await revokeSessionById(parsed.sessionId);
    } else {
      await UserSession.updateMany({ user: req.user._id, isRevoked: false }, { isRevoked: true });
      await revokeAllUserSessions(req.user._id);
    }

    res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    next(error);
  }
};

const listSessions = async (req, res, next) => {
  try {
    const sessions = await UserSession.find({
      user: req.user._id,
      isRevoked: false,
      expiresAt: { $gt: new Date() },
    })
      .select("sessionId userAgent ipAddress createdAt lastUsedAt expiresAt")
      .sort({ lastUsedAt: -1 });

    res.status(200).json({
      success: true,
      data: sessions,
    });
  } catch (error) {
    next(error);
  }
};

const revokeSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    await UserSession.updateOne({ user: req.user._id, sessionId }, { isRevoked: true });
    await revokeSessionById(sessionId);

    res.status(200).json({
      success: true,
      message: "Session revoked",
    });
  } catch (error) {
    next(error);
  }
};

const logoutAll = async (req, res, next) => {
  try {
    await UserSession.updateMany({ user: req.user._id, isRevoked: false }, { isRevoked: true });
    await revokeAllUserSessions(req.user._id);

    res.status(200).json({
      success: true,
      message: "All sessions logged out",
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  me,
  refreshSession,
  logout,
  listSessions,
  revokeSession,
  logoutAll,
};
