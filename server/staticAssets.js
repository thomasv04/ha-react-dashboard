import express, { Router } from 'express';
import fs from 'fs';
import path from 'path';

const ENCODINGS = [
  ['br', '.br'],
  ['gzip', '.gz'],
];

/**
 * Sert le build : `assets/` en cache définitif et précompressé, le reste revalidé.
 *
 * @param {string} distPath
 */
export function staticAssets(distPath) {
  const router = Router();
  const assetsPath = path.join(distPath, 'assets');
  // La liste est figée avec l'image : la lire une fois évite un accès disque par
  // requête, et rien de ce que demande le client ne sert à construire un chemin.
  const files = new Set(fs.existsSync(assetsPath) ? fs.readdirSync(assetsPath) : []);

  router.use('/assets', (req, res, next) => {
    const name = req.path.slice(1);
    if (!files.has(name)) return next();
    // Copies `.br` / `.gz` écrites par le build (`precompress`, vite.config.ts).
    res.vary('Accept-Encoding');
    const match = ENCODINGS.find(([encoding, ext]) => files.has(name + ext) && req.acceptsEncodings(encoding));
    if (match) {
      res.type(path.extname(name));
      res.set('Content-Encoding', match[0]);
      req.url = `/${name}${match[1]}`;
    }
    next();
  });
  // Noms hachés : un contenu différent porte un autre nom.
  router.use('/assets', express.static(assetsPath, { maxAge: '1y', immutable: true, index: false }));
  // Un chunk d'une version précédente. Répondre `index.html` le faisait passer
  // pour un script au type MIME faux, au lieu d'un fichier manquant.
  router.use('/assets', (_req, res) => res.sendStatus(404));

  router.use(express.static(distPath));
  router.get(/.*/, (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
  return router;
}
