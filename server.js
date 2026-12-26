require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev_supertutor_secret';

app.use(cors());
app.use(express.json());

function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try { req.user = jwt.verify(token, JWT_SECRET); } catch (_) {}
  }
  next();
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function formatTutor(row) {
  const reviews = db.prepare('SELECT id, author_name as author, rating, comment as text, created_at FROM reviews WHERE tutor_id = ? ORDER BY id DESC').all(row.id);
  const avg = reviews.length ? Number((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)) : 5.0;
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    subject: row.subject,
    category: row.category,
    city: row.city,
    modes: JSON.parse(row.modes || '["Online"]'),
    rate: row.rate,
    firstFree: Boolean(row.first_free),
    verified: Boolean(row.verified),
    superTutor: Boolean(row.super_tutor),
    responseTime: row.response_time,
    studentsTaught: row.students_taught,
    qual: row.qualifications,
    headline: row.headline,
    bio: row.bio,
    rating: avg,
    reviews
  };
}

function formatBooking(row) {
  const messages = db.prepare('SELECT id, sender_role as sender, body as text, created_at as time FROM messages WHERE booking_id = ? ORDER BY id ASC').all(row.id);
  return {
    id: row.id,
    tutorId: row.tutor_id,
    tutorName: row.tutor_name,
    subject: row.subject,
    rate: row.rate,
    firstFree: Boolean(row.first_free),
    studentName: row.student_name,
    date: row.preferred_date,
    mode: row.mode,
    level: row.level,
    status: row.status,
    messages
  };
}

// Auth routes
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, role = 'student' } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'name, email, and password are required' });
  const safeRole = role === 'tutor' ? 'tutor' : 'student';
  const hash = bcrypt.hashSync(password, 10);
  try {
    const info = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)').run(name.trim(), email.trim().toLowerCase(), hash, safeRole);
    const user = { id: info.lastInsertRowid, name: name.trim(), email: email.trim().toLowerCase(), role: safeRole };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ user, token });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: 'Email already registered' });
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email and password are required' });
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (!row || !bcrypt.compareSync(password, row.password_hash)) return res.status(401).json({ error: 'Invalid credentials' });
  const user = { id: row.id, name: row.name, email: row.email, role: row.role };
  const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
  res.json({ user, token });
});

app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));

// Tutor routes
app.get('/api/tutors', (req, res) => {
  const { q = '', city = '', category = 'All', mode = 'all', maxRate = 10000, freeOnly = 'false' } = req.query;
  const rows = db.prepare('SELECT * FROM tutors ORDER BY super_tutor DESC, id DESC').all();
  let tutors = rows.map(formatTutor);
  if (category && category !== 'All') tutors = tutors.filter(t => t.category === category);
  if (mode && mode !== 'all') tutors = tutors.filter(t => t.modes.includes(mode));
  if (Number(maxRate)) tutors = tutors.filter(t => t.rate <= Number(maxRate));
  if (freeOnly === 'true') tutors = tutors.filter(t => t.firstFree);
  if (q.trim()) {
    const s = q.trim().toLowerCase();
    tutors = tutors.filter(t => `${t.name} ${t.subject} ${t.category} ${t.headline} ${t.bio}`.toLowerCase().includes(s));
  }
  if (city.trim()) {
    const c = city.trim().toLowerCase();
    tutors = tutors.filter(t => `${t.city} ${t.modes.join(' ')}`.toLowerCase().includes(c));
  }
  res.json({ tutors });
});

app.get('/api/tutors/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM tutors WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Tutor not found' });
  res.json({ tutor: formatTutor(row) });
});

