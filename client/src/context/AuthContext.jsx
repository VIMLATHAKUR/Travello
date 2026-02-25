import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api, attachToken, configureAuthRefresh } from "../api/client";
import { disconnectSocket } from "../realtime/socket";

const AuthContext = createContext(null);
const STORAGE_KEY = "travello_auth";

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(null);
  const [refreshToken, setRefreshToken] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      setLoading(false);
      return;
    }

    const parsed = JSON.parse(saved);
    setToken(parsed.token);
    setRefreshToken(parsed.refreshToken || null);
    setUser(parsed.user);
    attachToken(parsed.token);
    setLoading(false);
  }, []);

  const persistAuth = (nextToken, nextRefreshToken, nextUser) => {
    setToken(nextToken);
    setRefreshToken(nextRefreshToken || null);
    setUser(nextUser);
    attachToken(nextToken);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ token: nextToken, refreshToken: nextRefreshToken || null, user: nextUser }),
    );
  };

  const clearAuth = () => {
    setToken(null);
    setRefreshToken(null);
    setUser(null);
    attachToken(null);
    disconnectSocket();
    localStorage.removeItem(STORAGE_KEY);
  };

  const register = async (payload) => {
    const { data } = await api.post("/api/auth/register", payload);
    persistAuth(data.data.accessToken || data.data.token, data.data.refreshToken, data.data.user);
    return data;
  };

  const login = async (payload) => {
    const { data } = await api.post("/api/auth/login", payload);
    persistAuth(data.data.accessToken || data.data.token, data.data.refreshToken, data.data.user);
    return data;
  };

  const logout = async () => {
    try {
      await api.post("/api/auth/logout", { refreshToken });
    } catch (_error) {
      // no-op: force local logout anyway
    }
    clearAuth();
  };

  const updateUser = (nextUser) => {
    setUser(nextUser);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, refreshToken, user: nextUser }));
  };

  useEffect(() => {
    configureAuthRefresh({
      getRefreshToken: () => refreshToken,
      onAuthRefresh: ({ accessToken, refreshToken: nextRefreshToken, user: nextUser }) => {
        persistAuth(accessToken, nextRefreshToken, nextUser || user);
      },
      onAuthFailure: () => {
        clearAuth();
      },
    });
  }, [refreshToken, user, token]);

  const value = useMemo(
    () => ({
      token,
      refreshToken,
      user,
      loading,
      isAuthenticated: Boolean(token),
      register,
      login,
      logout,
      updateUser,
    }),
    [token, refreshToken, user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
};
