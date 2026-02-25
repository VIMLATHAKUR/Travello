# Travello - Cab & Auto Booking App

Production-style full-stack starter for an Ola/Uber-like booking flow:
- User registration + login
- JWT-based authentication
- Book ride (cab/auto)
- Driver online/offline and nearest-driver assignment
- Driver accept/reject ride requests
- OTP verification to start the ride
- Real-time ride status + live driver location + ETA (Socket.IO)
- Payment flow (mock + Razorpay-ready) before ride start
- Step 6 hardening: Docker + CI + health/metrics endpoints
- Step 7 security: refresh token rotation + SMS OTP provider support
- Step 8 scalability: Redis-backed OTP/session/rate-limit storage
- Step 9 security hardening: multi-device session revocation
- Ride history

Tech stack:
- Frontend: React + JavaScript + CSS
- Backend: Node.js + Express + MongoDB

---

## 1) Project Structure

```text
Travello/
  client/    # React app
  server/    # Node/Express API
```

---

## 2) Prerequisites

- Node.js 18+ (Node 20 recommended for latest ecosystem)
- npm
- MongoDB local or cloud (MongoDB Atlas)

---

## 3) Backend Setup

1. Go to backend folder:
   ```bash
   cd server
   ```
2. Create env file from template:
   ```bash
   cp .env.example .env
   ```
3. Update `.env` values:
   - `MONGO_URI`: MongoDB connection string
   - `JWT_SECRET`: long random string
   - `REDIS_URL`: optional (`redis://127.0.0.1:6379`) for distributed session/OTP store
   - `CLIENT_URL`: frontend URL (`http://localhost:5173`)
4. Start backend:
   ```bash
   npm run dev
   ```

Backend runs on `http://localhost:5000`.

### OTP behavior
- If SMTP settings are not configured, OTP is logged in backend terminal in development mode.
- If SMTP is configured, OTP is sent by email.
- Payment defaults to mock mode unless Razorpay keys are configured.

---

## 4) Frontend Setup

1. Open another terminal and go to frontend folder:
   ```bash
   cd client
   ```
2. Create env file from template:
   ```bash
   cp .env.example .env
   ```
3. Start frontend:
   ```bash
   npm run dev
   ```

Frontend runs on `http://localhost:5173`.

---

## 5) Dockerized Deployment (Step 6)

Run complete stack (MongoDB + API + frontend) with Docker:

```bash
docker compose up --build
```

Apps:
- Frontend: `http://localhost:8080`
- Backend API: `http://localhost:5000`
- MongoDB: `mongodb://localhost:27017`
- Redis: `redis://localhost:6379`

Notes:
- Nginx in frontend container proxies `/api` and `/socket.io` to backend.
- Update production secrets in `docker-compose.yml` before real deployment.

---
## 6) User Flow

### Rider flow
1. Register as Rider and login
2. Search pickup/drop using autocomplete or select points on map
3. Book cab/auto
4. System assigns nearest online matching driver
5. Complete payment
6. Get OTP (email or backend terminal in dev)
7. Enter OTP in dashboard to start ride

### Driver flow
1. Register as Driver (with vehicle details) and login
2. Go online (driver location is captured from browser geolocation)
3. Receive assigned ride requests
4. Accept or reject ride

---

## 7) API Endpoints

### Auth
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me` (protected)
- `POST /api/auth/refresh`
- `POST /api/auth/logout` (protected)
- `POST /api/auth/logout-all` (protected)
- `GET /api/auth/sessions` (protected)
- `DELETE /api/auth/sessions/:sessionId` (protected)

### Rides
- `GET /api/rides/my` (protected)
- `POST /api/rides/book` (protected)
- `POST /api/rides/:rideId/verify-start-otp` (protected)
- `GET /api/rides/driver/assigned` (driver only)
- `PATCH /api/rides/driver/status` (driver only)
- `POST /api/rides/driver/:rideId/respond` (driver only)

### Geo (OpenStreetMap/Nominatim proxy)
- `GET /api/geo/search?q=<text>` (protected)
- `GET /api/geo/reverse?lat=<lat>&lng=<lng>` (protected)

### Payments
- `POST /api/payments/ride/:rideId/create-order` (rider only)
- `POST /api/payments/ride/:rideId/confirm` (rider only)

Use `Authorization: Bearer <token>` header for protected endpoints.

---

## 8) Realtime Tracking (Step 4)

- Transport: Socket.IO (`socket.io` + `socket.io-client`)
- Auth: JWT token passed during socket handshake
- Rider updates received in real-time:
  - ride assigned / accepted / started status
  - live driver location updates
  - ETA minutes
- Driver updates:
  - receives assignment updates instantly
  - sends geolocation while on active ride (`DRIVER_ACCEPTED` or `STARTED`)

---

## 9) Production Hardening (Step 6)

- Dockerfiles for frontend and backend
- `docker-compose` stack with MongoDB health checks
- Nginx reverse proxy for API + WebSocket upgrades
- CI pipeline (`.github/workflows/ci.yml`) for client build and server checks
- Health probes:
  - `GET /health/live`
  - `GET /health/ready`
- Monitoring baseline:
  - `GET /metrics` (Prometheus format)
- Graceful shutdown on `SIGINT`/`SIGTERM`

---

## 10) Security Sessions + OTP Channels (Step 7)

- Access token + refresh token flow
- Refresh token rotation on each refresh
- Session invalidation on logout
- Backend 401 recovery path for frontend with auto refresh
- OTP delivery channels:
  - SMS provider (Twilio) when configured
  - email fallback when SMTP configured
  - terminal log fallback in local development

---

## 11) Redis Session/OTP Store (Step 8)

- Refresh token sessions stored in Redis (with in-memory fallback when Redis is absent)
- Ride OTP hash, expiry, and attempt counters stored in Redis
- API rate limiting uses shared Redis store for multi-instance environments
- Readiness probe now checks both MongoDB and Redis health (when Redis enabled)
- Docker Compose includes Redis service and wiring (`REDIS_URL`)

---

## 12) What Makes This Production-Style

- Password hashing with `bcryptjs`
- JWT auth middleware
- Input validation with `express-validator`
- API rate limiting
- Security headers with `helmet`
- Structured error handling
- Environment-based configuration
- Payment provider abstraction (mock + Razorpay)
- Containerized deployment + CI + observability endpoints
- Token rotation and resilient auth session handling
- Distributed cache-backed sessions and OTP for horizontal scaling

---

## 13) Next Upgrades To Reach Real Production

1. Webhook-driven payment reconciliation
2. CI/CD + Docker + cloud deployment
3. Monitoring (logs, alerts, APM)
4. Test suite (unit + integration + e2e)
5. Surge pricing and ETA engine
6. Advanced dispatch optimization (traffic-aware routing)
7. Driver incentive and payout settlement system
8. Fraud detection and risk controls
9. Data retention and privacy automation

---

## 14) How We Build This Together (Suggested Plan)

Step 1: Complete local setup and run both apps  
Step 2: Add real geolocation + map (implemented using OpenStreetMap + React Leaflet)  
Step 3: Add driver module and ride acceptance (implemented)  
Step 4: Add real-time tracking + ETA (implemented with Socket.IO)  
Step 5: Add payments (implemented with mock and Razorpay-ready flow)  
Step 6: Harden for deployment and scale (implemented with Docker + CI + metrics)
Step 7: Session security + SMS OTP (implemented)
Step 8: Redis-backed OTP/session/rate-limit storage (implemented)
Step 9: Multi-device refresh-session revocation (implemented)

If you want, we can continue with Step 10 and add payment webhook reconciliation + audit trails.
