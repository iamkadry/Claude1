const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

function isMember(walletId, userId) {
  return !!db.prepare('SELECT 1 FROM wallet_members WHERE wallet_id = ? AND user_id = ?').get(walletId, userId);
}

// GET /api/wallets/:id/entries?year=&month=
router.get('/', (req, res) => {
  const walletId = parseInt(req.params.id);
  if (!isMember(walletId, req.user.id)) return res.status(403).json({ error: 'Access denied' });

  const { year, month } = req.query;
  let query = `
    SELECT e.*, u.display_name AS added_by_name
    FROM entries e
    JOIN users u ON u.id = e.user_id
    WHERE e.wallet_id = ?
  `;
  const params = [walletId];

  if (year && month) {
    const pad = String(month).padStart(2, '0');
    query += ` AND e.date LIKE ?`;
    params.push(`${year}-${pad}-%`);
  }

  query += ' ORDER BY e.date DESC, e.created_at DESC';
  const entries = db.prepare(query).all(...params);
  res.json(entries);
});

// POST /api/wallets/:id/entries
router.post('/', (req, res) => {
  const walletId = parseInt(req.params.id);
  if (!isMember(walletId, req.user.id)) return res.status(403).json({ error: 'Access denied' });

  const { type, amount, category, description = '', date } = req.body;
  if (!type || !['income', 'expense'].includes(type)) {
    return res.status(400).json({ error: 'type must be income or expense' });
  }
  if (!amount || isNaN(amount) || Number(amount) <= 0) {
    return res.status(400).json({ error: 'amount must be a positive number' });
  }
  if (!category) return res.status(400).json({ error: 'category is required' });
  if (!date) return res.status(400).json({ error: 'date is required' });

  const result = db.prepare(`
    INSERT INTO entries (wallet_id, user_id, type, amount, category, description, date)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(walletId, req.user.id, type, Number(amount), category, description.trim(), date);

  const entry = db.prepare(`
    SELECT e.*, u.display_name AS added_by_name
    FROM entries e JOIN users u ON u.id = e.user_id
    WHERE e.id = ?
  `).get(result.lastInsertRowid);

  res.status(201).json(entry);
});

// DELETE /api/wallets/:id/entries/:eid
router.delete('/:eid', (req, res) => {
  const walletId = parseInt(req.params.id);
  const entryId = parseInt(req.params.eid);
  if (!isMember(walletId, req.user.id)) return res.status(403).json({ error: 'Access denied' });

  const entry = db.prepare('SELECT * FROM entries WHERE id = ? AND wallet_id = ?').get(entryId, walletId);
  if (!entry) return res.status(404).json({ error: 'Entry not found' });
  if (entry.user_id !== req.user.id) return res.status(403).json({ error: 'You can only delete your own entries' });

  db.prepare('DELETE FROM entries WHERE id = ?').run(entryId);
  res.json({ message: 'Entry deleted' });
});

module.exports = router;
