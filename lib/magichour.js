/**
 * Client minimal pour l'API Magic Hour (https://api.magichour.ai)
 * Aucune dépendance tierce : on utilise le fetch natif de Node 18+.
 */

const API_BASE = "https://api.magichour.ai";
const API_KEY = process.env.MAGIC_HOUR_API_KEY;

function authHeaders() {
  return {
    Authorization: `Bearer ${API_KEY}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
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

async function downloadImage(url) {
  const resp = await fetch(url, {
    headers: { "User-Agent": "editor-image-magic" },
  });

  if (!resp.ok) {
    const err = new Error(`Impossible de télécharger l'image source (${resp.status}).`);
    err.status = 422;
    throw err;
  }

  const buffer = Buffer.from(await resp.arrayBuffer());
  const mime = resp.headers.get("content-type") || "";
  const ext = extensionFromMime(mime);

  return { buffer, ext };
}

async function getUploadUrl(ext) {
  const resp = await fetch(`${API_BASE}/v1/files/upload-urls`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      items: [{ type: "image", extension: ext }],
    }),
  });

  const data = await resp.json().catch(() => ({}));

  if (!resp.ok) {
    const err = new Error(data.message || `Upload URL error (${resp.status})`);
    err.status = resp.status;
    throw err;
  }

  const item = (data.items || [])[0];
  if (!item || !item.upload_url || !item.file_path) {
    const err = new Error("Réponse d'upload invalide de Magic Hour.");
    err.status = 502;
    throw err;
  }

  return { upload_url: item.upload_url, file_path: item.file_path };
}

async function uploadToStorage(uploadUrl, buffer, contentType) {
  const resp = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: buffer,
  });

  if (!resp.ok) {
    const err = new Error(`Échec de l'upload vers Magic Hour (${resp.status}).`);
    err.status = 502;
    throw err;
  }
}

async function uploadSourceBuffer(buffer, ext) {
  const { upload_url, file_path } = await getUploadUrl(ext);
  await uploadToStorage(upload_url, buffer, `image/${ext === "jpg" ? "jpeg" : ext}`);
  return file_path;
}

async function uploadSourceImage(imageUrl) {
  const { buffer, ext } = await downloadImage(imageUrl);
  return uploadSourceBuffer(buffer, ext);
}

async function uploadSourceImages(imageUrls) {
  const paths = [];
  for (const url of imageUrls) {
    paths.push(await uploadSourceImage(url));
  }
  return paths;
}

async function createImageEdit({ prompt, imageFilePath, imageFilePaths, uid, model }) {
  const paths = imageFilePaths || (imageFilePath ? [imageFilePath] : []);

  const allowedModels = ["flux-2-klein", "qwen-edit", "default", "nano-banana", "nano-banana-2", "seedream-v4"];
  const selectedModel = model && allowedModels.includes(model) ? model : "flux-2-klein";

  const body = {
    name: `edit-uid-${uid}`,
    image_count: 1,
    model: selectedModel,
    aspect_ratio: "auto",
    resolution: "auto",
    style: { prompt },
    assets: { image_file_paths: paths },
  };

  const resp = await fetch(`${API_BASE}/v1/ai-image-editor`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });

  const data = await resp.json().catch(() => ({}));

  if (!resp.ok) {
    const err = new Error(data.message || `Magic Hour a répondu ${resp.status}`);
    err.status = resp.status;
    throw err;
  }

  return { id: data.id, credits_charged: data.credits_charged };
}

async function getImageProject(id) {
  const url = `${API_BASE}/v1/image-projects/${id}`;

  let status = "";
  let data;
  const maxAttempts = 60;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts += 1;

    const resp = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        Accept: "application/json",
      },
    });

    data = await resp.json().catch(() => ({}));

    if (!resp.ok) {
      const err = new Error(data.message || `Magic Hour a répondu ${resp.status}`);
      err.status = resp.status;
      throw err;
    }

    status = data.status;

    if (status === "complete") break;
    if (status === "error" || status === "failed") {
      const err = new Error(data.error || data.message || "Le rendu a échoué.");
      err.status = 422;
      throw err;
    }

    const delay = attempts < 5 ? 2000 : 4000;
    await new Promise((r) => setTimeout(r, delay));
  }

  if (status !== "complete") {
    const err = new Error("Le rendu a mis trop de temps (timeout).");
    err.status = 504;
    throw err;
  }

  const images = (data.downloads || []).map((d) => ({ url: d.url }));
  return { status: data.status, images };
}

module.exports = {
  uploadSourceImage,
  uploadSourceBuffer,
  uploadSourceImages,
  createImageEdit,
  getImageProject,
};
