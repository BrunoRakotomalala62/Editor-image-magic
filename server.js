const express = require("express");

// On charge le fichier .env (contient la clé API Magic Hour)
require("dotenv").config();

const { createImageEdit, getImageProject } = require("./magichour");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

/**
 * GET /api/image?prompt=...&image_url=...&uid=...
 *
 * Édite une image à l'aide d'un prompt textuel via Magic Hour.
 * Le rendu est effectué de façon SYNCHRONE : la réponse n'est renvoyée
 * qu'une fois l'image éditée disponible (généralement 5 à 30 secondes).
 */
app.get("/api/image", async (req, res) => {
  const { prompt, image_url, uid } = req.query;

  // ---- Validation des paramètres ----
  if (!prompt) {
    return res.status(400).json({
      error: "Le paramètre 'prompt' est requis.",
    });
  }

  if (!image_url) {
    return res.status(400).json({
      error: "Le paramètre 'image_url' est requis.",
    });
  }

  if (!uid) {
    return res.status(400).json({
      error: "Le paramètre 'uid' est requis.",
    });
  }

  try {
    // 1) Soumettre la tâche d'édition à Magic Hour
    const job = await createImageEdit({
      prompt,
      imageUrl: image_url,
      uid,
    });

    // 2) Attendre la fin du rendu puis récupérer le(s) lien(s) de l'image
    const result = await getImageProject(job.id);

    // 3) Répondre au client
    return res.json({
      success: true,
      uid,
      prompt,
      project_id: job.id,
      credits_charged: job.credits_charged,
      status: result.status,
      images: result.images, // [{ url }]
    });
  } catch (err) {
    // On propage proprement les erreurs Magic Hour (401, 402, 422, ...)
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      error: err.message || "Erreur interne du serveur.",
    });
  }
});

// GET /health — vérification simple de l'état du serveur
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// Pour Vercel : on exporte l'app au lieu de faire app.listen
module.exports = app;

// Lancement local uniquement
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`✅ Magic Hour API démarrée sur http://localhost:${PORT}`);
  });
}
