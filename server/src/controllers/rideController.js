const bcrypt = require("bcryptjs");
const { validationResult } = require("express-validator");
const Ride = require("../models/Ride");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const generateOtp = require("../utils/generateOtp");
const { sendRideStartOtp } = require("../services/otpService");
const { emitToRide, emitToUser } = require("../realtime/socketState");
const { saveRideOtp, getRideOtp, incrementRideOtpAttempts, clearRideOtp } = require("../services/otpStore");

const calculateFare = (pickup, drop, vehicleType, pickupCoords, dropCoords) => {
  const baseFare = vehicleType === "cab" ? 100 : 60;
  let distanceProxy = Math.max(1, Math.ceil((pickup.length + drop.length) / 4));

  if (pickupCoords?.lat && dropCoords?.lat) {
    const latDiff = pickupCoords.lat - dropCoords.lat;
    const lngDiff = pickupCoords.lng - dropCoords.lng;
    const euclidean = Math.sqrt(latDiff * latDiff + lngDiff * lngDiff);
    distanceProxy = Math.max(1, Math.ceil(euclidean * 111));
  }

  return baseFare + distanceProxy * (vehicleType === "cab" ? 18 : 12);
};

const handleValidation = (req) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array().map((e) => e.msg).join(", "));
  }
};

const broadcastRideUpdate = (ride, eventName, extra = {}) => {
  if (!ride) return;
  const rideId = ride._id.toString();
  const riderId = ride.rider?.toString?.() || ride.rider;
  const driverId = ride.driver?.toString?.() || ride.driver;

  const payload = {
    rideId,
    status: ride.status,
    paymentStatus: ride.paymentStatus,
    etaMinutes: ride.etaMinutes || null,
    driverLiveLocation: ride.driverLiveLocation || null,
    ...extra,
  };

  emitToRide(rideId, eventName, payload);
  if (riderId) emitToUser(riderId, eventName, payload);
  if (driverId) emitToUser(driverId, eventName, payload);
};

const distanceBetween = (from, to) => {
  if (!from?.lat || !from?.lng || !to?.lat || !to?.lng) return Number.MAX_SAFE_INTEGER;
  const latDiff = from.lat - to.lat;
  const lngDiff = from.lng - to.lng;
  return Math.sqrt(latDiff * latDiff + lngDiff * lngDiff) * 111;
};

const assignNearestDriver = async (ride, excludedDriverIds = []) => {
  if (!ride.pickupCoords?.lat || !ride.pickupCoords?.lng) {
    return null;
  }

  const excluded = excludedDriverIds.map((id) => id.toString());
  const onlineDrivers = await User.find({
    role: "driver",
    "driverProfile.isOnline": true,
    "driverProfile.vehicleType": ride.vehicleType,
    _id: { $nin: excluded },
  }).select("name email phone driverProfile");

  if (!onlineDrivers.length) return null;

  const nearest = onlineDrivers.reduce(
    (best, driver) => {
      const distanceKm = distanceBetween(ride.pickupCoords, driver.driverProfile?.currentLocation);
      if (distanceKm < best.distanceKm) {
        return { driver, distanceKm };
      }
      return best;
    },
    { driver: null, distanceKm: Number.MAX_SAFE_INTEGER },
  );

  if (!nearest.driver || nearest.distanceKm === Number.MAX_SAFE_INTEGER) return null;

  ride.driver = nearest.driver._id;
  ride.status = "DRIVER_ASSIGNED";
  ride.assignedAt = new Date();
  await ride.save();
  broadcastRideUpdate(ride, "ride:updated", {
    message: "Driver assigned",
    driverId: nearest.driver._id.toString(),
  });

  return nearest.driver;
};

const bookRide = async (req, res, next) => {
  try {
    handleValidation(req);
    const { pickup, drop, vehicleType, pickupCoords, dropCoords } = req.body;

    const fareEstimate = calculateFare(pickup, drop, vehicleType, pickupCoords, dropCoords);
    const otp = generateOtp();
    const startOtpHash = await bcrypt.hash(otp, 10);
    const startOtpExpiry = new Date(Date.now() + 5 * 60 * 1000);

    const ride = await Ride.create({
      rider: req.user._id,
      pickup,
      drop,
      pickupCoords,
      dropCoords,
      vehicleType,
      fareEstimate,
      startOtpHash,
      startOtpExpiry,
      startOtpAttempts: 0,
    });

    await saveRideOtp({
      rideId: ride._id.toString(),
      otpHash: startOtpHash,
      expiresAt: startOtpExpiry,
    });

    const assignedDriver = await assignNearestDriver(ride, ride.rejectedDrivers || []);

    await sendRideStartOtp({
      email: req.user.email,
      phone: req.user.phone,
      name: req.user.name,
      otp,
      rideId: ride._id.toString(),
    });

    res.status(201).json({
      success: true,
      message: "Ride booked. OTP sent to registered email.",
      data: {
        ride,
        driverAssigned: Boolean(assignedDriver),
        ...(process.env.NODE_ENV !== "production" && { devOtp: otp }),
      },
    });
    broadcastRideUpdate(ride, "ride:updated", {
      message: assignedDriver ? "Ride booked and driver assigned" : "Ride booked, awaiting assignment",
    });
  } catch (error) {
    next(error);
  }
};

