let ioInstance = null;

const setIo = (io) => {
  ioInstance = io;
};

const getIo = () => {
  if (!ioInstance) {
    throw new Error("Socket.IO instance is not initialized");
  }
  return ioInstance;
};

const emitToUser = (userId, eventName, payload) => {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${userId.toString()}`).emit(eventName, payload);
};

const emitToRide = (rideId, eventName, payload) => {
  if (!ioInstance || !rideId) return;
  ioInstance.to(`ride:${rideId.toString()}`).emit(eventName, payload);
};

module.exports = { setIo, getIo, emitToUser, emitToRide };
