// Copies the phone version (../phone) into www/ for the native app.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'phone');
const dst = path.join(__dirname, 'www');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true, filter: (p) => !/README\.md$|\.zip$/.test(p) });
console.log('www/ updated from phone/');
