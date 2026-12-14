// Print WCAG contrast for pairs of hex colours. Usage:
//   bun scripts/contrast-check.ts FG BG [FG BG ...]
// Exit 1 when a pair is missing or a ratio is below 3.

import { contrastRatio } from '../src/services/palettes/contrast';

const args = process.argv.slice(2);
if (args.length < 2 || args.length % 2 !== 0) {
  process.stderr.write('Usage: bun scripts/contrast-check.ts FG BG [FG BG ...]\n');
  process.exit(1);
}

let failed = false;
for (let i = 0; i < args.length; i += 2) {
  const fg = args[i];
  const bg = args[i + 1];
  if (!fg || !bg) {
    process.stderr.write('Usage: bun scripts/contrast-check.ts FG BG [FG BG ...]\n');
    process.exit(1);
  }
  const ratio = contrastRatio(fg, bg);
  const ok = ratio >= 3;
  if (!ok) failed = true;
  process.stdout.write(`${fg} on ${bg}: ${ratio.toFixed(2)}:1${ok ? '' : ' FAIL'}\n`);
}
process.exit(failed ? 1 : 0);
