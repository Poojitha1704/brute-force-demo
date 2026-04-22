// app.js
const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const sqlite3 = require('sqlite3').verbose();
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const path = require('path');

const app = express();

// Security middleware
app.use(helmet());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public')));

// Session configuration
app.use(session({
  secret: 'replace-with-a-strong-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true }
}));

// === DEMO MODE detection ===
const DEMO_MODE = process.env.DEMO_MODE === 'true';
if (DEMO_MODE) {
  console.log('⚠️ DEMO MODE ACTIVE — rate limiting & lockouts disabled for demonstration');
} else {
  console.log('✅ NORMAL MODE — security protections active');
}

// === Database setup ===
const db = new sqlite3.Database('./users.db');
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT UNIQUE,
    password_hash TEXT,
    failed_attempts INTEGER DEFAULT 0,
    locked_until INTEGER DEFAULT 0
  )`);
});

// === Rate Limiter ===
const loginLimiter = DEMO_MODE
  ? (req, res, next) => next() // Disable limiter in demo mode
  : rateLimit({
      windowMs: 60 * 1000,  // 1 minute
      max: 10,              // 10 requests per minute per IP
      message: 'Too many requests from this IP, slow down.',
      standardHeaders: true,
      legacyHeaders: false,
    });

// === Serve login page ===
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/login.html'));
});

// === Helper: Account lockout check ===
function isLocked(userRow) {
  if (!userRow) return false;
  const now = Date.now();
  return userRow.locked_until && userRow.locked_until > now;
}

// === Login route ===
app.post('/login', loginLimiter, (req, res) => {
  const { username, password } = req.body;

  db.get('SELECT * FROM users WHERE username = ?', [username], (err, user) => {
    if (err) return res.status(500).send('Server error');

    if (!user) {
      console.log(`❌ Failed login for unknown user "${username}" from IP ${req.ip}`);
      return res.send('Invalid credentials');
    }

    if (!DEMO_MODE && isLocked(user)) {
      console.log(`🚫 Login blocked — ${username} is locked until ${new Date(user.locked_until).toLocaleString()}`);
      return res.send('Account locked. Try later.');
    }

    if (bcrypt.compareSync(password, user.password_hash)) {
      // Successful login
      db.run('UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE id = ?', [user.id]);
      req.session.userId = user.id;
      console.log(`✅ Successful login for ${username}`);
      return res.redirect('/secret');
    } else {
      // Wrong password
      if (!DEMO_MODE) {
        const failed = (user.failed_attempts || 0) + 1;
        let lockedUntil = user.locked_until || 0;
        if (failed >= 5) {
          lockedUntil = Date.now() + (15 * 60 * 1000); // 15 mins
        }
        db.run('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?', [failed, lockedUntil, user.id]);
        console.log(`⚠️ Failed login for ${username} (attempt ${failed}) from IP ${req.ip}`);
      } else {
        console.log(`[DEMO_MODE] Skipping lockout for ${username} (would normally increment failed_attempts)`);
      }

      return res.send('Invalid credentials');
    }
  });
});

// === Protected route ===
app.get('/secret', (req, res) => {
  if (!req.session.userId) return res.status(401).send('Login first');
  res.sendFile(path.join(__dirname, 'public/protected.html'));
});

// === Signup route ===
app.post('/signup', (req, res) => {
  const { username, password } = req.body;
  const pwHash = bcrypt.hashSync(password, 10);

  db.run('INSERT INTO users (username, password_hash) VALUES (?, ?)', [username, pwHash], function (err) {
    if (err) {
      console.log(`❌ Signup failed for ${username}: ${err.message}`);
      return res.status(500).send('User creation failed (maybe duplicate)');
    }
    console.log(`👤 New user created: ${username}`);
    res.send('User created. You can login now.');
  });
});

// === Admin view route ===
// Call like: http://localhost:3000/admin/users?secret=change-me
const ADMIN_SECRET = process.env.ADMIN_SECRET || 'change-me';
app.get('/admin/users', (req, res) => {
  if (req.query.secret !== ADMIN_SECRET) return res.status(403).send('Forbidden');

  db.all('SELECT id, username, failed_attempts, locked_until FROM users', [], (err, rows) => {
    if (err) return res.status(500).send('DB error');

    const out = rows.map(r => ({
      id: r.id,
      username: r.username,
      failed_attempts: r.failed_attempts,
      locked_until: r.locked_until ? new Date(r.locked_until).toString() : 'not locked'
    }));

    res.json(out);
  });
});
app.get('/', (req, res) => {
  res.redirect('/login');
});
// === Start server ===
app.listen(3000, () => {
  console.log('🚀 App running on http://localhost:3000');
});
