import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import LocationField from "../components/LocationField";
import LocationPickerMap from "../components/LocationPickerMap";
import { getSocket } from "../realtime/socket";

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

const DashboardPage = () => {
  const { user, token, logout, updateUser } = useAuth();
  const [rides, setRides] = useState([]);
  const [bookForm, setBookForm] = useState({
    pickup: "",
    drop: "",
    vehicleType: "cab",
    pickupCoords: null,
    dropCoords: null,
  });
  const [otpForm, setOtpForm] = useState({});
  const [mapMode, setMapMode] = useState("pickup");
  const [driverRides, setDriverRides] = useState([]);
  const [driverOnline, setDriverOnline] = useState(Boolean(user?.driverProfile?.isOnline));
  const [liveRideMeta, setLiveRideMeta] = useState({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const fetchRides = async () => {
    const { data } = await api.get("/api/rides/my");
    setRides(data.data);
  };

  const fetchDriverRides = async () => {
    const { data } = await api.get("/api/rides/driver/assigned");
    setDriverRides(data.data);
  };

  useEffect(() => {
    if (user?.role === "driver") {
      fetchDriverRides().catch((err) => {
        setError(err.response?.data?.message || "Could not fetch driver rides");
      });
      return;
    }
    fetchRides().catch((err) => {
      setError(err.response?.data?.message || "Could not fetch rides");
    });
  }, []);

  const activeBookedRides = useMemo(
    () =>
      rides.filter((ride) =>
        ["BOOKED", "DRIVER_ASSIGNED", "DRIVER_ACCEPTED"].includes(ride.status),
      ),
    [rides],
  );

  useEffect(() => {
    const socket = getSocket(token);
    if (!socket) return () => {};

    const onRideUpdate = async () => {
      if (user?.role === "driver") {
        await fetchDriverRides().catch(() => {});
      } else {
        await fetchRides().catch(() => {});
      }
    };

    const onLocation = (payload) => {
      setLiveRideMeta((prev) => ({
        ...prev,
        [payload.rideId]: {
          etaMinutes: payload.etaMinutes,
          driverLiveLocation: payload.driverLiveLocation,
          status: payload.status,
        },
      }));
    };

    socket.on("ride:updated", onRideUpdate);
    socket.on("ride:location", onLocation);

    return () => {
      socket.off("ride:updated", onRideUpdate);
      socket.off("ride:location", onLocation);
    };
  }, [token, user?.role]);

  useEffect(() => {
    const socket = getSocket(token);
    if (!socket) return () => {};

    const rideIds = (user?.role === "driver" ? driverRides : rides).map((ride) => ride._id);
    rideIds.forEach((rideId) => socket.emit("ride:subscribe", { rideId }));

    return () => {
      rideIds.forEach((rideId) => socket.emit("ride:unsubscribe", { rideId }));
    };
  }, [token, user?.role, rides, driverRides]);

  useEffect(() => {
    if (user?.role !== "driver" || !driverOnline || !navigator.geolocation) return () => {};
    const socket = getSocket(token);
    if (!socket) return () => {};

    const activeRideIds = driverRides
      .filter((ride) => ["DRIVER_ACCEPTED", "STARTED"].includes(ride.status))
      .map((ride) => ride._id);
    if (!activeRideIds.length) return () => {};

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        activeRideIds.forEach((rideId) => {
          socket.emit("driver:location:update", { rideId, lat, lng });
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [token, user?.role, driverOnline, driverRides]);

  const onBookRide = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError("");
      setSuccess("");
      const { data } = await api.post("/api/rides/book", bookForm);
      setSuccess(
        data.devOtp
          ? `Ride booked successfully. DEV OTP: ${data.devOtp}`
          : "Ride booked successfully. OTP sent to your email.",
      );
      setBookForm({
        pickup: "",
        drop: "",
        vehicleType: "cab",
        pickupCoords: null,
        dropCoords: null,
      });
      await fetchRides();
    } catch (err) {
      setError(err.response?.data?.message || "Booking failed");
    } finally {
      setLoading(false);
    }
  };

  const onUpdateDriverStatus = async (nextOnline) => {
    try {
      setLoading(true);
      setError("");
      setSuccess("");

      let currentLocation;
      if (nextOnline && navigator.geolocation) {
        currentLocation = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (position) =>
              resolve({
                lat: position.coords.latitude,
                lng: position.coords.longitude,
              }),
            () => reject(new Error("Unable to read current location")),
            { enableHighAccuracy: true, timeout: 10000 },
          );
        });
      }

      const { data } = await api.patch("/api/rides/driver/status", {
        isOnline: nextOnline,
        ...(currentLocation ? { currentLocation } : {}),
      });

      setDriverOnline(nextOnline);
      updateUser({
        ...user,
        role: data.data.role,
        driverProfile: data.data.driverProfile,
      });
      setSuccess(nextOnline ? "You are online for ride assignments" : "You are offline");
      await fetchDriverRides();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to update driver status");
    } finally {
      setLoading(false);
    }
  };

  const onDriverRespond = async (rideId, action) => {
    try {
      setLoading(true);
      setError("");
      setSuccess("");
      await api.post(`/api/rides/driver/${rideId}/respond`, { action });
      setSuccess(action === "accept" ? "Ride accepted" : "Ride rejected");
      await fetchDriverRides();
    } catch (err) {
      setError(err.response?.data?.message || "Action failed");
    } finally {
      setLoading(false);
    }
  };

  const onSelectPickupSuggestion = (suggestion) => {
    setBookForm((p) => ({
      ...p,
      pickup: suggestion.label,
      pickupCoords: { lat: suggestion.lat, lng: suggestion.lng },
    }));
  };

  const onSelectDropSuggestion = (suggestion) => {
    setBookForm((p) => ({
      ...p,
      drop: suggestion.label,
      dropCoords: { lat: suggestion.lat, lng: suggestion.lng },
    }));
  };

  const onMapSelect = async (coords) => {
    try {
      const { data } = await api.get("/api/geo/reverse", {
        params: { lat: coords.lat, lng: coords.lng },
      });
      const label = data.data.label;
      if (mapMode === "pickup") {
        setBookForm((p) => ({ ...p, pickup: label, pickupCoords: coords }));
      } else {
        setBookForm((p) => ({ ...p, drop: label, dropCoords: coords }));
      }
    } catch (_error) {
      if (mapMode === "pickup") {
        setBookForm((p) => ({ ...p, pickupCoords: coords }));
      } else {
        setBookForm((p) => ({ ...p, dropCoords: coords }));
      }
    }
  };

  const onVerifyOtp = async (rideId) => {
    try {
      setLoading(true);
      setError("");
      setSuccess("");
      await api.post(`/api/rides/${rideId}/verify-start-otp`, { otp: otpForm[rideId] || "" });
      setSuccess("Ride started successfully");
      setOtpForm((p) => ({ ...p, [rideId]: "" }));
      await fetchRides();
    } catch (err) {
      setError(err.response?.data?.message || "OTP verification failed");
    } finally {
      setLoading(false);
    }
  };

  const onPayForRide = async (ride) => {
    try {
      setLoading(true);
      setError("");
      setSuccess("");

      const { data } = await api.post(`/api/payments/ride/${ride._id}/create-order`);
      const order = data.data;

      if (order.provider === "mock") {
        await api.post(`/api/payments/ride/${ride._id}/confirm`, {
          provider: "mock",
          orderId: order.orderId,
          mockToken: order.mockToken,
          paymentId: `mock_payment_${Date.now()}`,
        });
        setSuccess("Payment completed (mock mode)");
        await fetchRides();
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error("Could not load Razorpay checkout");

      const options = {
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "Travello",
        description: "Ride payment",
        order_id: order.orderId,
        prefill: {
          name: user?.name,
          email: user?.email,
          contact: user?.phone,
        },
        handler: async (response) => {
          await api.post(`/api/payments/ride/${ride._id}/confirm`, {
            provider: "razorpay",
            orderId: response.razorpay_order_id,
            paymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          });
          setSuccess("Payment completed successfully");
          await fetchRides();
        },
      };

      const razorpay = new window.Razorpay(options);
      razorpay.on("payment.failed", () => {
        setError("Payment failed. Please try again.");
      });
      razorpay.open();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Payment failed");
    } finally {
      setLoading(false);
    }
  };

  const isDriver = user?.role === "driver";

  return (
    <div className="dashboard-page">
      <header className="topbar">
        <div>
          <h2>Welcome, {user?.name}</h2>
          <p className="muted">
            {user?.email} | {isDriver ? "Driver" : "Rider"}
          </p>
        </div>
        <button className="danger" onClick={logout} type="button">
          Logout
        </button>
      </header>

      {error && <p className="error">{error}</p>}
      {success && <p className="success">{success}</p>}

      {isDriver ? (
        <>
          <section className="panel">
            <h3>Driver Controls</h3>
            <p className="muted">
              Status: <strong>{driverOnline ? "Online" : "Offline"}</strong>
            </p>
            <div className="map-mode-row">
              <button className="primary" disabled={loading} type="button" onClick={() => onUpdateDriverStatus(true)}>
                Go Online
              </button>
              <button className="danger" disabled={loading} type="button" onClick={() => onUpdateDriverStatus(false)}>
                Go Offline
              </button>
            </div>
          </section>
          <section className="panel">
            <h3>Assigned Rides</h3>
            {driverRides.length === 0 ? <p className="muted">No ride requests right now.</p> : null}
            <div className="ride-list">
              {driverRides.map((ride) => (
                <article className="ride-card" key={ride._id}>
                  <p>
                    <strong>{ride.status}</strong> | {ride.vehicleType.toUpperCase()}
                  </p>
                  <p>
                    Rider: {ride.rider?.name} ({ride.rider?.phone})
                  </p>
                  <p>
                    {ride.pickup} to {ride.drop}
                  </p>
                  <p className="muted">Fare estimate: Rs {ride.fareEstimate}</p>
                  {liveRideMeta[ride._id]?.etaMinutes ? (
                    <p className="muted">ETA: {liveRideMeta[ride._id].etaMinutes} min</p>
                  ) : null}
                  {ride.status === "DRIVER_ASSIGNED" ? (
                    <div className="map-mode-row">
                      <button
                        className="primary"
                        disabled={loading}
                        type="button"
                        onClick={() => onDriverRespond(ride._id, "accept")}
                      >
                        Accept
                      </button>
                      <button
                        className="danger"
                        disabled={loading}
                        type="button"
                        onClick={() => onDriverRespond(ride._id, "reject")}
                      >
                        Reject
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
          <section className="panel">
            <h3>Book a Ride</h3>
            <form className="form-grid" onSubmit={onBookRide}>
              <LocationField
                label="Pickup location"
                value={bookForm.pickup}
                onChangeText={(value) => setBookForm((p) => ({ ...p, pickup: value, pickupCoords: null }))}
                onSelectSuggestion={onSelectPickupSuggestion}
              />
              <LocationField
                label="Drop location"
                value={bookForm.drop}
                onChangeText={(value) => setBookForm((p) => ({ ...p, drop: value, dropCoords: null }))}
                onSelectSuggestion={onSelectDropSuggestion}
              />
              <label>
                Vehicle type
                <select
                  value={bookForm.vehicleType}
                  onChange={(e) => setBookForm((p) => ({ ...p, vehicleType: e.target.value }))}
                >
                  <option value="cab">Cab</option>
                  <option value="auto">Auto</option>
                </select>
              </label>
              <div className="map-mode-row">
                <button
                  className={mapMode === "pickup" ? "tab active" : "tab"}
                  type="button"
                  onClick={() => setMapMode("pickup")}
                >
                  Select pickup on map
                </button>
                <button
                  className={mapMode === "drop" ? "tab active" : "tab"}
                  type="button"
                  onClick={() => setMapMode("drop")}
                >
                  Select drop on map
                </button>
              </div>
              <LocationPickerMap
                selectedCoords={mapMode === "pickup" ? bookForm.pickupCoords : bookForm.dropCoords}
                onSelect={onMapSelect}
              />
              <button className="primary" disabled={loading} type="submit">
                {loading ? "Processing..." : "Confirm booking"}
              </button>
            </form>
          </section>

          <section className="panel">
            <h3>Start Ride with OTP</h3>
            {activeBookedRides.length === 0 ? <p className="muted">No booked rides waiting for OTP.</p> : null}
            <div className="ride-list">
              {activeBookedRides.map((ride) => (
                <article className="ride-card" key={ride._id}>
                  <p>
                    <strong>{ride.vehicleType.toUpperCase()}</strong> | {ride.pickup} to {ride.drop}
                  </p>
                  <p className="muted">Fare estimate: Rs {ride.fareEstimate}</p>
                  <p className="muted">
                    Driver: {ride.driver?.name ? `${ride.driver.name} (${ride.driver.phone})` : "Assigning..."}
                  </p>
                  <p className="muted">Payment: {ride.paymentStatus || "UNPAID"}</p>
                  {ride.paymentStatus !== "PAID" ? (
                    <button className="primary" disabled={loading} onClick={() => onPayForRide(ride)} type="button">
                      Pay Now
                    </button>
                  ) : null}
                  {liveRideMeta[ride._id]?.etaMinutes ? (
                    <p className="muted">Driver ETA: {liveRideMeta[ride._id].etaMinutes} min</p>
                  ) : null}
                  <div className="otp-row">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="Enter 6-digit OTP"
                      value={otpForm[ride._id] || ""}
                      onChange={(e) => setOtpForm((p) => ({ ...p, [ride._id]: e.target.value }))}
                    />
                    <button
                      className="primary"
                      disabled={loading}
                      onClick={() => onVerifyOtp(ride._id)}
                      type="button"
                    >
                      Verify OTP
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="panel">
            <h3>Ride History</h3>
            <div className="ride-list">
              {rides.map((ride) => (
                <article className="ride-card" key={ride._id}>
                  <p>
                    <strong>{ride.status}</strong> | {ride.vehicleType.toUpperCase()}
                  </p>
                  <p>
                    {ride.pickup} to {ride.drop}
                  </p>
                  <p className="muted">Fare estimate: Rs {ride.fareEstimate}</p>
                  <p className="muted">Payment: {ride.paymentStatus || "UNPAID"}</p>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};

export default DashboardPage;
