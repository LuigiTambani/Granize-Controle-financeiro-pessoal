import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const stage = join(root, '.cloudflare/frontend');
mkdirSync(stage, { recursive: true });
mkdirSync(join(root, '.wrangler/deploy'), { recursive: true });
writeFileSync(join(root, '.wrangler/deploy/config.json'), JSON.stringify({ configPath: '../../wrangler.jsonc' }));
// The API remains on its existing server. Only public UI source enters this build.
const api = join(root, 'app/api');
cpSync(join(root, 'app'), join(stage, 'app'), { recursive: true, filter: path => resolve(path) !== api });
for (const name of ['public', 'package.json', 'tsconfig.json', 'postcss.config.mjs']) cpSync(join(root, name), join(stage, name), { recursive: true });
writeFileSync(join(stage, 'next.config.mjs'), 'export default { output: "export", images: { unoptimized: true }, devIndicators: false, agentRules: false };\n');
const require = createRequire(join(root, 'package.json'));
const result = spawnSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build', '--webpack'], {
  cwd: stage, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
cpSync(join(root, 'infrastructure/cloudflare/worker.mjs'), join(stage, 'out/_worker.js'));
writeFileSync(join(stage, 'out/_routes.json'), JSON.stringify({ version: 1, include: ['/api/*'], exclude: [] }));
writeFileSync(join(stage, 'out/_headers'), '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n/_next/static/*\n  Cache-Control: public, max-age=31536000, immutable\n');
console.log('Frontend exportado para .cloudflare/frontend/out. Nenhuma chave privada ou API foi publicada nessa pasta.');
