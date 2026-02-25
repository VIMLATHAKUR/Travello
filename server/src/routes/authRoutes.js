const express = require("express");
const { body, param } = require("express-validator");
const {
  register,
  login,
  me,
  refreshSession,
  logout,
  listSessions,
  revokeSession,
  logoutAll,
} = require("../controllers/authController");
const { protect } = require("../middlewares/authMiddleware");

const router = express.Router();

router.post(
  "/register",
  [
    body("name").trim().notEmpty().withMessage("Name is required"),
    body("email").isEmail().withMessage("Valid email is required"),
    body("phone")
      .matches(/^[0-9]{10,14}$/)
      .withMessage("Phone must be 10 to 14 digits"),
    body("password")
      .isLength({ min: 6 })
      .withMessage("Password must be at least 6 characters"),
    body("role").optional().isIn(["rider", "driver"]).withMessage("Role must be rider or driver"),
    body("vehicleType")
      .if(body("role").equals("driver"))
      .isIn(["cab", "auto"])
      .withMessage("Vehicle type must be cab or auto"),
    body("vehicleNumber")
      .if(body("role").equals("driver"))
      .trim()
      .notEmpty()
      .withMessage("Vehicle number cannot be empty"),
    body("licenseNumber")
      .if(body("role").equals("driver"))
      .trim()
      .notEmpty()
      .withMessage("License number cannot be empty"),
    body().custom((payload) => {
      if (payload.role === "driver") {
        if (!payload.vehicleType || !payload.vehicleNumber || !payload.licenseNumber) {
          throw new Error("vehicleType, vehicleNumber, and licenseNumber are required for driver role");
        }
      }
      return true;
    }),
  ],
  register,
);

router.post(
  "/login",
  [
    body("email").isEmail().withMessage("Valid email is required"),
    body("password").notEmpty().withMessage("Password is required"),
  ],
  login,
);

router.get("/me", protect, me);
router.post(
  "/refresh",
  [body("refreshToken").notEmpty().withMessage("refreshToken is required")],
  refreshSession,
);
router.post("/logout", protect, [body("refreshToken").optional().isString()], logout);
router.post("/logout-all", protect, logoutAll);
router.get("/sessions", protect, listSessions);
router.delete(
  "/sessions/:sessionId",
  protect,
  [param("sessionId").isUUID().withMessage("Valid session id is required")],
  revokeSession,
);

module.exports = router;
