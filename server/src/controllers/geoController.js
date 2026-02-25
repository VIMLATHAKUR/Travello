const { validationResult } = require("express-validator");
const ApiError = require("../utils/ApiError");

const cache = new Map();
const TTL_MS = 2 * 60 * 1000;

const getCached = (key) => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.value;
};

const setCached = (key, value) => {
  cache.set(key, { createdAt: Date.now(), value });
};

const handleValidation = (req) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array().map((e) => e.msg).join(", "));
  }
};

const nominatimRequest = async (url) => {
  const userAgent = process.env.GEO_USER_AGENT || "travello-app/1.0";
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent },
  });

  if (!response.ok) {
    throw new ApiError(502, "Geocoding service unavailable");
  }

  return response.json();
};

const searchPlaces = async (req, res, next) => {
  try {
    handleValidation(req);
    const q = req.query.q.trim();
    const cacheKey = `search:${q.toLowerCase()}`;
    const cached = getCached(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, data: cached });
    }

    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=in&q=${encodeURIComponent(q)}`;
    const results = await nominatimRequest(url);
    const mapped = results.map((item) => ({
      label: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
    }));

    setCached(cacheKey, mapped);
    return res.status(200).json({ success: true, data: mapped });
  } catch (error) {
    next(error);
  }
};

const reverseGeocode = async (req, res, next) => {
  try {
    handleValidation(req);
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const cacheKey = `reverse:${lat.toFixed(5)},${lng.toFixed(5)}`;
    const cached = getCached(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, data: cached });
    }

    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
    const result = await nominatimRequest(url);
    const mapped = {
      label: result.display_name || `${lat}, ${lng}`,
      lat,
      lng,
    };
    setCached(cacheKey, mapped);
    return res.status(200).json({ success: true, data: mapped });
  } catch (error) {
    next(error);
  }
};

module.exports = { searchPlaces, reverseGeocode };
