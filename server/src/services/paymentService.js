const crypto = require("crypto");
const ApiError = require("../utils/ApiError");

const getPaymentProvider = () => {
  const hasRazorpayConfig = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  return hasRazorpayConfig ? "razorpay" : "mock";
};

const createMockOrder = ({ amount, currency }) => {
  const orderId = `mock_order_${crypto.randomBytes(8).toString("hex")}`;
  const token = crypto.randomBytes(16).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  return {
    provider: "mock",
    orderId,
    amount,
    currency,
    token,
    tokenHash,
  };
};

const createRazorpayOrder = async ({ amount, currency, receipt }) => {
  const auth = Buffer.from(
    `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`,
  ).toString("base64");

  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount,
      currency,
      receipt,
      payment_capture: 1,
    }),
  });

  if (!response.ok) {
    throw new ApiError(502, "Failed to create Razorpay order");
  }

  const data = await response.json();
  return {
    provider: "razorpay",
    orderId: data.id,
    amount: data.amount,
    currency: data.currency,
    keyId: process.env.RAZORPAY_KEY_ID,
  };
};

const createPaymentOrder = async ({ rideId, amount, currency = "INR" }) => {
  const provider = getPaymentProvider();
  if (provider === "razorpay") {
    return createRazorpayOrder({ amount, currency, receipt: `ride_${rideId}` });
  }
  return createMockOrder({ amount, currency });
};

const verifyRazorpaySignature = ({ orderId, paymentId, signature }) => {
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  return expected === signature;
};

module.exports = {
  createPaymentOrder,
  verifyRazorpaySignature,
  getPaymentProvider,
};
