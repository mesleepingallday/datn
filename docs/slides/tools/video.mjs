// Turns recorded frames, or finished clips, into one captioned MP4 with ffmpeg.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FONT = process.env.FONT ?? 'C:/Windows/Fonts/segoeuib.ttf';
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });

/** A red strip under the picture with the chapter's name; the picture itself stays untouched. */
export function captions(chapters, end, { height, width }, dir) {
  const strip = Math.round(Math.max(48, width * 0.045) / 2) * 2;
  const size = Math.round(strip * 0.46);
  const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:');
  const texts = chapters.map((c, i) => {
    const file = join(dir, `chapter-${i}.txt`);
    writeFileSync(file, `${i + 1}. ${c.title}`);
    const to = chapters[i + 1]?.at ?? end + 1;
    return `drawtext=fontfile='${esc(FONT)}':textfile='${esc(file)}':fontsize=${size}:fontcolor=white:x=(w-text_w)/2:y=${height}+(${strip}-text_h)/2:enable='between(t,${c.at.toFixed(2)},${(to - 0.01).toFixed(2)})'`;
  });
  return [`pad=${width}:${height + strip}:0:0:color=0xC02034`, ...texts].join(',');
}

export function encode({ frames, chapters, end, out, size }) {
  const t0 = chapters[0].t;
  // The last frame before the first chapter is what the screen showed when it began.
  const first = Math.max(0, frames.findLastIndex((f) => f.t <= t0));
  const used = frames.slice(first);
  const lines = used.flatMap((f, i) => [`file '${f.file.replace(/\\/g, '/')}'`, `duration ${Math.max(0.001, (used[i + 1]?.t ?? end) - Math.max(f.t, t0)).toFixed(4)}`]);
  const dir = dirname(used[0].file);
  const list = join(dir, 'frames.txt');
  writeFileSync(list, [...lines, `file '${used.at(-1).file.replace(/\\/g, '/')}'`].join('\n'));
  mkdirSync(dirname(out), { recursive: true });
  const at = chapters.map((c) => ({ ...c, at: c.t - t0 }));
  ff(['-f', 'concat', '-safe', '0', '-i', list, '-vf', `fps=30,scale=${size.width}:${size.height},${captions(at, end - t0, size, dir)}`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  console.log('  ', out, `${(end - t0).toFixed(0)} s, ${used.length} frames`);
}
