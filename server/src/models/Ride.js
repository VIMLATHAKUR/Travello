const mongoose = require("mongoose");

const rideSchema = new mongoose.Schema(
  {
    rider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    pickup: {
      type: String,
      required: true,
      trim: true,
    },
    pickupCoords: {
      lat: Number,
      lng: Number,
    },
    drop: {
      type: String,
      required: true,
      trim: true,
    },
    dropCoords: {
      lat: Number,
      lng: Number,
    },
    vehicleType: {
      type: String,
      enum: ["cab", "auto"],
      required: true,
    },
    status: {
      type: String,
      enum: [
        "BOOKED",
        "DRIVER_ASSIGNED",
        "DRIVER_ACCEPTED",
        "STARTED",
        "COMPLETED",
        "CANCELLED",
      ],
      default: "BOOKED",
    },
    fareEstimate: {
      type: Number,
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: ["UNPAID", "PENDING", "PAID", "FAILED", "REFUNDED"],
      default: "UNPAID",
    },
    payment: {
      provider: {
        type: String,
        enum: ["mock", "razorpay"],
        default: "mock",
      },
      orderId: String,
      amount: Number,
      currency: {
        type: String,
        default: "INR",
      },
      mockTokenHash: String,
      transactionId: String,
      paidAt: Date,
      failureReason: String,
    },
    startOtpHash: {
      type: String,
    },
    startOtpExpiry: {
      type: Date,
    },
    startOtpAttempts: {
      type: Number,
      default: 0,
    },
    startedAt: {
      type: Date,
    },
    assignedAt: {
      type: Date,
    },
    acceptedAt: {
      type: Date,
    },
    driverLiveLocation: {
      lat: Number,
      lng: Number,
      updatedAt: Date,
    },
    etaMinutes: {
      type: Number,
    },
    rejectedDrivers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  { timestamps: true },
);

module.exports = mongoose.model("Ride", rideSchema);
