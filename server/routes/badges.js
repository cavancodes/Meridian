const express = require('express');
const router = express.Router();
const supabase = require('../supabaseClient');
const requireAuth = require('../middleware/authMiddleware');

router.use(requireAuth);

router.get('/', async (req, res) => {
  const { data: allBadges, error: err1 } = await supabase.from('badges').select('*');
  if (err1) return res.status(500).json({ error: err1.message });
  
  const { data: userBadges, error: err2 } = await supabase.from('user_badges')
    .select('*')
    .eq('user_id', req.userId);
  if (err2) return res.status(500).json({ error: err2.message });
  
  const earnedBadgeIds = new Set(userBadges.map(ub => ub.badge_id));
  
  const result = allBadges.map(b => ({
    ...b,
    earned: earnedBadgeIds.has(b.id),
    earned_at: userBadges.find(ub => ub.badge_id === b.id)?.earned_at || null
  }));
  
  res.json(result);
});

module.exports = router;
