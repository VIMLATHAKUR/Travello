import { io } from "socket.io-client";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

let socketInstance;

export const getSocket = (token) => {
  if (!token) return null;
  if (socketInstance && socketInstance.connected) return socketInstance;

  socketInstance = io(API_BASE_URL, {
    transports: ["websocket"],
    auth: { token },
  });

  return socketInstance;
};

export const disconnectSocket = () => {
  if (!socketInstance) return;
  socketInstance.disconnect();
  socketInstance = null;
};
