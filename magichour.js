/**
 * Client minimal pour l'API Magic Hour (https://api.magichour.ai)
 * Aucune dépendance tierce : on utilise le fetch natif de Node 18+.
 */

const API_BASE = "https://api.magichour.ai";
const API_KEY = process.env.MAGIC_HOUR_API_KEY;

if (!API_KEY) {
  console.warn(
    "⚠️  MAGIC_HOUR_API_KEY n'est pas définie. Copiez .env.example vers .env et renseignez votre clé."
  );
}

function authHeaders() {
  return {
    Authorization: `Bearer ${API_KEY}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

/**
 * Soumet une tâche d'édition d'image.
 * @param {{ prompt: string, imageUrl: string, uid: string }} params
 * @returns {Promise<{ id: string, credits_charged: number }>}
 */
async function createImageEdit({ prompt, imageUrl, uid }) {
  const body = {
    name: `edit-uid-${uid}`,
    image_count: 1,
    model: "default",
    aspect_ratio: "auto",
    resolution: "auto",
    style: {
      prompt,
    },
    assets: {
      image_file_paths: [imageUrl],
    },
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

  return {
    id: data.id,
    credits_charged: data.credits_charged,
  };
}

/**
 * Attend la fin du rendu (polling) puis retourne les liens de téléchargement.
 * @param {string} id - identifiant du projet retourné par createImageEdit
 * @returns {Promise<{ status: string, images: { url: string }[] }>}
 */
async function getImageProject(id) {
  const url = `${API_BASE}/v1/image-projects/${id}`;

  let status = "";
  let data;

  // Polling : maximum ~120 secondes avec un délai initial court.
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

    // Attendre avant de re-interroger (backoff simple).
    const delay = attempts < 5 ? 2000 : 4000;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  if (status !== "complete") {
    const err = new Error("Le rendu a mis trop de temps (timeout).");
    err.status = 504;
    throw err;
  }

  // data.downloads : [{ url }] selon l'API Magic Hour.
  const images = (data.downloads || []).map((d) => ({ url: d.url }));

  return { status: data.status, images };
}

module.exports = {
  createImageEdit,
  getImageProject,
};
