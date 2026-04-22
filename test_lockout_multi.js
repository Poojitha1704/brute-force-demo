// test_lockout_multi.js
// SAFE bounded testing script.
// Reads all usernames from local users.db and performs up to N wrong attempts per user.
// Usage examples:
//   node test_lockout_multi.js               # default: max=50, no reset
//   node test_lockout_multi.js --max=20      # max 20 wrongs per user
//   node test_lockout_multi.js --max=20 --reset   # reset counters before testing
//   node test_lockout_multi.js --only=gokul,tester  # comma-separated subset

const axios = require('axios').default;
const qs = require('qs');
const sqlite3 = require('sqlite3').verbose();

// --- Parse simple CLI args ---
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const p = argv.find(a => a.startsWith(`--${name}=`));
  if (p) return p.split('=')[1];
  return fallback;
};
const flag = (name) => argv.includes(`--${name}`);

const MAX_PER_USER = parseInt(arg('max', '50'), 10);      // default 50 wrongs
const DO_RESET = flag('reset');                          // reset counters before testing
const ONLY = arg('only', null);                          // comma list of usernames to target, or null

const DB_PATH = './users.db';
const LOGIN_URL = 'http://localhost:3000/login';        // change if your server runs elsewhere
const usernameFilter = ONLY ? new Set(ONLY.split(',').map(s => s.trim()).filter(Boolean)) : null;

// small helper to generate wrong passwords
function genWrongs(n) {
  return Array.from({length: n}, (_, i) => `wrong${i+1}`);
}

// --- DB helpers ---
function getAllUsers(cb) {
  const db = new sqlite3.Database(DB_PATH, sqlite3.OPEN_READONLY, (err) => {
    if (err) return cb(err);
  });
  db.all('SELECT username FROM users', [], (err, rows) => {
    db.close();
    if (err) return cb(err);
    const users = rows.map(r => r.username).filter(Boolean);
    cb(null, users);
  });
}

function resetUserCounters(username, cb) {
  const db = new sqlite3.Database(DB_PATH);
  db.run('UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE username = ?', [username], function(err) {
    db.close();
    cb(err);
  });
}

function isLockedTimestampFor(username, cb) {
  const db = new sqlite3.Database(DB_PATH, sqlite3.OPEN_READONLY);
  db.get('SELECT locked_until FROM users WHERE username = ?', [username], (err, row) => {
    db.close();
    if (err) return cb(err);
    cb(null, row && row.locked_until ? row.locked_until : null);
  });
}

// --- HTTP login attempt ---
async function tryLogin(username, password) {
  try {
    const resp = await axios.post(LOGIN_URL, qs.stringify({ username, password }), {
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      maxRedirects: 0,
      validateStatus: s => true
    });
    return { status: resp.status, body: resp.data };
  } catch (err) {
    return { error: err.message };
  }
}

// --- Main logic per user ---
async function testUser(username) {
  console.log(`\n== Testing user: ${username} ==`);
  if (DO_RESET) {
    await new Promise((res) => resetUserCounters(username, (e) => { if (e) console.error('Reset error for', username, e); res(); }));
    console.log('  counters reset (if user existed)');
  } else {
    // show current locked state
    const ts = await new Promise((res) => isLockedTimestampFor(username, (e, t) => res(e ? null : t)));
    if (ts) {
      console.log('  current locked_until:', new Date(ts).toString());
    } else {
      console.log('  not currently locked (or no record)');
    }
  }

  const wrongs = genWrongs(MAX_PER_USER);
  for (let i = 0; i < wrongs.length; i++) {
    const pw = wrongs[i];
    process.stdout.write(`  [${username}] Attempt ${i+1}/${wrongs.length} with "${pw}" ... `);
    const res = await tryLogin(username, pw);
    if (res.error) {
      console.log('ERROR:', res.error);
      break; // stop on network/axios error
    }
    // Log concise response
    const bodyStr = (typeof res.body === 'string') ? res.body : JSON.stringify(res.body);
    console.log(`Status ${res.status} - ${bodyStr}`);

    // If server indicates account locked, stop for this user
    if (typeof bodyStr === 'string' && bodyStr.toLowerCase().includes('locked')) {
      console.log(`  -> Account locked for ${username}. Stopping attempts for this user.`);
      break;
    }

    // small safe sleep to avoid spamming too fast (100ms)
    await new Promise(r => setTimeout(r, 100));
  }

  // show final DB locked state
  const finalTs = await new Promise((res) => isLockedTimestampFor(username, (e, t) => res(e ? null : t)));
  console.log(`  Final locked_until: ${finalTs ? new Date(finalTs).toString() : 'not locked'}`);
}

// --- Run all ---
getAllUsers(async (err, users) => {
  if (err) {
    console.error('Failed to read users from DB:', err);
    process.exit(1);
  }
  if (!users || users.length === 0) {
    console.log('No users found in DB.');
    process.exit(0);
  }

  // apply optional filter
  let candidates = users;
  if (usernameFilter) {
    candidates = users.filter(u => usernameFilter.has(u));
    if (candidates.length === 0) {
      console.log('No usernames matched --only filter. Available users:', users.join(', '));
      process.exit(0);
    }
  }

  console.log('Users to test:', candidates.join(', '));
  for (const u of candidates) {
    await testUser(u);
  }
  console.log('\nAll done.');
  process.exit(0);
});
