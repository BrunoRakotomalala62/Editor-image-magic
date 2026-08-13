/**
 * Serverless function Vercel : GET/POST /api/image
 * Édite une image via un prompt textuel (Magic Hour).
 *
 * Mode GET (image externe) :
 *   /api/image?prompt=...&image_url=...&uid=...
 *
 * Mode POST (image en base64, pour les pièces jointes Messenger) :
 *   body JSON : { prompt, image_b64, uid }
 */
const { uploadSourceImage, uploadSourceBuffer, createImageEdit, getImageProject } = require("../lib/magichour");

/** Extrait le type MIME et la base64 depuis une data URL. */
function parseDataUrl(dataUrl) {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (m) {
    return { mime: m[1], base64: m[2] };
  }
  return { mime: "", base64: dataUrl };
}

/** Détermine l'extension depuis le type MIME. */
function extensionFromMime(mime) {
  const map = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
    "image/avif": "avif",
    "image/bmp": "bmp",
    "image/tiff": "tiff",
    "image/gif": "gif",
  };
  return map[mime] || "jpg";
}

function extensionFromBuffer(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8) return "jpg";
  if (buffer.length > 8 && buffer.toString("ascii", 0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buffer.length > 2 && buffer.toString("ascii", 0, 2) === "BM") return "bmp";
  if (buffer.length > 3 && buffer.toString("ascii", 0, 3) === "GIF") return "gif";
  return "jpg";
}

module.exports = async (req, res) => {
  let prompt, image_url, image_b64, uid;

  if (req.method === "POST") {
    // Body JSON (Express a déjà parse si content-type application/json)
    const body = req.body || {};
    prompt = body.prompt;
    image_url = body.image_url;
    image_b64 = body.image_b64;
    uid = body.uid;
  } else {
    prompt = req.query.prompt;
    image_url = req.query.image_url;
    image_b64 = req.query.image_b64;
    uid = req.query.uid;
  }

  // ---- Validation des paramètres ----
  if (!prompt) {
    return res.status(400).json({ error: "Le paramètre 'prompt' est requis." });
  }
  if (!uid) {
    return res.status(400).json({ error: "Le paramètre 'uid' est requis." });
  }
  if (!image_url && !image_b64) {
    return res.status(400).json({
      error: "Il faut fournir 'image_url' ou 'image_b64'.",
    });
  }

  try {
    let filePath;

    // Priorité à la base64 (plus fiable pour les pièces jointes Messenger)
    if (image_b64) {
      const { mime, base64 } = parseDataUrl(image_b64);
      const buffer = Buffer.from(base64, "base64");
      if (buffer.length === 0) {
        return res.status(400).json({ error: "image_b64 est invalide (base64 vide)." });
      }
      const ext = mime ? extensionFromMime(mime) : extensionFromBuffer(buffer);
      filePath = await uploadSourceBuffer(buffer, ext);
    } else {
      filePath = await uploadSourceImage(image_url);
    }

    // 2) Soumettre la tâche d'édition
    const job = await createImageEdit({ prompt, imageFilePath: filePath, uid });

    // 3) Attendre la fin du rendu
    const result = await getImageProject(job.id);

    // 4) Répondre
    return res.json({
      success: true,
      uid,
      prompt,
      project_id: job.id,
      credits_charged: job.credits_charged,
      status: result.status,
      images: result.images,
    });
  } catch (err) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      error: err.message || "Erreur interne du serveur.",
    });
  }
};
