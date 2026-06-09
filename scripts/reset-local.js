const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const envPath = path.join(root, '.env');

function readEnvValue(key, fallback) {
  if (!fs.existsSync(envPath)) return fallback;
  const text = fs.readFileSync(envPath, 'utf8');
  const match = text.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim() : fallback;
}

function removeIfExists(filePath) {
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
    console.log(`Removed ${path.relative(root, filePath)}`);
  }
}

console.log('Regenerating local .env secrets...');
let result = spawnSync(process.execPath, [path.join(root, 'scripts', 'create-local-env.js'), '--force'], {
  cwd: root,
  stdio: 'inherit'
});
if (result.status !== 0) process.exit(result.status || 1);

const dataDir = path.resolve(root, readEnvValue('DATA_DIR', './data'));
const dbFile = readEnvValue('DATABASE_FILE', 'database.sqlite');
const dbPath = path.join(dataDir, dbFile);

removeIfExists(dbPath);
removeIfExists(`${dbPath}-wal`);
removeIfExists(`${dbPath}-shm`);

console.log('Re-initializing database...');
result = spawnSync(process.execPath, [path.join(root, 'src', 'bootstrap.js')], {
  cwd: root,
  stdio: 'inherit'
});
if (result.status !== 0) process.exit(result.status || 1);

console.log('\nLocal reset complete. Run: npm run dev');
