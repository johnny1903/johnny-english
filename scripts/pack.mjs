// Chép Node.js và Git của máy này vào thư mục runtime/ để cả thư mục dự án mang đi được.
// Chạy một lần: node scripts/pack.mjs
import { cp, mkdir, rm, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = path.join(root, 'runtime');

// "git --exec-path" trả về <Git>/<toolchain>/libexec/git-core
const git = path.resolve(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../..');
await access(path.join(git, 'cmd', 'git.exe'));

await rm(runtime, { recursive: true, force: true });
await mkdir(path.join(runtime, 'node'), { recursive: true });
await cp(process.execPath, path.join(runtime, 'node', 'node.exe'));

// Bỏ tài liệu và phần không cần cho pull / push.
const skip = /[\\/](share[\\/](doc|man|info|gtk-doc|locale|vim|perl5)|lib[\\/]perl5)([\\/]|$)/;
for (const part of ['cmd', 'etc', 'ucrt64', 'mingw64', 'usr/bin', 'usr/lib', 'LICENSE.txt']) {
  const from = path.join(git, part);
  if (await access(from).then(() => true, () => false)) {
    await cp(from, path.join(runtime, 'git', part), { recursive: true, filter: (source) => !skip.test(source) });
  }
}
console.log(`Đã đóng gói Node ${process.version} và Git vào ${runtime}`);
