/**
 * Serverless function Vercel : GET/POST /api/blend
 * Fusionne deux images en une seule via un prompt (Magic Hour AI Image Editor).
 */
const {
  uploadSourceImage,
  uploadSourceBuffer,
  createImageEdit,
  getImageProject,
} = require("../lib/magichour");

function parseDataUrl(dataUrl) {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (m) {
    return { mime: m[1], base64: m[2] };
  }
  return { mime: "", base64: dataUrl };
}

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

async function uploadOne({ url, b64 }) {
  if (b64) {
    const { mime, base64 } = parseDataUrl(b64);
    const buffer = Buffer.from(base64, "base64");
    if (buffer.length === 0) {
      throw Object.assign(new Error("Une image en base64 est invalide."), { status: 400 });
    }
    const ext = mime ? extensionFromMime(mime) : extensionFromBuffer(buffer);
    return uploadSourceBuffer(buffer, ext);
  }
  if (url) {
    return uploadSourceImage(url);
  }
  throw Object.assign(new Error("Chaque image doit être fournie (URL ou base64)."), { status: 400 });
}

module.exports = async (req, res) => {
  let prompt, image_url1, image_url2, image_b64_1, image_b64_2, uid, model;

  if (req.method === "POST") {
    const body = req.body || {};
    prompt = body.prompt;
    image_url1 = body.image_url1;
    image_url2 = body.image_url2;
    image_b64_1 = body.image_b64_1;
    image_b64_2 = body.image_b64_2;
    uid = body.uid;
    model = body.model;
  } else {
    prompt = req.query.prompt;
    image_url1 = req.query.image_url1;
    image_url2 = req.query.image_url2;
    image_b64_1 = req.query.image_b64_1;
    image_b64_2 = req.query.image_b64_2;
    uid = req.query.uid;
    model = req.query.model;
  }

  if (!prompt) {
    return res.status(400).json({ error: "Le paramètre 'prompt' est requis." });
  }
  if (!uid) {
    return res.status(400).json({ error: "Le paramètre 'uid' est requis." });
  }
  if (!image_url1 && !image_b64_1) {
    return res.status(400).json({ error: "Il faut fournir la première image (image_url1 ou image_b64_1)." });
  }
  if (!image_url2 && !image_b64_2) {
    return res.status(400).json({ error: "Il faut fournir la deuxième image (image_url2 ou image_b64_2)." });
  }

  try {
    const filePath1 = await uploadOne({ url: image_url1, b64: image_b64_1 });
    const filePath2 = await uploadOne({ url: image_url2, b64: image_b64_2 });

    const job = await createImageEdit({
      prompt,
      imageFilePaths: [filePath1, filePath2],
      uid,
      model,
    });

    const result = await getImageProject(job.id);

    return res.json({
      success: true,
      uid,
      prompt,
      model: model || "flux-2-klein",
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
