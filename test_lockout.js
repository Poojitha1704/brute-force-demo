// test_lockout.js — accepts --user or env TEST_USER
const axios = require('axios').default;
const qs = require('qs');
const sqlite3 = require('sqlite3').verbose();

// parse CLI args simple style (--user=name)
const argv = process.argv.slice(2);
function getArg(name, fallback) {
  const m = argv.find(a => a.startsWith(`--${name}=`));
  if (m) return m.split('=')[1];
  return fallback;
}

const username = getArg('user', process.env.TEST_USER || 'gokul'); // default 'gokul'

// small wrong-password list
const wrongs = Array.from({length: 50}, (_, i) => `wrong${i+1}`);

// optional reset of the user counters
function resetUser(cb) {
  const db = new sqlite3.Database('./users.db');
  db.run('UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE username = ?', [username], function(err) {
    db.close();
    cb(err);
  });
}

async function tryLogin(password) {
  try {
    const resp = await axios.post('http://localhost:3000/login', qs.stringify({ username, password }), {
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      maxRedirects: 0,
      validateStatus: s => true
    });
    return { status: resp.status, body: resp.data };
  } catch (err) {
    return { error: err.message };
  }
}

(async () => {
  console.log('Target username:', username);
  resetUser(async (err) => {
    if (err) console.error('Reset failed:', err);
    else console.log('Counters reset. Starting bounded test...');
    for (let i = 0; i < wrongs.length; i++) {
      console.log(`Attempt ${i+1} with "${wrongs[i]}"`);
      const r = await tryLogin(wrongs[i]);
      if (r.error) { console.error('Error:', r.error); break; }
      console.log('Status:', r.status, 'Body:', r.body);
      if (typeof r.body === 'string' && r.body.toLowerCase().includes('locked')) {
        console.log('Account locked — stopping.');
        break;
      }
      await new Promise(s => setTimeout(s, 100)); // small delay
    }
    console.log('Done.');
  });
})();
