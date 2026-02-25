import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const initialRegister = {
  name: "",
  email: "",
  phone: "",
  password: "",
  role: "rider",
  vehicleType: "cab",
  vehicleNumber: "",
  licenseNumber: "",
};
const initialLogin = { email: "", password: "" };

const LoginPage = () => {
  const { isAuthenticated, login, register } = useAuth();
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [loginForm, setLoginForm] = useState(initialLogin);
  const [registerForm, setRegisterForm] = useState(initialRegister);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  const onLoginSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError("");
      await login(loginForm);
    } catch (err) {
      setError(err.response?.data?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const onRegisterSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError("");
      await register(registerForm);
    } catch (err) {
      setError(err.response?.data?.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <aside className="auth-brand-panel">
          <div className="brand-top">
            <h1>Travello</h1>
            <p className="auth-badge">Trusted daily rides</p>
          </div>

          <p className="auth-tagline">
            Your city rides, reimagined.
            <br />
            Fast pickups. Fair fares. Safer starts.
          </p>
          <div className="auth-visual-card">
            <div className="visual-road" />
            <div className="visual-pin pin-a" />
            <div className="visual-pin pin-b" />
            <div className="visual-car" />
          </div>
          {/* <div className="auth-points">
            <p>OTP-verified trip starts</p>
            <p>Live tracking and ETA updates</p>
            <p>Cab and auto in one app</p>
          </div> */}
        </aside>

        <div className="auth-card">
          <h2>{isRegisterMode ? "Create your account" : "Welcome back"}</h2>
          <p className="muted">
            {isRegisterMode
              ? "Sign up and start booking in minutes."
              : "Login to book your next ride."}
          </p>

          <div className="tabs">
            <button
              className={!isRegisterMode ? "tab active" : "tab"}
              onClick={() => setIsRegisterMode(false)}
              type="button"
            >
              Login
            </button>
            <button
              className={isRegisterMode ? "tab active" : "tab"}
              onClick={() => setIsRegisterMode(true)}
              type="button"
            >
              Register
            </button>
          </div>

          {error && <p className="error">{error}</p>}

          {!isRegisterMode ? (
            <form onSubmit={onLoginSubmit} className="form-grid">
              <label>
                Email
                <input
                  type="email"
                  required
                  value={loginForm.email}
                  onChange={(e) => setLoginForm((p) => ({ ...p, email: e.target.value }))}
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  required
                  value={loginForm.password}
                  onChange={(e) => setLoginForm((p) => ({ ...p, password: e.target.value }))}
                />
              </label>
              <button className="primary auth-cta" disabled={loading} type="submit">
                {loading ? "Please wait..." : "Login"}
              </button>
            </form>
          ) : (
            <form onSubmit={onRegisterSubmit} className="form-grid">
              <label>
                Name
                <input
                  type="text"
                  required
                  value={registerForm.name}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, name: e.target.value }))}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  required
                  value={registerForm.email}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, email: e.target.value }))}
                />
              </label>
              <label>
                Phone
                <input
                  type="tel"
                  required
                  placeholder="10-14 digits"
                  value={registerForm.phone}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  required
                  minLength={6}
                  value={registerForm.password}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, password: e.target.value }))}
                />
              </label>
              <label>
                Account type
                <select
                  value={registerForm.role}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, role: e.target.value }))}
                >
                  <option value="rider">Rider</option>
                  <option value="driver">Driver</option>
                </select>
              </label>
              {registerForm.role === "driver" ? (
                <>
                  <label>
                    Vehicle type
                    <select
                      value={registerForm.vehicleType}
                      onChange={(e) => setRegisterForm((p) => ({ ...p, vehicleType: e.target.value }))}
                    >
                      <option value="cab">Cab</option>
                      <option value="auto">Auto</option>
                    </select>
                  </label>
                  <label>
                    Vehicle number
                    <input
                      type="text"
                      required
                      value={registerForm.vehicleNumber}
                      onChange={(e) => setRegisterForm((p) => ({ ...p, vehicleNumber: e.target.value }))}
                    />
                  </label>
                  <label>
                    License number
                    <input
                      type="text"
                      required
                      value={registerForm.licenseNumber}
                      onChange={(e) => setRegisterForm((p) => ({ ...p, licenseNumber: e.target.value }))}
                    />
                  </label>
                </>
              ) : null}
              <button className="primary auth-cta" disabled={loading} type="submit">
                {loading ? "Please wait..." : "Create account"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
