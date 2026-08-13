/**
 * Serverless function Vercel : GET /api/image
 * Édite une image via un prompt textuel (Magic Hour).
 */
const { createImageEdit, getImageProject } = require("../lib/magichour");

module.exports = async (req, res) => {
  const { prompt, image_url, uid } = req.query;

  // ---- Validation des paramètres ----
  if (!prompt) {
    return res.status(400).json({ error: "Le paramètre 'prompt' est requis." });
  }
  if (!image_url) {
    return res.status(400).json({ error: "Le paramètre 'image_url' est requis." });
  }
  if (!uid) {
    return res.status(400).json({ error: "Le paramètre 'uid' est requis." });
  }

  try {
    // 1) Soumettre la tâche d'édition
    const job = await createImageEdit({ prompt, imageUrl: image_url, uid });

    // 2) Attendre la fin du rendu
    const result = await getImageProject(job.id);

    // 3) Répondre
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
