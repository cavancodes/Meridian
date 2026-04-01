require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Postman)
    if (!origin) return callback(null, true);
    // Allow localhost
    if (origin.includes('localhost')) return callback(null, true);
    // Allow Chrome extensions
    if (origin.startsWith('chrome-extension://')) return callback(null, true);
    // Allow any website (needed for extension content scripts)
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Handle preflight requests
app.options('/{*path}', cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../client')));

// Basic health check
app.get('/api/health', (req, res) => res.json({ status: 'ok', message: 'Meridian API is running' }));

// Routes will be imported here
// app.use('/api/auth', require('./routes/auth'));
// app.use('/api/sites', require('./routes/sites'));
// app.use('/api/usage', require('./routes/usage'));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/sites', require('./routes/sites'));
app.use('/api/usage', require('./routes/usage'));
app.use('/api/limits', require('./routes/limits'));
app.use('/api/badges', require('./routes/badges'));
app.use('/api/suggestions', require('./routes/suggestions'));

app.get('/{*path}', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
