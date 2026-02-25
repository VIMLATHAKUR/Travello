const express = require("express");
const { body, param } = require("express-validator");
const {
  bookRide,
  verifyStartOtp,
  getMyRides,
  getDriverRides,
  updateDriverStatus,
  respondToRide,
} = require("../controllers/rideController");
const { protect } = require("../middlewares/authMiddleware");
const { authorizeRoles } = require("../middlewares/roleMiddleware");

const router = express.Router();

router.use(protect);

router.get("/my", getMyRides);

router.post(
  "/book",
  [
    body("pickup").trim().notEmpty().withMessage("Pickup is required"),
    body("drop").trim().notEmpty().withMessage("Drop is required"),
    body("vehicleType").isIn(["cab", "auto"]).withMessage("Vehicle type must be cab or auto"),
    body("pickupCoords.lat").optional().isFloat({ min: -90, max: 90 }),
    body("pickupCoords.lng").optional().isFloat({ min: -180, max: 180 }),
    body("dropCoords.lat").optional().isFloat({ min: -90, max: 90 }),
    body("dropCoords.lng").optional().isFloat({ min: -180, max: 180 }),
  ],
  bookRide,
);

router.post(
  "/:rideId/verify-start-otp",
  [
    param("rideId").isMongoId().withMessage("Valid ride id is required"),
    body("otp").matches(/^[0-9]{6}$/).withMessage("OTP must be 6 digits"),
  ],
  verifyStartOtp,
);

router.get("/driver/assigned", authorizeRoles("driver"), getDriverRides);

router.patch(
  "/driver/status",
  [
    body("isOnline").isBoolean().withMessage("isOnline must be true/false"),
    body("currentLocation.lat").optional().isFloat({ min: -90, max: 90 }),
    body("currentLocation.lng").optional().isFloat({ min: -180, max: 180 }),
  ],
  authorizeRoles("driver"),
  updateDriverStatus,
);

router.post(
  "/driver/:rideId/respond",
  [
    param("rideId").isMongoId().withMessage("Valid ride id is required"),
    body("action").isIn(["accept", "reject"]).withMessage("Action must be accept or reject"),
  ],
  authorizeRoles("driver"),
  respondToRide,
);

module.exports = router;
