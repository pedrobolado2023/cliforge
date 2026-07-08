const express = require('express');
const schedulerService = require('../services/scheduler');

const router = express.Router();

// GET /api/scheduler/settings — Get settings
router.get('/settings', (req, res) => {
  try {
    const settings = schedulerService.getSettings();
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/scheduler/settings — Save settings
router.post('/settings', (req, res) => {
  try {
    const settings = schedulerService.saveSettings(req.body);
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/scheduler/queue — Get queue list
router.get('/queue', (req, res) => {
  try {
    const queue = schedulerService.getQueue();
    res.json({ success: true, queue });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/scheduler/queue/:id/publish — Publish item immediately
router.post('/queue/:id/publish', async (req, res) => {
  try {
    const item = await schedulerService.publishItem(req.params.id);
    res.json({ success: true, item });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/scheduler/queue/:id — Remove item from queue
router.delete('/queue/:id', (req, res) => {
  try {
    schedulerService.removeItem(req.params.id);
    res.json({ success: true, message: 'Item removido da fila com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
