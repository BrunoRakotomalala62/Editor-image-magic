/**
 * Client minimal pour l'API Magic Hour (https://api.magichour.ai)
 * Aucune dépendance tierce : on utilise le fetch natif de Node 18+.
 *
 * Flux complet :
 *   1. Télécharger l'image source depuis l'URL utilisateur (ou recevoir un buffer).
 *   2. Obtenir une URL d'upload pré-signée (POST /v1/files/upload-urls).
 *   3. Envoyer l'image (PUT) vers le stockage Magic Hour.
 *   4. Utiliser le `file_path` retourné pour l'édition (POST /v1/ai-image-editor).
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

/** Détermine l'extension depuis le type MIME détecté lors du téléchargement. */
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

/**
 * Télécharge l'image source depuis une URL publique.
 * @returns {Promise<{ buffer: Buffer, ext: string }>}
 */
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

/**
 * Demande une URL d'upload pré-signée à Magic Hour.
 * @returns {Promise<{ upload_url: string, file_path: string }>}
 */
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

/**
 * Envoie l'image (PUT) vers l'URL pré-signée.
 */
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

/**
 * Upload un buffer d'image (déjà décodé) vers Magic Hour.
 * @param {Buffer} buffer
 * @param {string} ext extension détectée (png, jpg, ...)
 * @returns {Promise<string>} le file_path à utiliser pour l'édition
 */
async function uploadSourceBuffer(buffer, ext) {
  // 1) obtenir l'URL pré-signée
  const { upload_url, file_path } = await getUploadUrl(ext);

  // 2) envoyer le contenu
  await uploadToStorage(upload_url, buffer, `image/${ext === "jpg" ? "jpeg" : ext}`);

  return file_path;
}

/**
 * Upload l'image source (depuis une URL publique) vers Magic Hour.
 * @param {string} imageUrl
 * @returns {Promise<string>} le file_path à utiliser pour l'édition
 */
async function uploadSourceImage(imageUrl) {
  // 1) télécharger
  const { buffer, ext } = await downloadImage(imageUrl);

  // 2) uploader le buffer
  return uploadSourceBuffer(buffer, ext);
}

/**
 * Soumet une tâche d'édition d'image.
 */
async function createImageEdit({ prompt, imageFilePath, uid }) {
  const body = {
    name: `edit-uid-${uid}`,
    image_count: 1,
    model: "flux-2-klein",
    aspect_ratio: "auto",
    resolution: "auto",
    style: { prompt },
    assets: { image_file_paths: [imageFilePath] },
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

/**
 * Attend la fin du rendu (polling) puis retourne les liens de téléchargement.
 */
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
  createImageEdit,
  getImageProject,
};
