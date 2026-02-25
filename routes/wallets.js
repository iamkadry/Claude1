const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function isMember(walletId, userId) {
  return !!db.prepare('SELECT 1 FROM wallet_members WHERE wallet_id = ? AND user_id = ?').get(walletId, userId);
}

// GET /api/wallets — list wallets the user belongs to
router.get('/', (req, res) => {
  const wallets = db.prepare(`
    SELECT w.id, w.name, w.type, w.total_budget, w.invite_code, w.owner_id, w.created_at,
           u.display_name AS owner_name
    FROM wallets w
    JOIN wallet_members wm ON wm.wallet_id = w.id
    JOIN users u ON u.id = w.owner_id
    WHERE wm.user_id = ?
    ORDER BY w.created_at ASC
  `).all(req.user.id);
  res.json(wallets);
});

// POST /api/wallets — create wallet
router.post('/', (req, res) => {
  const { name, type = 'personal', total_budget } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  if (!['personal', 'shared'].includes(type)) return res.status(400).json({ error: 'type must be personal or shared' });

  let invite_code = null;
  if (type === 'shared') {
    let attempts = 0;
    do {
      invite_code = generateInviteCode();
      attempts++;
    } while (
      db.prepare('SELECT 1 FROM wallets WHERE invite_code = ?').get(invite_code) && attempts < 10
    );
  }

  const result = db.prepare(
    'INSERT INTO wallets (name, type, total_budget, invite_code, owner_id) VALUES (?, ?, ?, ?, ?)'
  ).run(name.trim(), type, total_budget || null, invite_code, req.user.id);

  const walletId = result.lastInsertRowid;
  db.prepare('INSERT INTO wallet_members (wallet_id, user_id) VALUES (?, ?)').run(walletId, req.user.id);

  const wallet = db.prepare('SELECT * FROM wallets WHERE id = ?').get(walletId);
  res.status(201).json(wallet);
});

// POST /api/wallets/join — join via invite code
router.post('/join', (req, res) => {
  const { invite_code } = req.body;
  if (!invite_code) return res.status(400).json({ error: 'invite_code is required' });

  const wallet = db.prepare('SELECT * FROM wallets WHERE invite_code = ?').get(invite_code.toUpperCase());
  if (!wallet) return res.status(404).json({ error: 'No wallet found with that code' });

  if (isMember(wallet.id, req.user.id)) {
    return res.status(409).json({ error: 'You are already a member of this wallet' });
  }

  db.prepare('INSERT INTO wallet_members (wallet_id, user_id) VALUES (?, ?)').run(wallet.id, req.user.id);
  res.json({ message: 'Joined successfully', wallet });
});

// GET /api/wallets/:id — wallet detail with members + category budgets
router.get('/:id', (req, res) => {
  const walletId = parseInt(req.params.id);
  if (!isMember(walletId, req.user.id)) return res.status(403).json({ error: 'Access denied' });

  const wallet = db.prepare('SELECT * FROM wallets WHERE id = ?').get(walletId);
  if (!wallet) return res.status(404).json({ error: 'Wallet not found' });

  const members = db.prepare(`
    SELECT u.id, u.username, u.display_name, wm.joined_at
    FROM wallet_members wm
    JOIN users u ON u.id = wm.user_id
    WHERE wm.wallet_id = ?
  `).all(walletId);

  const category_budgets = db.prepare(
    'SELECT category, budget FROM category_budgets WHERE wallet_id = ?'
  ).all(walletId);

  res.json({ ...wallet, members, category_budgets });
});

// PATCH /api/wallets/:id — update name or total_budget (owner only)
router.patch('/:id', (req, res) => {
  const walletId = parseInt(req.params.id);
  const wallet = db.prepare('SELECT * FROM wallets WHERE id = ?').get(walletId);
  if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
  if (wallet.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can edit this wallet' });

  const { name, total_budget } = req.body;
  const newName = name !== undefined ? name.trim() : wallet.name;
  const newBudget = total_budget !== undefined ? (total_budget || null) : wallet.total_budget;

  db.prepare('UPDATE wallets SET name = ?, total_budget = ? WHERE id = ?').run(newName, newBudget, walletId);
  res.json(db.prepare('SELECT * FROM wallets WHERE id = ?').get(walletId));
});

// GET /api/wallets/:id/code — get invite code (members only)
router.get('/:id/code', (req, res) => {
  const walletId = parseInt(req.params.id);
  if (!isMember(walletId, req.user.id)) return res.status(403).json({ error: 'Access denied' });

  const wallet = db.prepare('SELECT invite_code, type FROM wallets WHERE id = ?').get(walletId);
  if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
  if (wallet.type !== 'shared') return res.status(400).json({ error: 'This is not a shared wallet' });

  res.json({ invite_code: wallet.invite_code });
});

// PUT /api/wallets/:id/budgets — upsert category budgets
router.put('/:id/budgets', (req, res) => {
  const walletId = parseInt(req.params.id);
  if (!isMember(walletId, req.user.id)) return res.status(403).json({ error: 'Access denied' });

  const { category_budgets, total_budget } = req.body;

  if (total_budget !== undefined) {
    const wallet = db.prepare('SELECT owner_id FROM wallets WHERE id = ?').get(walletId);
    if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
    db.prepare('UPDATE wallets SET total_budget = ? WHERE id = ?').run(total_budget || null, walletId);
  }

  if (Array.isArray(category_budgets)) {
    const upsert = db.prepare(`
      INSERT INTO category_budgets (wallet_id, category, budget)
      VALUES (?, ?, ?)
      ON CONFLICT(wallet_id, category) DO UPDATE SET budget = excluded.budget
    `);
    const deleteZero = db.prepare('DELETE FROM category_budgets WHERE wallet_id = ? AND category = ?');

    const doUpserts = db.transaction((items) => {
      for (const { category, budget } of items) {
        if (!category) continue;
        if (!budget || budget <= 0) {
          deleteZero.run(walletId, category);
        } else {
          upsert.run(walletId, category, budget);
        }
      }
    });
    doUpserts(category_budgets);
  }

  const updated = db.prepare('SELECT * FROM wallets WHERE id = ?').get(walletId);
  const updatedBudgets = db.prepare('SELECT category, budget FROM category_budgets WHERE wallet_id = ?').all(walletId);
  res.json({ ...updated, category_budgets: updatedBudgets });
});

// DELETE /api/wallets/:id — owner deletes, non-owner leaves
router.delete('/:id', (req, res) => {
  const walletId = parseInt(req.params.id);
  const wallet = db.prepare('SELECT * FROM wallets WHERE id = ?').get(walletId);
  if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
  if (!isMember(walletId, req.user.id)) return res.status(403).json({ error: 'Access denied' });

  if (wallet.owner_id === req.user.id) {
    db.prepare('DELETE FROM wallets WHERE id = ?').run(walletId);
    res.json({ message: 'Wallet deleted' });
  } else {
    db.prepare('DELETE FROM wallet_members WHERE wallet_id = ? AND user_id = ?').run(walletId, req.user.id);
    res.json({ message: 'Left wallet' });
  }
});

module.exports = router;
