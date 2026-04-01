const express = require('express');
const router = express.Router();
const requireAuth = require('../middleware/authMiddleware');

router.use(requireAuth);

const suggestionsPool = [
  "Take a 10-minute walk outside.",
  "Read a book for 20 minutes.",
  "Drink a large glass of water.",
  "Do some quick stretches.",
  "Call a friend or family member.",
  "Practice 5 minutes of mindful breathing.",
  "Jot down 3 things you're grateful for.",
  "Listen to an instrumental album.",
  "Tidy up your physical workspace."
];

router.get('/', (req, res) => {
  const shuffled = suggestionsPool.sort(() => 0.5 - Math.random());
  res.json({ suggestions: shuffled.slice(0, 3) });
});

module.exports = router;
