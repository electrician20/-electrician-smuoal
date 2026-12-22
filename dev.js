// מפעיל שרת + ממשק יחד ופותח את הדפדפן כשהכול מוכן. הרצה: npm run dev
const { spawn, exec } = require('child_process');
const http = require('http');
const path = require('path');

const isWin = process.platform === 'win32';
const npm = isWin ? 'npm.cmd' : 'npm';
const URL = 'http://localhost:5173';

function run(name, dir, script) {
  const p = spawn(npm, ['run', script], { cwd: path.join(__dirname, dir), stdio: 'inherit', shell: isWin });
  p.on('exit', (code) => {
    console.log(`[${name}] נעצר (קוד ${code})`);
    process.exit(code || 0);
  });
  return p;
}

// עדכון מבנה מסד הנתונים לפני ההפעלה (השרת מסרב לעלות אם יש מיגרציות ממתינות)
const migrate = require('child_process').spawnSync(npm, ['run', 'migrate'], { cwd: path.join(__dirname, 'server'), stdio: 'inherit', shell: isWin });
if (migrate.status !== 0) {
  console.error('עדכון מסד הנתונים נכשל. ודאו ש-PostgreSQL פועל.');
  process.exit(1);
}

const procs = [run('שרת', 'server', 'dev'), run('ממשק', 'client', 'dev')];
process.on('SIGINT', () => { procs.forEach((p) => p.kill()); process.exit(0); });

// ממתין שהממשק יעלה, ואז פותח דפדפן
let tries = 0;
const timer = setInterval(() => {
  http.get(URL, (res) => {
    res.resume();
    clearInterval(timer);
    console.log(`\nהמערכת מוכנה: ${URL}\n`);
    const cmd = isWin ? `start "" ${URL}` : process.platform === 'darwin' ? `open ${URL}` : `xdg-open ${URL}`;
    exec(cmd, () => {});
  }).on('error', () => {
    if (++tries > 60) {
      clearInterval(timer);
      console.log(`הממשק לא עלה תוך דקה. בדקו שגיאות למעלה, ופתחו ידנית: ${URL}`);
    }
  });
}, 1000);
