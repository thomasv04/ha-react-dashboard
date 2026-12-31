import { Router } from 'express';
import { randomUUID } from 'crypto';

const MAX_DATA = 512 * 1024;

/** Refuse un profil trop gros ou au libellé mal formé. @returns {boolean} vrai si la réponse est partie. */
function rejectInvalid(res, label, dataStr) {
  if (label != null && (typeof label !== 'string' || label.length > 200)) {
    res.status(400).json({ error: 'Invalid label' });
    return true;
  }
  if (dataStr && dataStr.length > MAX_DATA) {
    res.status(413).json({ error: 'Profile data too large (max 512 KB)' });
    return true;
  }
  return false;
}

/**
 * @param {import('better-sqlite3').Database} db
 */
export function profilesRouter(db) {
  const router = Router();

  // GET /api/profiles — Lister les profils
  router.get('/', (req, res) => {
    try {
      const userId = req.headers['x-ha-user-id'] || null;
      const rows = userId
        ? db.prepare('SELECT id, label, created_at, updated_at FROM profiles WHERE ha_user_id = ?').all(userId)
        : db.prepare('SELECT id, label, created_at, updated_at FROM profiles').all();

      res.json(rows);
    } catch (err) {
      console.error('[profiles] List error:', err.message);
      res.status(500).json({ error: 'Failed to list profiles' });
    }
  });

  // GET /api/profiles/:id — Récupérer un profil
  router.get('/:id', (req, res) => {
    try {
      const userId = req.headers['x-ha-user-id'] || null;
      const row = userId
        ? db.prepare('SELECT * FROM profiles WHERE id = ? AND (ha_user_id = ? OR ha_user_id IS NULL)').get(req.params.id, userId)
        : db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.params.id);
      if (!row) return res.status(404).json({ error: 'Profile not found' });
      res.json({ ...row, data: JSON.parse(row.data) });
    } catch (err) {
      console.error('[profiles] Get error:', err.message);
      res.status(500).json({ error: 'Failed to get profile' });
    }
  });

  // POST /api/profiles — Créer un profil
  router.post('/', (req, res) => {
    try {
      const { label, data } = req.body;
      if (!label || !data) {
        return res.status(400).json({ error: 'Missing label or data' });
      }

      const dataStr = JSON.stringify(data);
      if (rejectInvalid(res, label, dataStr)) return;

      const id = randomUUID();
      const userId = req.headers['x-ha-user-id'] || null;

      db.prepare(
        `
        INSERT INTO profiles (id, ha_user_id, label, data)
        VALUES (?, ?, ?, ?)
      `
      ).run(id, userId, label, dataStr);

      res.status(201).json({ id, label });
    } catch (err) {
      console.error('[profiles] Create error:', err.message);
      res.status(500).json({ error: 'Failed to create profile' });
    }
  });

  // PUT /api/profiles/:id — Mettre à jour un profil
  router.put('/:id', (req, res) => {
    try {
      const { label, data } = req.body;
      const dataStr = data ? JSON.stringify(data) : null;
      if (rejectInvalid(res, label, dataStr)) return;
      const userId = req.headers['x-ha-user-id'] || null;

      const result = db
        .prepare(
          `
        UPDATE profiles SET
          label = COALESCE(?, label),
          data = COALESCE(?, data),
          updated_at = datetime('now')
        WHERE id = ? AND (ha_user_id = ? OR ha_user_id IS NULL)
      `
        )
        .run(label ?? null, dataStr, req.params.id, userId);

      if (result.changes === 0) return res.status(404).json({ error: 'Profile not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[profiles] Update error:', err.message);
      res.status(500).json({ error: 'Failed to update profile' });
    }
  });

  // DELETE /api/profiles/:id — Supprimer un profil
  router.delete('/:id', (req, res) => {
    try {
      const userId = req.headers['x-ha-user-id'] || null;
      const result = db.prepare('DELETE FROM profiles WHERE id = ? AND (ha_user_id = ? OR ha_user_id IS NULL)').run(req.params.id, userId);
      if (result.changes === 0) return res.status(404).json({ error: 'Profile not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[profiles] Delete error:', err.message);
      res.status(500).json({ error: 'Failed to delete profile' });
    }
  });

  return router;
}
