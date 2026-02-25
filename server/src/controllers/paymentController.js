const crypto = require("crypto");
const { validationResult } = require("express-validator");
const Ride = require("../models/Ride");
const ApiError = require("../utils/ApiError");
const { emitToRide, emitToUser } = require("../realtime/socketState");
const { createPaymentOrder, verifyRazorpaySignature } = require("../services/paymentService");

const handleValidation = (req) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array().map((e) => e.msg).join(", "));
  }
};

const notifyPaymentUpdate = (ride, message) => {
  const payload = {
    rideId: ride._id.toString(),
    paymentStatus: ride.paymentStatus,
    status: ride.status,
    message,
  };

  emitToRide(ride._id, "ride:updated", payload);
  emitToUser(ride.rider, "ride:updated", payload);
  if (ride.driver) emitToUser(ride.driver, "ride:updated", payload);
};

const createRidePaymentOrder = async (req, res, next) => {
  try {
    handleValidation(req);
    const { rideId } = req.params;

    const ride = await Ride.findOne({ _id: rideId, rider: req.user._id });
    if (!ride) throw new ApiError(404, "Ride not found");
    if (!["BOOKED", "DRIVER_ASSIGNED", "DRIVER_ACCEPTED"].includes(ride.status)) {
      throw new ApiError(400, "Payment is only allowed before ride starts");
    }
    if (ride.paymentStatus === "PAID") {
      throw new ApiError(400, "Ride is already paid");
    }

    const amount = Math.round(ride.fareEstimate * 100);
    const order = await createPaymentOrder({
      rideId: ride._id.toString(),
      amount,
      currency: "INR",
    });

    ride.paymentStatus = "PENDING";
    ride.payment = {
      ...(ride.payment || {}),
      provider: order.provider,
      orderId: order.orderId,
      amount: order.amount,
      currency: order.currency,
      mockTokenHash: order.tokenHash || undefined,
      failureReason: undefined,
    };
    await ride.save();
    notifyPaymentUpdate(ride, "Payment initiated");

    res.status(200).json({
      success: true,
      data: {
        provider: order.provider,
        orderId: order.orderId,
        amount: order.amount,
        currency: order.currency,
        keyId: order.keyId,
        mockToken: order.token,
      },
    });
  } catch (error) {
    next(error);
  }
};

const confirmRidePayment = async (req, res, next) => {
  try {
    handleValidation(req);
    const { rideId } = req.params;
    const { provider, orderId, paymentId, signature, mockToken } = req.body;

    const ride = await Ride.findOne({ _id: rideId, rider: req.user._id });
    if (!ride) throw new ApiError(404, "Ride not found");
    if (!ride.payment || ride.payment.orderId !== orderId) {
      throw new ApiError(400, "Payment order mismatch");
    }

    if (provider === "mock") {
      const incomingHash = crypto.createHash("sha256").update(mockToken || "").digest("hex");
      if (!ride.payment.mockTokenHash || incomingHash !== ride.payment.mockTokenHash) {
        ride.paymentStatus = "FAILED";
        ride.payment.failureReason = "Invalid mock token";
        await ride.save();
        throw new ApiError(400, "Mock payment verification failed");
      }
    } else if (provider === "razorpay") {
      const isValid = verifyRazorpaySignature({ orderId, paymentId, signature });
      if (!isValid) {
        ride.paymentStatus = "FAILED";
        ride.payment.failureReason = "Invalid Razorpay signature";
        await ride.save();
        throw new ApiError(400, "Payment signature verification failed");
      }
    } else {
      throw new ApiError(400, "Unsupported payment provider");
    }

    ride.paymentStatus = "PAID";
    ride.payment.transactionId = paymentId || `mock_txn_${Date.now()}`;
    ride.payment.paidAt = new Date();
    ride.payment.failureReason = undefined;
    ride.payment.mockTokenHash = undefined;
    await ride.save();
    notifyPaymentUpdate(ride, "Payment completed");

    res.status(200).json({
      success: true,
      message: "Payment successful",
      data: ride,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createRidePaymentOrder,
  confirmRidePayment,
};
