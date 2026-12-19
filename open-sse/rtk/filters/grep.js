// Port of grep_wrapper (rtk/src/cmds/system/pipe_cmd.rs:50-86)
// Input format: "file:lineno:content" — splitn(3, ':') in Rust
import { GREP_PER_FILE_MAX } from "../constants.js";

const ISO_OR_CLOCK_PREFIX_RE = /(?:^|[\s"'{(\[])(?:\d{4}-\d{2}-\d{2}[T ]\d{2}|\d{1,2})$/;

export function parseGrepLine(line) {
  if (typeof line !== "string" || line.length === 0) return null;
  // Support optional Windows drive prefix like "C:\dir\file.js:12:text"
  const scanFrom = /^[A-Za-z]:[\\/]/.test(line) ? 2 : 0;
  const first = line.indexOf(":", scanFrom);
  if (first <= 0) return null;
  const second = line.indexOf(":", first + 1);
  if (second === -1) return null;

  const file = line.slice(0, first);
  const lineNumStr = line.slice(first + 1, second);
  const content = line.slice(second + 1);

  // Reject non-positive or zero-padded clock minutes/seconds (e.g. 12:08:59 -> "08")
  if (!/^[1-9]\d*$/.test(lineNumStr)) return null;
  if (file.length > 260) return null;
  if (/^https?$/i.test(file)) return null;
  if (/[\s"'`{}[\](),;<>]/.test(file)) return null;
  if (ISO_OR_CLOCK_PREFIX_RE.test(file)) return null;
  if (/^\d+$/.test(file)) return null;
  if (!(/[./\\]/.test(file) || /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(file))) return null;

  return { file, lineNumStr, content };
}

export function grep(input) {
  const byFile = new Map();
  let total = 0;

  for (const line of input.split("\n")) {
    const parsed = parseGrepLine(line);
    if (!parsed) continue;
    total++;
    if (!byFile.has(parsed.file)) byFile.set(parsed.file, []);
    byFile.get(parsed.file).push([parsed.lineNumStr, parsed.content]);
  }

  if (total === 0) return input;

  // Rust: files.sort_by_key(|(f, _)| *f)
  const files = Array.from(byFile.keys()).sort();
  let out = `${total} matches in ${files.length}F:\n\n`;

  for (const file of files) {
    const matches = byFile.get(file);
    out += `[file] ${file} (${matches.length}):\n`;
    const show = matches.slice(0, GREP_PER_FILE_MAX);
    for (const [lineNum, content] of show) {
      // Rust: format!("  {:>4}: {}", line_num, content.trim())
      out += `  ${lineNum.padStart(4)}: ${content.trim()}\n`;
    }
    if (matches.length > GREP_PER_FILE_MAX) {
      out += `  +${matches.length - GREP_PER_FILE_MAX}\n`;
    }
    out += "\n";
  }

  return out;
}

grep.filterName = "grep";
