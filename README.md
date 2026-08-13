# Magic Hour API — Édition d'images via prompt textuel

API REST (Node.js / Express) qui s'appuie sur l'API **Magic Hour**
(https://magichour.ai/developer) pour éditer une image à partir d'un simple
prompt textuel (ex. « Changer en bleu le vêtement »).

## Prérequis

- Node.js **18+** (requis pour le `fetch` natif)
- Une clé API Magic Hour : https://magichour.ai/developer?tab=api-keys

## Installation

```bash
cd magic-hour-api
npm install
```

## Configuration

```bash
cp .env.example .env
```

Puis éditez `.env` et renseignez votre clé :

```
MAGIC_HOUR_API_KEY=mhk_live_votre_cle_ici
PORT=3000
```

## Lancement

```bash
npm start
# ou en mode dev avec rechargement automatique :
npm run dev
```

## Utilisation

### Éditer une image (édition par prompt)

```
GET /api/image?prompt=<instruction>&image_url=<url_de_l_image>&uid=<identifiant>
```

Exemple :

```bash
curl "http://localhost:3000/api/image?prompt=Changer%20en%20bleu%20le%20v%C3%AAtement&image_url=https://exemple.com/photo.jpg&uid=123"
```

Réponse (succès) :

```json
{
  "success": true,
  "uid": "123",
  "prompt": "Changer en bleu le vêtement",
  "project_id": "clx1234567890",
  "credits_charged": 50,
  "status": "complete",
  "images": [
    { "url": "https://.../image-editee.png" }
  ]
}
```

### Vérifier l'état du serveur

```
GET /health
```

## Paramètres

| Paramètre   | Requis | Description                                        |
| ----------- | :----: | -------------------------------------------------- |
| `prompt`    |  ✅    | Instruction d'édition (ex. « Changer en bleu »)   |
| `image_url` |  ✅    | URL publique de l'image source                    |
| `uid`       |  ✅    | Identifiant libre (tracking / nommage côté client) |

## Fonctionnement

1. La route soumet la tâche à `POST /v1/ai-image-editor` (retourne un `id`).
2. Elle interroge ensuite `GET /v1/image-projects/{id}` en boucle (polling)
   jusqu'à ce que le statut soit `complete`.
3. Elle renvoie alors l'URL de l'image éditée.

> ⚠️ **Coût** : chaque édition consomme des crédits Magic Hour (selon le
> modèle). Veillez à en avoir suffisamment (`402 Payment Required` sinon).

## Erreurs courantes

| Code | Signification                                          |
| ---- | ------------------------------------------------------ |
| 400  | Paramètre manquant (`prompt`, `image_url` ou `uid`)    |
| 401  | Clé API invalide / absente                             |
| 402  | Crédits insuffisants                                   |
| 403  | Modèle/résolution non disponible sur votre plan        |
| 422  | Édition impossible (image invalide, etc.)              |
| 504  | Délai de rendu dépassé (timeout)                       |

## Déploiement sur Vercel

Le fichier `vercel.json` est fourni. Pour déployer :

1. Importez ce dépôt sur Vercel.
2. Ajoutez la variable d'environnement `MAGIC_HOUR_API_KEY` (votre clé API).

La clé est référencée dans `vercel.json` via `$MAGIC_HOUR_API_KEY` — il suffit
de la définir dans les paramètres du projet Vercel.