app.post('/api/tutors', optionalAuth, (req, res) => {
  const { name, subject, category, city, modes = ['Online'], rate, firstFree = true, qual, headline, bio } = req.body || {};
  if (!name || !subject || !category || !city || !rate || !qual || !headline || !bio) {
    return res.status(400).json({ error: 'All tutor fields are required' });
  }
  const info = db.prepare(`
    INSERT INTO tutors (user_id, name, subject, category, city, modes, rate, first_free, qualifications, headline, bio)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user ? req.user.id : null,
    name.trim(), subject.trim(), category.trim(), city.trim(),
    JSON.stringify(Array.isArray(modes) ? modes : [modes]),
    Number(rate), firstFree ? 1 : 0, qual.trim(), headline.trim(), bio.trim()
  );
  const created = db.prepare('SELECT * FROM tutors WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ tutor: formatTutor(created) });
});

app.post('/api/tutors/:id/reviews', optionalAuth, (req, res) => {
  const { author, rating, text } = req.body || {};
  const tutor = db.prepare('SELECT id FROM tutors WHERE id = ?').get(req.params.id);
  if (!tutor) return res.status(404).json({ error: 'Tutor not found' });
  if (!text || !rating) return res.status(400).json({ error: 'rating and text are required' });
  const authorName = (req.user && req.user.name) || author || 'Student';
  db.prepare('INSERT INTO reviews (tutor_id, author_name, rating, comment) VALUES (?, ?, ?, ?)')
    .run(tutor.id, authorName, Number(rating), text.trim());
  const updated = db.prepare('SELECT * FROM tutors WHERE id = ?').get(tutor.id);
  res.status(201).json({ tutor: formatTutor(updated) });
});

// Booking routes
app.get('/api/bookings', (_req, res) => {
  const rows = db.prepare(`
    SELECT b.*, t.name as tutor_name, t.subject, t.rate, t.first_free
    FROM bookings b JOIN tutors t ON t.id = b.tutor_id ORDER BY b.id DESC
  `).all();
  res.json({ bookings: rows.map(formatBooking) });
});

app.post('/api/bookings', optionalAuth, (req, res) => {
  const { tutorId, studentName, date, mode, level, message } = req.body || {};
  if (!tutorId || !date || !mode || !level || !message) return res.status(400).json({ error: 'All booking fields are required' });
  const sName = (req.user && req.user.name) || studentName || 'Student';
  const info = db.prepare('INSERT INTO bookings (tutor_id, student_id, student_name, preferred_date, mode, level) VALUES (?, ?, ?, ?, ?, ?)')
    .run(Number(tutorId), req.user ? req.user.id : null, sName, date, mode, level);
  db.prepare('INSERT INTO messages (booking_id, sender_role, body) VALUES (?, ?, ?)').run(info.lastInsertRowid, 'student', message.trim());
  const row = db.prepare('SELECT b.*, t.name as tutor_name, t.subject, t.rate, t.first_free FROM bookings b JOIN tutors t ON t.id = b.tutor_id WHERE b.id = ?').get(info.lastInsertRowid);
  res.status(201).json({ booking: formatBooking(row) });
});

app.patch('/api/bookings/:id/status', (req, res) => {
  const { status } = req.body || {};
  if (!['Pending', 'Accepted', 'Declined', 'Cancelled'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const info = db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Booking not found' });
  res.json({ id: Number(req.params.id), status });
});

app.post('/api/bookings/:id/messages', (req, res) => {
  const { sender = 'student', text } = req.body || {};
  if (!text) return res.status(400).json({ error: 'text is required' });
  const role = sender === 'tutor' ? 'tutor' : 'student';
  const booking = db.prepare('SELECT id FROM bookings WHERE id = ?').get(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found' });
  const info = db.prepare('INSERT INTO messages (booking_id, sender_role, body) VALUES (?, ?, ?)').run(booking.id, role, text.trim());
  res.status(201).json({ id: info.lastInsertRowid, sender: role, text: text.trim() });
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'SuperTutor.in API' }));

// Serve index.html from root
app.use(express.static(__dirname));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.listen(PORT, () => console.log(`SuperTutor.in running on port ${PORT}`));
