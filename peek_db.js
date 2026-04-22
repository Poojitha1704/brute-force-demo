// peek_db.js
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./users.db', sqlite3.OPEN_READONLY, (err) => {
  if (err) return console.error('Failed to open DB:', err.message);
});

db.all('SELECT id, username, failed_attempts, locked_until FROM users', [], (err, rows) => {
  if (err) {
    console.error('Query error:', err.message);
    db.close();
    return;
  }
  if (!rows || rows.length === 0) {
    console.log('No users found.');
  } else {
    console.log('Users:');
    rows.forEach(r => {
      const locked = r.locked_until ? new Date(r.locked_until).toString() : 'not locked';
      console.log(`id=${r.id}\tusername=${r.username}\tfailed_attempts=${r.failed_attempts}\tlocked_until=${locked}`);
    });
  }
  db.close();
});
