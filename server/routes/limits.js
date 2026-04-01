const express = require('express');
const router = express.Router();
const supabase = require('../supabaseClient');
const requireAuth = require('../middleware/authMiddleware');

router.use(requireAuth);

router.get('/', async (req, res) => {
  const { data, error } = await supabase.from('limits').select('*').eq('user_id', req.userId).single();
  if (error && error.code !== 'PGRST116') return res.status(500).json({ error: error.message });
  res.json(data || { global_daily_limit_mins: 0, global_weekly_limit_mins: 0 });
});

router.put('/', async (req, res) => {
  const { global_daily_limit_mins, global_weekly_limit_mins } = req.body;
  const { data: existing } = await supabase.from('limits').select('id').eq('user_id', req.userId).single();
  
  if (existing) {
    const { data, error } = await supabase.from('limits')
      .update({ global_daily_limit_mins, global_weekly_limit_mins })
      .eq('user_id', req.userId)
      .select();
    if (error) return res.status(500).json({ error: error.message });
    return res.json(data[0]);
  } else {
    const { data, error } = await supabase.from('limits')
      .insert([{ user_id: req.userId, global_daily_limit_mins, global_weekly_limit_mins }])
      .select();
    if (error) return res.status(500).json({ error: error.message });
    return res.json(data[0]);
  }
});

module.exports = router;
