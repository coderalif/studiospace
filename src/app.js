const cors = require("cors");
const cookieParser = require("cookie-parser");
const express = require("express");

const authRoutes = require("./routes/authRoutes");
const bookingRoutes = require("./routes/bookingRoutes");
const studioRoutes = require("./routes/studioRoutes");
const uploadRoutes = require("./routes/uploadRoutes");
const errorHandler = require("./middleware/errorHandler");
const connectToDatabase = require("./config/db");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim());

// Lightweight fixed-window rate limiter to protect auth, upload, and search endpoints.
function createRateLimiter({ windowMs, max, message, skip }) {
  const buckets = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(key);
    }
  }, windowMs);
  if (typeof cleanup.unref === "function") cleanup.unref();

  return (req, res, next) => {
    if (skip && skip(req)) return next();

    const key = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      if (!entry && buckets.size >= 10000) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;

    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(max - entry.count, 0)),
    );
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      res.setHeader(
        "Retry-After",
        String(Math.max(Math.ceil((entry.resetAt - now) / 1000), 1)),
      );
      return res.status(429).json({ message });
    }
    return next();
  };
}

// Baseline HTTP security headers for API responses.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  return next();
});

// Allow only configured frontends to send cookie-based requests to the API.
app.use(
  cors({
    origin(origin, callback) {
      const isAllowed = !origin || allowedOrigins.includes(origin);
      if (isAllowed) {
        return callback(null, true);
      }
      const error = new Error(
        "This website is not allowed to access the API.",
      );
      error.status = 403;
      return callback(error, false);
    },
    credentials: true,
  }),
);

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: "Too many authentication attempts. Please try again later.",
});
const uploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many image uploads. Please try again later.",
});
const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: "Too many requests. Please slow down and try again.",
  skip: (req) => req.path === "/health",
});

// Enforce rate limits before body parsing, database connections, or route handlers run.
app.use("/api", apiLimiter);
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/google", authLimiter);
app.use("/api/uploads", uploadLimiter);

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// A small endpoint for checking that the API process is responding.
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "StudioSpace API is running." });
});

// Serverless deployments create the database connection when a data route runs.
app.use("/api", async (req, res, next) => {
  try {
    await connectToDatabase();
    return next();
  } catch (error) {
    return next(error);
  }
});

// Keep each feature's routes in a separate file so the app setup stays easy to scan.
app.use("/api/auth", authRoutes);
app.use("/api/studios", studioRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/uploads", uploadRoutes);

app.use((req, res) => {
  res.status(404).json({ message: "The requested API route was not found." });
});

app.use(errorHandler);

module.exports = app;
