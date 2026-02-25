const express = require("express");
const { query } = require("express-validator");
const { searchPlaces, reverseGeocode } = require("../controllers/geoController");
const { protect } = require("../middlewares/authMiddleware");

const router = express.Router();

router.use(protect);

router.get(
  "/search",
  [
    query("q")
      .trim()
      .isLength({ min: 3 })
      .withMessage("Query should be at least 3 characters"),
  ],
  searchPlaces,
);

router.get(
  "/reverse",
  [
    query("lat").isFloat({ min: -90, max: 90 }).withMessage("Valid latitude is required"),
    query("lng").isFloat({ min: -180, max: 180 }).withMessage("Valid longitude is required"),
  ],
  reverseGeocode,
);

module.exports = router;
