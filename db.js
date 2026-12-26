const Database = require('better-sqlite3');
const path = require('path');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'supertutor.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('student', 'tutor')),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tutors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    category TEXT NOT NULL,
    city TEXT NOT NULL,
    modes TEXT NOT NULL,
    rate INTEGER NOT NULL,
    first_free INTEGER NOT NULL DEFAULT 1,
    verified INTEGER NOT NULL DEFAULT 1,
    super_tutor INTEGER NOT NULL DEFAULT 0,
    response_time TEXT DEFAULT '2 hrs',
    students_taught INTEGER DEFAULT 1,
    qualifications TEXT NOT NULL,
    headline TEXT NOT NULL,
    bio TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tutor_id INTEGER NOT NULL,
    author_name TEXT NOT NULL,
    rating REAL NOT NULL CHECK(rating >= 1 AND rating <= 5),
    comment TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tutor_id) REFERENCES tutors(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tutor_id INTEGER NOT NULL,
    student_id INTEGER,
    student_name TEXT NOT NULL,
    preferred_date TEXT NOT NULL,
    mode TEXT NOT NULL,
    level TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Accepted', 'Declined', 'Cancelled')),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tutor_id) REFERENCES tutors(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER NOT NULL,
    sender_role TEXT NOT NULL CHECK(sender_role IN ('student', 'tutor')),
    body TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
  );
`);

const tutorCount = db.prepare('SELECT COUNT(*) as c FROM tutors').get().c;
if (tutorCount === 0) {
  const insertTutor = db.prepare(`
    INSERT INTO tutors (name, subject, category, city, modes, rate, first_free, verified, super_tutor, response_time, students_taught, qualifications, headline, bio)
    VALUES (@name, @subject, @category, @city, @modes, @rate, @first_free, @verified, @super_tutor, @response_time, @students_taught, @qualifications, @headline, @bio)
  `);
  const insertReview = db.prepare(`
    INSERT INTO reviews (tutor_id, author_name, rating, comment) VALUES (?, ?, ?, ?)
  `);

  const seed = [
    {
      name: 'Ananya Deshmukh',
      subject: 'Python, Machine Learning & DSA',
      category: 'Coding & AI',
      city: 'Bengaluru',
      modes: JSON.stringify(['Online', 'In-Person']),
      rate: 900,
      first_free: 1,
      verified: 1,
      super_tutor: 1,
      response_time: '1 hr',
      students_taught: 84,
      qualifications: 'M.Tech IISc Bengaluru • 6 yrs exp',
      headline: 'Hands-on Python & ML mentoring for college students and working professionals.',
      bio: 'I break down complex Python, Data Structures, and Machine Learning concepts into weekly mini-projects with live coding and clean notes.'
    },
    {
      name: 'Vikramaditya Rao',
      subject: 'IIT-JEE Physics & Calculus',
      category: 'JEE & NEET',
      city: 'Hyderabad',
      modes: JSON.stringify(['Online', 'In-Person']),
      rate: 1200,
      first_free: 1,
      verified: 1,
      super_tutor: 1,
      response_time: '2 hrs',
      students_taught: 142,
      qualifications: 'B.Tech IIT Hyderabad • 8 yrs exp',
      headline: 'Concept-first JEE Mains & Advanced Physics with daily problem sheets.',
      bio: 'Specializing in Mechanics, Electrodynamics, and Calculus for Class 11-12 and drop-year JEE aspirants.'
    },
    {
      name: 'Priya Nair',
      subject: 'IELTS, Spoken English & Business Comm',
      category: 'English & IELTS',
      city: 'Chennai',
      modes: JSON.stringify(['Online']),
      rate: 650,
      first_free: 1,
      verified: 1,
      super_tutor: 1,
      response_time: '1 hr',
      students_taught: 118,
      qualifications: 'CELTA Certified • MA English • 9 yrs exp',
      headline: 'Band 8+ IELTS prep and confident workplace speaking sessions.',
      bio: 'Personalized speaking mock interviews, Task 1 & Task 2 essay evaluations, and pronunciation coaching.'
    }
  ];

  const tx = db.transaction(() => {
    for (const t of seed) {
      const info = insertTutor.run(t);
      insertReview.run(info.lastInsertRowid, 'Rohan K.', 5, 'Clear explanations, structured sessions, and great progress.');
    }
  });
  tx();
}

module.exports = db;
