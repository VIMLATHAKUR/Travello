const client = require("prom-client");

client.collectDefaultMetrics({ prefix: "travello_" });

const httpRequestDurationMs = new client.Histogram({
  name: "travello_http_request_duration_ms",
  help: "HTTP request duration in milliseconds",
  labelNames: ["method", "route", "status_code"],
  buckets: [25, 50, 100, 250, 500, 1000, 2000, 5000],
});

const httpRequestsTotal = new client.Counter({
  name: "travello_http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status_code"],
});

const metricsMiddleware = (req, res, next) => {
  const startedAt = process.hrtime.bigint();

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const route = req.route?.path || req.path || "unknown";
    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode),
    };

    httpRequestDurationMs.observe(labels, durationMs);
    httpRequestsTotal.inc(labels);
  });

  next();
};

module.exports = {
  metricsRegistry: client.register,
  metricsMiddleware,
};
