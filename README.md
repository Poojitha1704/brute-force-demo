# Safe Brute-force Demo (local)

## Setup
1. Open this folder in VS Code.
2. Open a terminal and run:
   ```bash
   npm init -y
   npm install express sqlite3 bcryptjs express-rate-limit body-parser express-session helmet axios qs
   ```
3. Add an image file at `public/img/sample.jpg` (or edit `protected.html`).

## Run server
```bash
node app.js
```
Visit `http://localhost:3000/login` and create a user with the signup form (e.g., username `tester`, password `SafePass123!`).

## Run bounded test
```bash
node test_lockout.js
```
This script will try a small number of wrong passwords and stop when lockout occurs.

## Notes
- This project is **only** for learning defensive measures. Do not use these scripts against systems you don't own.
- You can tweak lockout thresholds in `app.js` for experimentation.
