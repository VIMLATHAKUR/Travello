const nodemailer = require("nodemailer");

let transporter;

const getTransporter = () => {
  if (transporter) return transporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });

  return transporter;
};

const sendRideStartOtp = async ({ email, phone, name, otp, rideId }) => {
  const smsProvider = process.env.SMS_PROVIDER || "mock";

  if (phone) {
    if (smsProvider === "twilio" && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
      const auth = Buffer.from(
        `${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`,
      ).toString("base64");
      const body = new URLSearchParams({
        To: phone,
        From: process.env.TWILIO_FROM_NUMBER || "",
        Body: `Travello OTP for ride ${rideId}: ${otp}. Valid for 5 minutes.`,
      });
      await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body,
        },
      );
      return;
    }

    console.log(`[DEV SMS OTP] Ride ${rideId} OTP for ${phone}: ${otp}`);
  }

  const smtpTransporter = getTransporter();

  if (!smtpTransporter) {
    console.log(
      `[DEV OTP] Ride ${rideId} OTP for ${name || email}: ${otp}. Configure SMTP_* env vars to send real emails.`,
    );
    return;
  }

  await smtpTransporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject: "Your Travello ride start OTP",
    html: `
      <div style="font-family: Arial, sans-serif;">
        <h2>Ride OTP Verification</h2>
        <p>Hello ${name || "Rider"},</p>
        <p>Your OTP to start the ride is:</p>
        <h1 style="letter-spacing: 2px;">${otp}</h1>
        <p>This OTP expires in 5 minutes.</p>
        <p>If you did not request this ride, please contact support.</p>
      </div>
    `,
  });
};

module.exports = { sendRideStartOtp };
