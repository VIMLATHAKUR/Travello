const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Ride = require("../models/Ride");
const { setIo } = require("./socketState");

const distanceKm = (from, to) => {
  if (!from?.lat || !from?.lng || !to?.lat || !to?.lng) return null;
  const latDiff = from.lat - to.lat;
  const lngDiff = from.lng - to.lng;
  return Math.sqrt(latDiff * latDiff + lngDiff * lngDiff) * 111;
};

const setupSocketServer = (httpServer, allowedOrigin) => {
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigin,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("Missing auth token"));

      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(payload.id);
      if (!user) return next(new Error("User not found"));

      socket.user = {
        id: user._id.toString(),
        role: user.role,
      };
      return next();
    } catch (_error) {
      return next(new Error("Invalid auth token"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(`user:${socket.user.id}`);

    socket.on("ride:subscribe", ({ rideId }) => {
      if (!rideId) return;
      socket.join(`ride:${rideId}`);
    });

    socket.on("ride:unsubscribe", ({ rideId }) => {
      if (!rideId) return;
      socket.leave(`ride:${rideId}`);
    });

    socket.on("driver:location:update", async ({ rideId, lat, lng }) => {
      try {
        if (socket.user.role !== "driver" || !rideId || typeof lat !== "number" || typeof lng !== "number") {
          return;
        }

        const ride = await Ride.findById(rideId);
        if (!ride || !ride.driver || ride.driver.toString() !== socket.user.id) return;

        ride.driverLiveLocation = { lat, lng, updatedAt: new Date() };
        const destination = ride.status === "STARTED" ? ride.dropCoords : ride.pickupCoords;
        const km = distanceKm({ lat, lng }, destination);
        const etaMinutes = km ? Math.max(1, Math.round((km / 28) * 60)) : null;
        ride.etaMinutes = etaMinutes;
        await ride.save();

        const payload = {
          rideId: ride._id.toString(),
          driverLiveLocation: ride.driverLiveLocation,
          etaMinutes,
          status: ride.status,
        };

        io.to(`ride:${ride._id.toString()}`).emit("ride:location", payload);
        io.to(`user:${ride.rider.toString()}`).emit("ride:location", payload);
        io.to(`user:${socket.user.id}`).emit("ride:location", payload);
      } catch (_error) {
        // no-op: keep socket stable on malformed updates
      }
    });
  });

  setIo(io);
  return io;
};

module.exports = setupSocketServer;
