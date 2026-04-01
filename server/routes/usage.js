const express = require('express');
const router = express.Router();
const supabase = require('../supabaseClient');
const requireAuth = require('../middleware/authMiddleware');

// Step 2 POST /usage/log exactly as prompted
router.post('/log', async (req, res) => {
  console.log('[/usage/log] Incoming request');
  console.log('[/usage/log] Headers:', req.headers.authorization || req.query.token ? 'Token present' : 'NO TOKEN');
  console.log('[/usage/log] Body:', req.body);
  
  const authHeader = req.headers.authorization;
  let token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : req.query.token;
  
  if (!token) {
    console.log('[/usage/log] Rejected: no auth token');
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    console.log('[Auth] Token rejected:', authError?.message);
    return res.status(401).json({ error: 'Invalid token' });
  }
  console.log('[/usage/log] Authenticated user:', user.id);

  let { domain, duration_seconds } = req.body;
  if (!domain || duration_seconds === undefined || duration_seconds <= 0) {
    console.log('[/usage/log] Rejected: invalid body');
    return res.status(400).json({ error: 'Invalid body' });
  }
  domain = domain.replace(/^https?:\/\//, '').replace(/^www\./, '').toLowerCase().trim().replace(/\/$/, '').split('/')[0];
  console.log('[/usage/log] Normalized domain:', domain);

  const { data: trackedSites, error: sitesError } = await supabase
    .from('tracked_sites')
    .select('domain')
    .eq('user_id', user.id);

  if (sitesError) {
    console.log('[/usage/log] Supabase sites error:', sitesError);
    return res.status(500).json({ error: 'DB error' });
  }

  const normalizedTracked = trackedSites.map(s =>
    s.domain.replace(/^www\./, '').toLowerCase().trim()
  );
  console.log('[/usage/log] User tracks:', normalizedTracked);

  if (!normalizedTracked.includes(domain)) {
    console.log('[/usage/log] Domain not tracked, ignoring:', domain);
    return res.status(200).json({ message: 'Domain not tracked' });
  }

  const today = new Date().toISOString().split('T')[0];

  const { data: existing } = await supabase
    .from('usage_logs')
    .select('id, duration_seconds')
    .eq('user_id', user.id)
    .eq('domain', domain)
    .eq('date', today)
    .single();

  let upsertResult;
  if (existing) {
    upsertResult = await supabase
      .from('usage_logs')
      .update({ duration_seconds: existing.duration_seconds + duration_seconds })
      .eq('id', existing.id);
  } else {
    upsertResult = await supabase
      .from('usage_logs')
      .insert({ user_id: user.id, domain, date: today, duration_seconds });
  }

  if (upsertResult.error) {
    console.log('[/usage/log] Upsert error:', upsertResult.error);
    return res.status(500).json({ error: 'DB write failed' });
  }

  console.log('[/usage/log] Success — logged', duration_seconds, 'seconds for', domain);
  
  // Custom: return blocked state if limits exceeded
  const { data: trackCheck } = await supabase.from('tracked_sites').select('daily_limit_mins').eq('user_id', user.id).eq('domain', domain).single();
  let totalDur = existing ? existing.duration_seconds + duration_seconds : duration_seconds;
  
  if (trackCheck && trackCheck.daily_limit_mins && Math.floor(totalDur / 60) >= trackCheck.daily_limit_mins) {
      return res.status(200).json({ success: true, blocked: true, domain });
  }

  const { data: gl } = await supabase.from('limits').select('global_daily_limit_mins').eq('user_id', user.id).single();
  if (gl && gl.global_daily_limit_mins) {
     const { data: aL } = await supabase.from('usage_logs').select('duration_seconds').eq('user_id', user.id).eq('date', today);
     const sum = (aL || []).reduce((a,c)=> a + c.duration_seconds, 0);
     if (Math.floor(sum/60) >= gl.global_daily_limit_mins) {
         return res.status(200).json({ success: true, blocked: true, domain });
     }
  }
  
  return res.status(200).json({ success: true });
});

// The rest uses the middleware
router.use(requireAuth);

router.get('/daily', async (req, res) => {
  const date = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase.from('usage_logs').select('domain, duration_seconds').eq('user_id', req.userId).eq('date', date).order('duration_seconds', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

router.get('/weekly', async (req, res) => {
  const today = new Date();
  const dateStrings = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    dateStrings.push(d.toISOString().split('T')[0]);
  }
  const startDate = dateStrings[6];
  const endDate = dateStrings[0];
  const { data, error } = await supabase.from('usage_logs').select('domain, duration_seconds, date').eq('user_id', req.userId).gte('date', startDate).lte('date', endDate);
  if (error) return res.status(500).json({ error: error.message });
  const raw = data || [];
  const siteMap = {};
  raw.forEach(r => { siteMap[r.domain] = (siteMap[r.domain] || 0) + r.duration_seconds; });
  const by_site = Object.entries(siteMap).map(([domain, total_seconds]) => ({ domain, total_seconds }));
  const dayMap = {};
  dateStrings.forEach(ds => dayMap[ds] = 0);
  raw.forEach(r => { if (dayMap[r.date] !== undefined) dayMap[r.date] += r.duration_seconds; });
  const by_day = dateStrings.reverse().map(date => ({ date, total_seconds: dayMap[date] }));
  res.json({ by_site, by_day });
});

router.get('/status', async (req, res) => {
  const domain = req.query.domain;
  if (!domain) return res.json({ blocked: false });
  const date = new Date().toISOString().split('T')[0];
  const { data: trackCheck } = await supabase.from('tracked_sites').select('daily_limit_mins').eq('user_id', req.userId).eq('domain', domain).single();
  const { data: existing } = await supabase.from('usage_logs').select('duration_seconds').eq('user_id', req.userId).eq('domain', domain).eq('date', date).single();
  let blocked = false;
  let total = existing ? existing.duration_seconds : 0;
  if (trackCheck && trackCheck.daily_limit_mins && Math.floor(total / 60) >= trackCheck.daily_limit_mins) blocked = true;
  const { data: globalLimit } = await supabase.from('limits').select('global_daily_limit_mins').eq('user_id', req.userId).single();
  if (!blocked && globalLimit && globalLimit.global_daily_limit_mins) {
    const { data: allUsage } = await supabase.from('usage_logs').select('duration_seconds').eq('user_id', req.userId).eq('date', date);
    const sum = (allUsage || []).reduce((a,c) => a + c.duration_seconds, 0);
    if (Math.floor(sum / 60) >= globalLimit.global_daily_limit_mins) blocked = true;
  }
  res.json({ blocked });
});

router.get('/streak', async (req, res) => {
  const dateStr = new Date().toISOString().split('T')[0];
  let { data: streakRow } = await supabase.from('streaks').select('*').eq('user_id', req.userId).single();
  if (!streakRow) {
    const { data: newS } = await supabase.from('streaks').insert([{ user_id: req.userId, current_streak: 0, longest_streak: 0, last_active_date: dateStr }]).select().single();
    streakRow = newS;
  }
  if (streakRow.last_active_date !== dateStr) {
     const yd = new Date(); yd.setDate(yd.getDate() - 1);
     const yesterdayStr = yd.toISOString().split('T')[0];
     const { data: yLogs } = await supabase.from('usage_logs').select('*').eq('user_id', req.userId).eq('date', yesterdayStr);
     const { data: sites } = await supabase.from('tracked_sites').select('*').eq('user_id', req.userId);
     const { data: gl } = await supabase.from('limits').select('*').eq('user_id', req.userId).single();
     let broken = false;
     let sum = 0;
     (yLogs || []).forEach(log => {
        sum += log.duration_seconds;
        const s = (sites || []).find(x => x.domain === log.domain);
        if (s && s.daily_limit_mins && Math.floor(log.duration_seconds / 60) >= s.daily_limit_mins) broken = true;
     });
     let gLimit = gl ? gl.global_daily_limit_mins : null;
     if (gLimit && Math.floor(sum / 60) >= gLimit) broken = true;
     const newS = broken ? 0 : streakRow.current_streak + 1;
     const maxS = Math.max(newS, streakRow.longest_streak);
     const { data: uS } = await supabase.from('streaks').update({ current_streak: newS, longest_streak: maxS, last_active_date: dateStr }).eq('user_id', req.userId).select().single();
     streakRow = uS;
     const milestones = { 1: 'Perfect Day', 3: '3-Day Streak', 7: '7-Day Streak', 30: 'Discipline Master' };
     if (milestones[newS]) {
         const { data: badgeObj } = await supabase.from('badges').select('id').eq('name', milestones[newS]).single();
         if (badgeObj) {
            const { data: earned } = await supabase.from('user_badges').select('id').eq('badge_id', badgeObj.id).eq('user_id', req.userId).single();
            if (!earned) await supabase.from('user_badges').insert([{ user_id: req.userId, badge_id: badgeObj.id }]);
         }
     }
  }
  res.json(streakRow);
});

module.exports = router;
