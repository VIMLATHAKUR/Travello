const express = require("express");
const { body, param } = require("express-validator");
const { protect } = require("../middlewares/authMiddleware");
const { authorizeRoles } = require("../middlewares/roleMiddleware");
const { createRidePaymentOrder, confirmRidePayment } = require("../controllers/paymentController");

const router = express.Router();

router.use(protect, authorizeRoles("rider"));

router.post(
  "/ride/:rideId/create-order",
  [param("rideId").isMongoId().withMessage("Valid ride id is required")],
  createRidePaymentOrder,
);

router.post(
  "/ride/:rideId/confirm",
  [
    param("rideId").isMongoId().withMessage("Valid ride id is required"),
    body("provider").isIn(["mock", "razorpay"]).withMessage("Provider must be mock or razorpay"),
    body("orderId").notEmpty().withMessage("orderId is required"),
    body("paymentId").optional().notEmpty(),
    body("signature").optional().notEmpty(),
    body("mockToken").optional().notEmpty(),
  ],
  confirmRidePayment,
);

module.exports = router;
