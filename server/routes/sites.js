const express = require('express');
const router = express.Router();
const supabase = require('../supabaseClient');
const requireAuth = require('../middleware/authMiddleware');

router.use(requireAuth);

// GET /sites
router.get('/', async (req, res) => {
  const { data, error } = await supabase.from('tracked_sites').select('*').eq('user_id', req.userId);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// POST /sites
router.post('/', async (req, res) => {
  let { domain, display_name, daily_limit_mins, weekly_limit_mins } = req.body;
  domain = domain.replace(/^https?:\/\//, '').replace(/^www\./, '').toLowerCase().trim().replace(/\/$/, '').split('/')[0];
  
  const { data, error } = await supabase.from('tracked_sites').insert([{
    user_id: req.userId,
    domain,
    display_name: display_name || domain,
    daily_limit_mins,
    weekly_limit_mins
  }]).select();
  
  if (error) return res.status(500).json({ error: error.message });
  res.json(data[0]);
});

// PUT /sites/:id
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const updates = req.body;
  
  const { data, error } = await supabase.from('tracked_sites')
    .update(updates)
    .eq('id', id)
    .eq('user_id', req.userId)
    .select();
    
  if (error) return res.status(500).json({ error: error.message });
  res.json(data[0]);
});

// DELETE /sites/:id
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  const { error } = await supabase.from('tracked_sites').delete().eq('id', id).eq('user_id', req.userId);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

module.exports = router;
