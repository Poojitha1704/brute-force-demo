// reset_user.js
const sqlite3 = require('sqlite3').verbose();
const username = process.argv[2] || 'gokul';
const db = new sqlite3.Database('./users.db');
db.run('UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE username = ?', [username], function(err) {
  if (err) console.error('DB error:', err.message);
  else console.log(`Reset done for ${username}. Rows affected: ${this.changes}`);
  db.close();
});

