const { sendJson, sendError, parseBody, methodNotAllowed, sameOrigin } = require("../_lib/http");
const auth = require("../_lib/auth");
const store = require("../_lib/github");
const { saveArticle, deleteArticle } = require("../_lib/articles");

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "POST") return methodNotAllowed(res, ["GET", "POST"]);
  if (!auth.isAuthed(req)) return sendJson(res, 401, { error: "Sesi berakhir. Silakan login lagi." });

  if (req.method === "GET") {
    try {
      const data = await store.listForAdmin();
      return sendJson(res, 200, data);
    } catch (err) {
      return sendError(res, err);
    }
  }

  if (!sameOrigin(req)) return sendJson(res, 403, { error: "Permintaan ditolak." });

  const body = parseBody(req);
  if (!body || typeof body.op !== "string") return sendJson(res, 400, { error: "Permintaan tidak valid." });

  try {
    if (body.op === "save") return sendJson(res, 200, await saveArticle(body));
    if (body.op === "delete") return sendJson(res, 200, await deleteArticle(body));
    return sendJson(res, 400, { error: "Aksi tidak dikenal." });
  } catch (err) {
    return sendError(res, err);
  }
};
