const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const verifyDist = process.argv.includes('--verify-dist');

function fail(msg) {
  console.error(`\n[VERIFY FAILED] ${msg}\n`);
  process.exit(1);
}

function ok(msg) {
  console.log(`[OK] ${msg}`);
}

function readJson(relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) fail(`Missing required file: ${relPath}`);
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    fail(`Invalid JSON in ${relPath}: ${err.message}`);
  }
}

function checkSyntaxInDir(relDir) {
  const dir = path.join(root, relDir);
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.cjs'));
  for (const file of files) {
    const full = path.join(dir, file);
    try {
      execFileSync(process.execPath, ['--check', full], { stdio: 'pipe' });
    } catch (err) {
      fail(`Syntax error in ${path.join(relDir, file)}:\n${err.stderr?.toString() || err.message}`);
    }
  }
  ok(`Syntax check passed for ${files.length} files in ${relDir}/`);
}

function checkIpcIntegrity() {
  const mainPath = path.join(root, 'electron', 'main.cjs');
  const preloadPath = path.join(root, 'electron', 'preload.cjs');
  const mainSrc = fs.readFileSync(mainPath, 'utf8');
  const preloadSrc = fs.readFileSync(preloadPath, 'utf8');

  // 1. Duplicate ipcMain.handle / ipcMain.on check
  const seenMain = new Map();
  const mainHandleSet = new Set();
  const mainRe = /ipcMain\.(handle|on)\s*\(\s*(['"`])([^'"`]+)\2/g;
  let m;
  while ((m = mainRe.exec(mainSrc)) !== null) {
    const kind = m[1];
    const channel = m[3];
    const line = mainSrc.slice(0, m.index).split(/\r?\n/).length;
    const key = `${kind}:${channel}`;
    if (seenMain.has(key)) {
      fail(`Duplicate ipcMain.${kind}('${channel}') at lines ${seenMain.get(key)} and ${line} in electron/main.cjs`);
    }
    seenMain.set(key, line);
    if (kind === 'handle') mainHandleSet.add(channel);
  }
  ok(`No duplicate IPC handlers (${mainHandleSet.size} handle channels, ${seenMain.size} total in electron/main.cjs)`);

  // 2. Preload -> main parity check
  const preloadRe = /ipcRenderer\.invoke\s*\(\s*(['"`])([^'"`]+)\1/g;
  const preloadInvokes = new Set();
  const missing = [];
  while ((m = preloadRe.exec(preloadSrc)) !== null) {
    const ch = m[2];
    preloadInvokes.add(ch);
    if (!mainHandleSet.has(ch)) missing.push(ch);
  }
  if (missing.length > 0) {
    fail(`Preload invokes missing from electron/main.cjs: ${missing.join(', ')}`);
  }
  ok(`All ${preloadInvokes.size} preload IPC invokes match electron/main.cjs`);

  // 3. Duplicate top-level API keys in preload.cjs
  const apiStart = preloadSrc.indexOf("exposeInMainWorld('api'");
  if (apiStart !== -1) {
    const apiSlice = preloadSrc.slice(apiStart);
    const keyRe = /^  ([a-zA-Z0-9_]+)\s*:/gm;
    const seenKeys = new Set();
    const dupKeys = [];
    while ((m = keyRe.exec(apiSlice)) !== null) {
      if (seenKeys.has(m[1])) dupKeys.push(m[1]);
      seenKeys.add(m[1]);
    }
    if (dupKeys.length > 0) {
      fail(`Duplicate keys exposed in electron/preload.cjs: ${dupKeys.join(', ')}`);
    }
    ok(`No duplicate API keys exposed in electron/preload.cjs (${seenKeys.size} keys)`);
  }
}

function checkOAuthClient(relPath) {
  const raw = readJson(relPath);
  const cfg = raw.installed || raw.web || raw;
  if (!cfg || !cfg.client_id) {
    fail(`${relPath} is missing client_id`);
  }
  ok(`Valid OAuth client config found at ${relPath}`);
}

function checkTypeScript() {
  try {
    const isWin = process.platform === 'win32';
    execFileSync(isWin ? 'cmd.exe' : 'npx', isWin ? ['/c', 'npx', 'tsc', '--noEmit'] : ['tsc', '--noEmit'], {
      cwd: root,
      stdio: 'pipe',
    });
    ok('TypeScript check (npx tsc --noEmit) passed');
  } catch (err) {
    fail(`TypeScript check failed:\n${err.stdout?.toString() || ''}\n${err.stderr?.toString() || err.message}`);
  }
}

function checkDistArtifacts(pkg) {
  const ver = pkg.version;
  const unpackedOAuth = path.join(root, 'release', 'win-unpacked', 'resources', 'data', 'google-oauth-client.json');
  if (!fs.existsSync(unpackedOAuth)) {
    fail(`Missing bundled OAuth client in build output: ${unpackedOAuth}`);
  }
  ok('Bundled google-oauth-client.json exists in release/win-unpacked/resources/data/');

  const exeName = `School-Management-Pro-Setup-${ver}.exe`;
  const exePath = path.join(root, 'release', exeName);
  if (!fs.existsSync(exePath)) {
    fail(`Missing installer artifact: release/${exeName}`);
  }
  const exeBuf = fs.readFileSync(exePath);
  const actualSize = exeBuf.length;
  const actualSha512 = crypto.createHash('sha512').update(exeBuf).digest('base64');

  const ymlPath = path.join(root, 'release', 'latest.yml');
  if (!fs.existsSync(ymlPath)) {
    fail('Missing release/latest.yml');
  }
  const yml = fs.readFileSync(ymlPath, 'utf8');
  const ymlVer = yml.match(/^version:\s*(.+)$/m)?.[1]?.trim();
  const ymlPathField = yml.match(/^path:\s*(.+)$/m)?.[1]?.trim();
  const ymlSize = Number(yml.match(/^\s+size:\s*(\d+)$/m)?.[1] || 0);
  const ymlSha = yml.match(/^sha512:\s*(.+)$/m)?.[1]?.trim();

  if (ymlVer !== ver) {
    fail(`release/latest.yml version (${ymlVer}) does not match package.json version (${ver})`);
  }
  if (ymlPathField !== exeName) {
    fail(`release/latest.yml path (${ymlPathField}) does not match ${exeName}`);
  }
  if (ymlSize !== actualSize) {
    fail(`release/latest.yml size (${ymlSize}) does not match actual .exe size (${actualSize})`);
  }
  if (ymlSha !== actualSha512) {
    fail(`release/latest.yml sha512 does not match actual .exe sha512`);
  }
  ok(`release/latest.yml verified for v${ver} (${exeName}, ${actualSize} bytes, SHA-512 match)`);
}

console.log(verifyDist ? '=== Verifying Build Artifacts ===' : '=== Running Pre-Build / Pre-Release Verification ===');
const pkg = readJson('package.json');
checkSyntaxInDir('electron');
checkSyntaxInDir('scripts');
checkIpcIntegrity();
checkOAuthClient('data/google-oauth-client.json');
if (!verifyDist) {
  checkTypeScript();
} else {
  checkDistArtifacts(pkg);
}
console.log('\nAll verification checks passed!');
