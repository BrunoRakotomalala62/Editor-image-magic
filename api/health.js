/**
 * Serverless function Vercel : GET /api/health
 */
module.exports = async (req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
};
