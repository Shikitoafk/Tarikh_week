import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const serverProc = spawn('node', ['server/index.mjs'], {
  stdio: 'inherit',
  shell: false,
});

const viteProc = spawn(npmCmd, ['run', 'dev'], {
  stdio: 'inherit',
  shell: false,
});

function shutdown() {
  serverProc.kill();
  viteProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
