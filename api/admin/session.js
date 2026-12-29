const { sendJson } = require("../_lib/http");
const auth = require("../_lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendJson(res, 405, { error: "Metode tidak diizinkan." });
  }
  return sendJson(res, 200, {
    authenticated: Boolean(auth.isAuthed(req)),
    configured: auth.isConfigured()
  });
};