const verifyStartOtp = async (req, res, next) => {
  try {
    handleValidation(req);
    const { rideId } = req.params;
    const { otp } = req.body;

    const ride = await Ride.findOne({ _id: rideId, rider: req.user._id });
    if (!ride) {
      throw new ApiError(404, "Ride not found");
    }

    if (!["BOOKED", "DRIVER_ACCEPTED"].includes(ride.status)) {
      throw new ApiError(400, "OTP verification is only allowed for a booked or accepted ride");
    }
    if (ride.paymentStatus !== "PAID") {
      throw new ApiError(402, "Please complete payment before starting the ride");
    }

    const redisOtp = await getRideOtp(ride._id.toString());
    const otpHash = redisOtp?.otpHash || ride.startOtpHash;
    const otpExpiry = redisOtp?.expiresAt || ride.startOtpExpiry;
    const otpAttempts = redisOtp ? redisOtp.attempts : ride.startOtpAttempts || 0;

    if (!otpHash || !otpExpiry || new Date(otpExpiry) < new Date()) {
      throw new ApiError(400, "OTP expired. Please rebook or regenerate OTP.");
    }

    if (otpAttempts >= 5) {
      throw new ApiError(429, "Too many failed attempts. Please contact support.");
    }

    const isOtpValid = await bcrypt.compare(otp, otpHash);
    if (!isOtpValid) {
      ride.startOtpAttempts += 1;
      await ride.save();
      await incrementRideOtpAttempts(ride._id.toString());
      throw new ApiError(400, "Invalid OTP");
    }

    ride.status = "STARTED";
    ride.startedAt = new Date();
    ride.startOtpHash = undefined;
    ride.startOtpExpiry = undefined;
    ride.startOtpAttempts = 0;
    await ride.save();
    await clearRideOtp(ride._id.toString());

    res.status(200).json({
      success: true,
      message: "Ride started successfully",
      data: ride,
    });
    broadcastRideUpdate(ride, "ride:updated", { message: "Ride started" });
  } catch (error) {
    next(error);
  }
};

const getMyRides = async (req, res, next) => {
  try {
    const rides = await Ride.find({ rider: req.user._id })
      .populate("driver", "name phone driverProfile.vehicleNumber")
      .sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      data: rides,
    });
  } catch (error) {
    next(error);
  }
};

const getDriverRides = async (req, res, next) => {
  try {
    const rides = await Ride.find({
      driver: req.user._id,
      status: { $in: ["DRIVER_ASSIGNED", "DRIVER_ACCEPTED", "STARTED"] },
    })
      .populate("rider", "name phone")
      .sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      data: rides,
    });
  } catch (error) {
    next(error);
  }
};

const updateDriverStatus = async (req, res, next) => {
  try {
    handleValidation(req);
    const { isOnline, currentLocation } = req.body;

    if (req.user.role !== "driver") {
      throw new ApiError(403, "Only drivers can update driver status");
    }

    const user = await User.findById(req.user._id);
    user.driverProfile = {
      ...user.driverProfile,
      isOnline,
      currentLocation: currentLocation
        ? { ...currentLocation, updatedAt: new Date() }
        : user.driverProfile?.currentLocation,
    };
    await user.save();

    res.status(200).json({
      success: true,
      message: "Driver status updated",
      data: {
        role: user.role,
        driverProfile: user.driverProfile,
      },
    });
  } catch (error) {
    next(error);
  }
};

const respondToRide = async (req, res, next) => {
  try {
    handleValidation(req);
    const { rideId } = req.params;
    const { action } = req.body;

    const ride = await Ride.findById(rideId);
    if (!ride) throw new ApiError(404, "Ride not found");
    if (!ride.driver || ride.driver.toString() !== req.user._id.toString()) {
      throw new ApiError(403, "This ride is not assigned to you");
    }
    if (ride.status !== "DRIVER_ASSIGNED") {
      throw new ApiError(400, "Only assigned rides can be accepted or rejected");
    }

    if (action === "accept") {
      ride.status = "DRIVER_ACCEPTED";
      ride.acceptedAt = new Date();
      await ride.save();
      broadcastRideUpdate(ride, "ride:updated", { message: "Driver accepted the ride" });
      return res.status(200).json({
        success: true,
        message: "Ride accepted",
        data: ride,
      });
    }

    ride.rejectedDrivers = [...(ride.rejectedDrivers || []), req.user._id];
    ride.driver = undefined;
    ride.status = "BOOKED";
    await ride.save();
    broadcastRideUpdate(ride, "ride:updated", { message: "Driver rejected the ride, reassigning" });
    const reassignedDriver = await assignNearestDriver(ride, ride.rejectedDrivers || []);

    return res.status(200).json({
      success: true,
      message: reassignedDriver ? "Ride rejected and reassigned" : "Ride rejected and waiting for another driver",
      data: {
        ride,
        reassigned: Boolean(reassignedDriver),
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  bookRide,
  verifyStartOtp,
  getMyRides,
  getDriverRides,
  updateDriverStatus,
  respondToRide,
};
