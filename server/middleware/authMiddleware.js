const supabase = require('../supabaseClient');

const requireAuth = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1] || req.query.token;
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Authorization token missing' });
  }
  
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) {
    console.log('[Auth] Token rejected:', error?.message);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
  
  req.user = user;
  req.userId = user.id;
  next();
};

module.exports = requireAuth;
