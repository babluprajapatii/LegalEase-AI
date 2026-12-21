#!/usr/bin/env node

/**
 * Secret scanner: searches source and config files for potential hardcoded secrets.
 * Exit code 0 = clean, exit code 1 = potential secrets found.
 * Never prints matched secret values.
 */

const fs = require('fs');
const path = require('path');

const PATTERNS = [
  { name: 'API_KEY_ASSIGNMENT', regex: /(?<![A-Z_])API_KEY\s*[:=]\s*['"][^'"]+['"]/ },
  { name: 'SECRET_ASSIGNMENT', regex: /(?<![A-Z_])SECRET\s*[:=]\s*['"][^'"]+['"]/ },
  { name: 'PRIVATE_KEY_ASSIGNMENT', regex: /(?<![A-Z_])PRIVATE_KEY\s*[:=]\s*['"][^'"]+['"]/ },
  { name: 'PASSWORD_ASSIGNMENT', regex: /password\s*[:=]\s*['"][^'"]+['"]/i },
  { name: 'PEM_PRIVATE_KEY_BLOCK', regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----(?:\\n|\r?\n)?[A-Za-z0-9+/=]{40,}/ },
  { name: 'GITHUB_TOKEN', regex: /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82}/ },
  { name: 'AWS_ACCESS_KEY', regex: /AKIA[0-9A-Z]{16}/ },
  { name: 'SLACK_TOKEN', regex: /xox[baprs]-[0-9A-Za-z-]{10,}/ },
  { name: 'OPENAI_KEY', regex: /sk-(?:proj-)?[A-Za-z0-9_-]{32,}/ },
  { name: 'SERVICE_ACCOUNT_JSON', regex: /"type"\s*:\s*"service_account"/ },
  {
    name: 'HARDCODED_JWT',
    regex: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  },
];

const EXCLUDE_DIRS = new Set([
  'node_modules',
  '.next',
  '.open-next',
  '.wrangler',
  '.turbo',
  'dist',
  '.git',
  'coverage',
  'scripts',
  '.planning',
  '.gemini',
  '.claude',
  '.kilo',
  'build',
  'out',
  'stitch',
]);

const INCLUDE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.json',
  '.jsonc',
  '.js',
  '.mjs',
  '.yaml',
  '.yml',
  '.toml',
  '.sh',
  '.rules',
]);

const INCLUDE_BASENAMES = new Set(['Dockerfile']);

const EXCLUDE_FILES = new Set(['.env.example', 'package-lock.json', 'secret-scan.js']);

function walkDir(dir, results = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (EXCLUDE_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, results);
    } else if (
      (INCLUDE_EXTENSIONS.has(path.extname(entry.name)) || INCLUDE_BASENAMES.has(entry.name)) &&
      !EXCLUDE_FILES.has(entry.name)
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

const root = path.resolve(__dirname, '..');
const files = walkDir(root);
let found = false;

for (const file of files) {
  const content = fs.readFileSync(file, 'utf-8');
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (
      trimmed.startsWith('//') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith('#') ||
      line.includes('.default(') ||
      line.includes('.optional()') ||
      line.includes('z.string()') ||
      line.includes('process.env')
    ) {
      continue;
    }

    for (const { name, regex } of PATTERNS) {
      if (regex.test(line)) {
        const relPath = path.relative(root, file);
        console.log(`MATCH FOUND (${name}) in ${relPath}:${i + 1}`);
        found = true;
      }
    }
  }
}

if (found) {
  console.log('\n❌ Potential secrets found in source files!');
  process.exit(1);
} else {
  console.log('✅ No hardcoded secrets found in source files.');
  process.exit(0);
}
