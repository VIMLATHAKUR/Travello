import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

let getRefreshToken = null;
let onAuthRefresh = null;
let onAuthFailure = null;

export const configureAuthRefresh = ({
  getRefreshToken: getRefreshTokenCb,
  onAuthRefresh: onAuthRefreshCb,
  onAuthFailure: onAuthFailureCb,
}) => {
  getRefreshToken = getRefreshTokenCb;
  onAuthRefresh = onAuthRefreshCb;
  onAuthFailure = onAuthFailureCb;
};

export const attachToken = (token) => {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;

    if (status !== 401 || originalRequest?._retry) {
      return Promise.reject(error);
    }

    const refreshToken = getRefreshToken ? getRefreshToken() : null;
    if (!refreshToken) {
      if (onAuthFailure) onAuthFailure();
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      const { data } = await axios.post(`${API_BASE_URL}/api/auth/refresh`, { refreshToken });
      const nextAccessToken = data.data.accessToken || data.data.token;
      const nextRefreshToken = data.data.refreshToken;
      const nextUser = data.data.user;

      attachToken(nextAccessToken);
      if (onAuthRefresh) {
        onAuthRefresh({
          accessToken: nextAccessToken,
          refreshToken: nextRefreshToken,
          user: nextUser,
        });
      }

      originalRequest.headers.Authorization = `Bearer ${nextAccessToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      if (onAuthFailure) onAuthFailure();
      return Promise.reject(refreshError);
    }
  },
);
