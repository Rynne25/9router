import crypto from "crypto";
import { existsSync, readFileSync } from "fs";
import { homedir, platform as getOsPlatform } from "os";
import { join } from "path";
import { execFile, spawn } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export const KEYRING_TARGET = "gemini:antigravity";
export const KEYRING_USER = "antigravity";
export const PLUGIN_KEYRING_PREFIX = "antigravity.plugins:";
const PLUGIN_SCOPE_REGEX = /^u[0-9a-f]{16}$/;

/**
 * Executes a PowerShell script reliably via -EncodedCommand (UTF-16LE Base64).
 * Avoids Windows PowerShell 5.1 stdin buffering/quoting issues.
 */
export function runPowerShellScript(script) {
  const fullScript = `$ProgressPreference = 'SilentlyContinue'\n${script}`;
  const encoded = Buffer.from(fullScript, "utf16le").toString("base64");
  return new Promise((resolve, reject) => {
    const child = spawn(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", (d) => { stderr += d.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        const cleanErr = stderr
          .replace(/^#< CLIXML\s*/i, "")
          .replace(/<[^>]+>/g, " ")
          .replace(/_x000D__x000A_/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        reject(new Error(cleanErr || `PowerShell exited with code ${code}`));
      }
    });
  });
}

/**
 * Writes Antigravity OAuth payload to the OS Keyring / Windows Credential Manager.
 * Matches Antigravity-Manager's write_to_system_keyring in integration.rs.
 */
export async function writeSystemKeyring({ accessToken, refreshToken, email, idToken, expiryTimestamp }) {
  const expirySecs = expiryTimestamp && expiryTimestamp > 10_000_000_000
    ? Math.floor(expiryTimestamp / 1000)
    : expiryTimestamp || Math.floor((Date.now() + 3600 * 1000) / 1000);
  const expiryDate = new Date(expirySecs * 1000);
  const expiryStr = expiryDate.toISOString().replace("Z", "000Z");

  const payload = {
    token: {
      access_token: accessToken || "",
      token_type: "Bearer",
      refresh_token: refreshToken,
      expiry: expiryStr,
      expires_in: 3599,
    },
    auth_method: "consumer",
    ...(email ? { id_token_email: email } : {}),
    ...(idToken ? { id_token: idToken } : {}),
  };

  const payloadJson = JSON.stringify(payload);
  const currentPlatform = getOsPlatform();

  if (currentPlatform === "win32") {
    const b64 = Buffer.from(payloadJson, "utf8").toString("base64");
    const psScript = [
      '$code = @"',
      'using System;',
      'using System.Diagnostics;',
      'using System.Runtime.InteropServices;',
      'using System.Text;',
      'public class WinCredWriter {',
      '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]',
      '  public struct FILETIME { public uint dwLowDateTime; public uint dwHighDateTime; }',
      '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]',
      '  public struct CREDENTIAL {',
      '    public uint Flags; public uint Type; public string TargetName; public string Comment;',
      '    public FILETIME LastWritten; public uint CredentialBlobSize; public IntPtr CredentialBlob;',
      '    public uint Persist; public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;',
      '  }',
      '  [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]',
      '  public static extern bool CredWrite([In] ref CREDENTIAL credential, uint flags);',
      '  [DllImport("kernel32.dll", SetLastError = true)]',
      '  public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);',
      '  [DllImport("kernel32.dll", SetLastError = true)]',
      '  public static extern bool CloseHandle(IntPtr h);',
      '  [DllImport("advapi32.dll", SetLastError = true)]',
      '  public static extern bool OpenProcessToken(IntPtr proc, uint access, out IntPtr token);',
      '  [DllImport("advapi32.dll", SetLastError = true)]',
      '  public static extern bool DuplicateToken(IntPtr existing, int impLevel, out IntPtr dup);',
      '  [DllImport("advapi32.dll", SetLastError = true)]',
      '  public static extern bool ImpersonateLoggedOnUser(IntPtr token);',
      '  [DllImport("advapi32.dll", SetLastError = true)]',
      '  public static extern bool RevertToSelf();',
      '  public static int LastError = 0;',
      '  public static bool Write(string target, string userName, string secret) {',
      '    byte[] secretBytes = Encoding.UTF8.GetBytes(secret);',
      '    IntPtr blobPtr = Marshal.AllocHGlobal(secretBytes.Length);',
      '    try {',
      '      Marshal.Copy(secretBytes, 0, blobPtr, secretBytes.Length);',
      '      CREDENTIAL cred = new CREDENTIAL();',
      '      cred.Flags = 0; cred.Type = 1; cred.TargetName = target; cred.UserName = userName;',
      '      cred.CredentialBlob = blobPtr; cred.CredentialBlobSize = (uint)secretBytes.Length; cred.Persist = 2;',
      '      if (CredWrite(ref cred, 0)) { LastError = 0; return true; }',
      '      LastError = Marshal.GetLastWin32Error();',
      '      if (LastError == 1312) {',
      '        int sid = Process.GetCurrentProcess().SessionId;',
      '        foreach (Process p in Process.GetProcessesByName("explorer")) {',
      '          if (sid != 0 && p.SessionId != sid) continue;',
      '          IntPtr hProc = OpenProcess(0x1000, false, p.Id);',
      '          if (hProc == IntPtr.Zero) continue;',
      '          IntPtr hTok = IntPtr.Zero; IntPtr hDup = IntPtr.Zero;',
      '          try {',
      '            if (OpenProcessToken(hProc, 0x000A, out hTok) && DuplicateToken(hTok, 2, out hDup)) {',
      '              if (ImpersonateLoggedOnUser(hDup)) {',
      '                try {',
      '                  if (CredWrite(ref cred, 0)) { LastError = 0; return true; }',
      '                  LastError = Marshal.GetLastWin32Error();',
      '                } finally { RevertToSelf(); }',
      '              }',
      '            }',
      '          } finally {',
      '            if (hDup != IntPtr.Zero) CloseHandle(hDup);',
      '            if (hTok != IntPtr.Zero) CloseHandle(hTok);',
      '            CloseHandle(hProc);',
      '          }',
      '        }',
      '      }',
      '      return false;',
      '    } finally { Marshal.FreeHGlobal(blobPtr); }',
      '  }',
      '}',
      '"@',
      'Add-Type -TypeDefinition $code -Language CSharp',
      `$secret = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String("${b64}"))`,
      `$ok = [WinCredWriter]::Write("${KEYRING_TARGET}", "${KEYRING_USER}", $secret)`,
      'if ($ok) { Write-Output "OK" } else { throw "CredWrite failed: $([WinCredWriter]::LastError)" }',
    ].join("\n");

    try {
      const stdout = await runPowerShellScript(psScript);
      if (!stdout.includes("OK")) {
        throw new Error(`PowerShell CredWrite unexpected output: ${stdout}`);
      }
    } catch (err) {
      if (String(err.message || "").includes("1312")) {
        throw new Error(
          "Không thể ghi Windows Credential Manager (lỗi 1312: ERROR_NO_SUCH_LOGON_SESSION). Tiến trình 9Router đang chạy trong phiên nền không có phiên đăng nhập Windows tương tác. Vui lòng tắt 9Router hiện tại và mở lại bằng lệnh `9router` trong CMD/PowerShell."
        );
      }
      throw err;
    }
    return true;
  }

  if (currentPlatform === "darwin") {
    const b64 = Buffer.from(payloadJson, "utf8").toString("base64");
    const fullVal = `go-keyring-base64:${b64}`;
    await execFileAsync("security", ["delete-generic-password", "-s", "gemini", "-a", KEYRING_USER]).catch(() => {});
    await execFileAsync("security", ["add-generic-password", "-s", "gemini", "-a", KEYRING_USER, "-w", fullVal, "-A"]);
    return true;
  }

  if (currentPlatform === "linux") {
    await new Promise((resolve, reject) => {
      const child = spawn("secret-tool", ["store", "--label=Antigravity", "service", "gemini", "username", KEYRING_USER], {
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stderr = "";
      child.stderr.on("data", (d) => { stderr += d.toString(); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve(true);
        else reject(new Error(stderr.trim() || `secret-tool exited with code ${code}`));
      });
      child.stdin.write(payloadJson);
      child.stdin.end();
    });
    return true;
  }

  return false;
}

/**
 * Reads Antigravity OAuth payload from the OS Keyring / Windows Credential Manager.
 * Returns { email, refreshToken, accessToken } or null if unavailable.
 */
export async function readSystemKeyring() {
  const currentPlatform = getOsPlatform();
  let rawJson = null;

  try {
    if (currentPlatform === "win32") {
      const psScript = [
        '$code = @"',
        'using System;',
        'using System.Diagnostics;',
        'using System.Runtime.InteropServices;',
        'using System.Text;',
        'public class WinCredReader {',
        '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]',
        '  public struct FILETIME { public uint dwLowDateTime; public uint dwHighDateTime; }',
        '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]',
        '  public struct CREDENTIAL {',
        '    public uint Flags; public uint Type; public string TargetName; public string Comment;',
        '    public FILETIME LastWritten; public uint CredentialBlobSize; public IntPtr CredentialBlob;',
        '    public uint Persist; public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;',
        '  }',
        '  [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]',
        '  public static extern bool CredRead(string target, uint type, uint reservedFlag, out IntPtr credentialPtr);',
        '  [DllImport("advapi32.dll", EntryPoint = "CredFree", SetLastError = true)]',
        '  public static extern void CredFree(IntPtr credentialPtr);',
        '  [DllImport("kernel32.dll", SetLastError = true)]',
        '  public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);',
        '  [DllImport("kernel32.dll", SetLastError = true)]',
        '  public static extern bool CloseHandle(IntPtr h);',
        '  [DllImport("advapi32.dll", SetLastError = true)]',
        '  public static extern bool OpenProcessToken(IntPtr proc, uint access, out IntPtr token);',
        '  [DllImport("advapi32.dll", SetLastError = true)]',
        '  public static extern bool DuplicateToken(IntPtr existing, int impLevel, out IntPtr dup);',
        '  [DllImport("advapi32.dll", SetLastError = true)]',
        '  public static extern bool ImpersonateLoggedOnUser(IntPtr token);',
        '  [DllImport("advapi32.dll", SetLastError = true)]',
        '  public static extern bool RevertToSelf();',
        '  private static string ReadPtr(IntPtr credPtr) {',
        '    try {',
        '      CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(credPtr, typeof(CREDENTIAL));',
        '      byte[] bytes = new byte[cred.CredentialBlobSize];',
        '      Marshal.Copy(cred.CredentialBlob, bytes, 0, (int)cred.CredentialBlobSize);',
        '      return Encoding.UTF8.GetString(bytes);',
        '    } finally { CredFree(credPtr); }',
        '  }',
        '  public static string Read(string target) {',
        '    IntPtr credPtr;',
        '    if (CredRead(target, 1, 0, out credPtr)) return ReadPtr(credPtr);',
        '    if (Marshal.GetLastWin32Error() == 1312) {',
        '      int sid = Process.GetCurrentProcess().SessionId;',
        '      foreach (Process p in Process.GetProcessesByName("explorer")) {',
        '        if (sid != 0 && p.SessionId != sid) continue;',
        '        IntPtr hProc = OpenProcess(0x1000, false, p.Id);',
        '        if (hProc == IntPtr.Zero) continue;',
        '        IntPtr hTok = IntPtr.Zero; IntPtr hDup = IntPtr.Zero;',
        '        try {',
        '          if (OpenProcessToken(hProc, 0x000A, out hTok) && DuplicateToken(hTok, 2, out hDup)) {',
        '            if (ImpersonateLoggedOnUser(hDup)) {',
        '              try {',
        '                if (CredRead(target, 1, 0, out credPtr)) return ReadPtr(credPtr);',
        '              } finally { RevertToSelf(); }',
        '            }',
        '          }',
        '        } finally {',
        '          if (hDup != IntPtr.Zero) CloseHandle(hDup);',
        '          if (hTok != IntPtr.Zero) CloseHandle(hTok);',
        '          CloseHandle(hProc);',
        '        }',
        '      }',
        '    }',
        '    return "";',
        '  }',
        '}',
        '"@',
        'Add-Type -TypeDefinition $code -Language CSharp',
        `Write-Output ([WinCredReader]::Read("${KEYRING_TARGET}"))`,
      ].join("\n");

      rawJson = (await runPowerShellScript(psScript)) || null;
    } else if (currentPlatform === "darwin") {
      const { stdout } = await execFileAsync("security", ["find-generic-password", "-s", "gemini", "-a", KEYRING_USER, "-w"]);
      const trimmed = stdout.trim();
      if (trimmed.startsWith("go-keyring-base64:")) {
        rawJson = Buffer.from(trimmed.slice("go-keyring-base64:".length), "base64").toString("utf8");
      } else {
        rawJson = trimmed;
      }
    } else if (currentPlatform === "linux") {
      const { stdout } = await execFileAsync("secret-tool", ["lookup", "service", "gemini", "username", KEYRING_USER]);
      rawJson = stdout.trim();
    }
  } catch {
    return null;
  }

  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson);
    const refreshToken = parsed?.token?.refresh_token || parsed?.refresh_token || null;
    const accessToken = parsed?.token?.access_token || parsed?.access_token || null;
    const email = parsed?.id_token_email || parsed?.email || null;
    if (!refreshToken && !email) return null;
    return { refreshToken, accessToken, email };
  } catch {
    return null;
  }
}

/**
 * Computes the Antigravity 2.0 plugin credential namespace (`u<first-16-hex-of-sha256(googleUserId)>`).
 * Matches Antigravity's `authstore.scopeForUserID` stored in `credential-user-scope`.
 *
 * @param {string|number} googleUserId - Google OAuth `sub` / numeric user ID
 * @returns {string|null}
 */
export function computePluginCredentialScope(googleUserId) {
  if (googleUserId === null || googleUserId === undefined) return null;
  const normalized = String(googleUserId).trim();
  if (!normalized) return null;
  const hex = crypto.createHash("sha256").update(normalized, "utf8").digest("hex").slice(0, 16);
  return `u${hex}`;
}

/**
 * Resolves Antigravity's `credential-user-scope` file path for the current OS.
 */
export function getPluginScopeFilePath() {
  const osType = getOsPlatform();
  if (osType === "win32") {
    const appData = process.env.APPDATA || join(homedir(), "AppData", "Roaming");
    return join(appData, "Antigravity", "credential-user-scope");
  }
  if (osType === "darwin") {
    return join(homedir(), "Library", "Application Support", "Antigravity", "credential-user-scope");
  }
  const xdgConfig = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(xdgConfig, "Antigravity", "credential-user-scope");
}

/**
 * Reads the currently saved Antigravity plugin credential scope (e.g. `u054aaea57d4dcf33`).
 * Returns null if the file does not exist or has an unexpected format.
 */
export function readSavedPluginCredentialScope() {
  try {
    const scopePath = getPluginScopeFilePath();
    if (!existsSync(scopePath)) return null;
    const raw = readFileSync(scopePath, "utf8").trim();
    return PLUGIN_SCOPE_REGEX.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Clones missing `antigravity.plugins:<scope>/<key>` OAuth credentials in the OS keyring
 * into `targetScope` so switching Antigravity IDE accounts does not log out installed plugins
 * (Cloudflare, Better Stack, Context7, Google Workspace, Figma, Canva, etc.).
 *
 * Never logs or exposes any credential bytes; only returns aggregate counts.
 *
 * @param {string} targetScope - Destination scope (`u<16-hex>`)
 * @param {object} [options]
 * @param {string|null} [options.preferredSourceScope] - Source scope to prefer when multiple scopes hold the same key
 * @param {boolean} [options.overwriteExisting=false] - Overwrite keys that already exist under targetScope
 * @returns {Promise<{supported: boolean, targetScope: string, synced: number, skipped: number, totalKeys: number, error?: string}>}
 */
export async function syncPluginCredentialsToScope(
  targetScope,
  { preferredSourceScope = null, overwriteExisting = false } = {}
) {
  const normalizedTarget = typeof targetScope === "string" ? targetScope.trim().toLowerCase() : "";
  if (!PLUGIN_SCOPE_REGEX.test(normalizedTarget)) {
    return {
      supported: false,
      targetScope: normalizedTarget,
      synced: 0,
      skipped: 0,
      totalKeys: 0,
      error: "Invalid target plugin credential scope",
    };
  }

  const normalizedPref =
    typeof preferredSourceScope === "string" && PLUGIN_SCOPE_REGEX.test(preferredSourceScope.trim().toLowerCase())
      ? preferredSourceScope.trim().toLowerCase()
      : "";

  const osType = getOsPlatform();
  if (osType !== "win32") {
    return {
      supported: false,
      targetScope: normalizedTarget,
      synced: 0,
      skipped: 0,
      totalKeys: 0,
    };
  }

  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    "$code = @'",
    "using System;",
    "using System.Collections.Generic;",
    "using System.Diagnostics;",
    "using System.Runtime.InteropServices;",
    "using System.Text.RegularExpressions;",
    "public class WinCredPluginSyncer {",
    "  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]",
    "  public struct CREDENTIAL {",
    "    public uint Flags; public uint Type; public IntPtr TargetName; public IntPtr Comment;",
    "    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;",
    "    public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist;",
    "    public uint AttributeCount; public IntPtr Attributes; public IntPtr TargetAlias; public IntPtr UserName;",
    "  }",
    '  [DllImport("advapi32.dll", EntryPoint = "CredEnumerateW", CharSet = CharSet.Unicode, SetLastError = true)]',
    "  public static extern bool CredEnumerate(string filter, uint flags, out uint count, out IntPtr credentials);",
    '  [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]',
    "  public static extern bool CredWrite([In] ref CREDENTIAL credential, uint flags);",
    '  [DllImport("advapi32.dll", SetLastError = true)]',
    "  public static extern void CredFree(IntPtr buffer);",
    '  [DllImport("kernel32.dll", SetLastError = true)]',
    "  public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);",
    '  [DllImport("kernel32.dll", SetLastError = true)]',
    "  public static extern bool CloseHandle(IntPtr h);",
    '  [DllImport("advapi32.dll", SetLastError = true)]',
    "  public static extern bool OpenProcessToken(IntPtr proc, uint access, out IntPtr token);",
    '  [DllImport("advapi32.dll", SetLastError = true)]',
    "  public static extern bool DuplicateToken(IntPtr existing, int level, out IntPtr dup);",
    '  [DllImport("advapi32.dll", SetLastError = true)]',
    "  public static extern bool ImpersonateLoggedOnUser(IntPtr token);",
    '  [DllImport("advapi32.dll", SetLastError = true)]',
    "  public static extern bool RevertToSelf();",
    "  private static bool TryImpersonateExplorer() {",
    '    var procs = Process.GetProcessesByName("explorer");',
    "    foreach (var p in procs) {",
    "      IntPtr hProc = IntPtr.Zero, hTok = IntPtr.Zero, hDup = IntPtr.Zero;",
    "      try {",
    "        hProc = OpenProcess(0x0400, false, p.Id);",
    "        if (hProc == IntPtr.Zero) continue;",
    "        if (!OpenProcessToken(hProc, 0x0002 | 0x0008, out hTok)) continue;",
    "        if (!DuplicateToken(hTok, 2, out hDup)) continue;",
    "        if (ImpersonateLoggedOnUser(hDup)) return true;",
    "      } catch {} finally {",
    "        if (hDup != IntPtr.Zero) CloseHandle(hDup);",
    "        if (hTok != IntPtr.Zero) CloseHandle(hTok);",
    "        if (hProc != IntPtr.Zero) CloseHandle(hProc);",
    "      }",
    "    }",
    "    return false;",
    "  }",
    "  private class Entry {",
    "    public string Scope; public string Suffix; public long Timestamp;",
    "    public uint Type; public uint Persist; public byte[] Blob;",
    "  }",
    "  private static string RunCore(string targetScope, string prefScope, bool overwrite) {",
    '    uint count; IntPtr ptr;',
    '    if (!CredEnumerate("antigravity.plugins:*", 0, out count, out ptr)) {',
    "      int err = Marshal.GetLastWin32Error();",
    '      if (err == 1168) return "0,0,0";',
    '      throw new Exception("CredEnumerate failed: " + err);',
    "    }",
    "    var existingTarget = new HashSet<string>(StringComparer.Ordinal);",
    "    var bestBySuffix = new Dictionary<string, Entry>(StringComparer.Ordinal);",
    '    var rx = new Regex(@"^antigravity\\.plugins:(u[0-9a-f]{16})/(.+)$");',
    "    try {",
    "      for (int i = 0; i < (int)count; i++) {",
    "        IntPtr cPtr = Marshal.ReadIntPtr(ptr, i * IntPtr.Size);",
    "        var cred = (CREDENTIAL)Marshal.PtrToStructure(cPtr, typeof(CREDENTIAL));",
    "        string target = cred.TargetName != IntPtr.Zero ? Marshal.PtrToStringUni(cred.TargetName) : null;",
    "        if (string.IsNullOrEmpty(target)) continue;",
    "        var m = rx.Match(target);",
    "        if (!m.Success) continue;",
    "        string scope = m.Groups[1].Value;",
    "        string suffix = m.Groups[2].Value;",
    "        if (scope == targetScope) { existingTarget.Add(suffix); continue; }",
    "        if (cred.CredentialBlobSize == 0 || cred.CredentialBlob == IntPtr.Zero) continue;",
    "        byte[] blob = new byte[cred.CredentialBlobSize];",
    "        Marshal.Copy(cred.CredentialBlob, blob, 0, (int)cred.CredentialBlobSize);",
    "        long ts = (((long)cred.LastWritten.dwHighDateTime) << 32) | (uint)cred.LastWritten.dwLowDateTime;",
    "        var entry = new Entry { Scope = scope, Suffix = suffix, Timestamp = ts, Type = cred.Type, Persist = cred.Persist, Blob = blob };",
    "        Entry prev;",
    "        if (!bestBySuffix.TryGetValue(suffix, out prev)) {",
    "          bestBySuffix[suffix] = entry;",
    "        } else {",
    "          bool curIsPref = !string.IsNullOrEmpty(prefScope) && scope == prefScope;",
    "          bool prevIsPref = !string.IsNullOrEmpty(prefScope) && prev.Scope == prefScope;",
    "          if ((curIsPref && !prevIsPref) || (curIsPref == prevIsPref && ts > prev.Timestamp)) {",
    "            bestBySuffix[suffix] = entry;",
    "          }",
    "        }",
    "      }",
    "    } finally {",
    "      CredFree(ptr);",
    "    }",
    "    int synced = 0, skipped = 0;",
    "    foreach (var kv in bestBySuffix) {",
    "      if (!overwrite && existingTarget.Contains(kv.Key)) { skipped++; continue; }",
    "      var e = kv.Value;",
    '      string newTarget = "antigravity.plugins:" + targetScope + "/" + kv.Key;',
    '      string newUser = targetScope + "/" + kv.Key;',
    "      IntPtr tPtr = IntPtr.Zero, uPtr = IntPtr.Zero, bPtr = IntPtr.Zero;",
    "      try {",
    "        tPtr = Marshal.StringToCoTaskMemUni(newTarget);",
    "        uPtr = Marshal.StringToCoTaskMemUni(newUser);",
    "        bPtr = Marshal.AllocCoTaskMem(e.Blob.Length);",
    "        Marshal.Copy(e.Blob, 0, bPtr, e.Blob.Length);",
    "        var nc = new CREDENTIAL();",
    "        nc.Type = e.Type != 0 ? e.Type : 1;",
    "        nc.TargetName = tPtr;",
    "        nc.UserName = uPtr;",
    "        nc.CredentialBlobSize = (uint)e.Blob.Length;",
    "        nc.CredentialBlob = bPtr;",
    "        nc.Persist = e.Persist != 0 ? e.Persist : 2;",
    "        if (CredWrite(ref nc, 0)) synced++;",
    "      } finally {",
    "        if (tPtr != IntPtr.Zero) Marshal.FreeCoTaskMem(tPtr);",
    "        if (uPtr != IntPtr.Zero) Marshal.FreeCoTaskMem(uPtr);",
    "        if (bPtr != IntPtr.Zero) Marshal.FreeCoTaskMem(bPtr);",
    "      }",
    "    }",
    '    return synced + "," + skipped + "," + bestBySuffix.Count;',
    "  }",
    "  public static string Sync(string targetScope, string prefScope, bool overwrite) {",
    "    try {",
    "      return RunCore(targetScope, prefScope, overwrite);",
    "    } catch (Exception ex) {",
    '      if (ex.Message.Contains("1312") && TryImpersonateExplorer()) {',
    "        try { return RunCore(targetScope, prefScope, overwrite); } finally { RevertToSelf(); }",
    "      }",
    "      throw;",
    "    }",
    "  }",
    "}",
    "'@",
    "Add-Type -TypeDefinition $code -Language CSharp",
    `$res = [WinCredPluginSyncer]::Sync('${normalizedTarget}', '${normalizedPref}', $${overwriteExisting ? "true" : "false"})`,
    'Write-Output "SYNC:$res"',
  ].join("\n");

  try {
    const stdout = await runPowerShellScript(psScript);
    const match = String(stdout || "").match(/SYNC:(\d+),(\d+),(\d+)/);
    if (!match) {
      return {
        supported: true,
        targetScope: normalizedTarget,
        synced: 0,
        skipped: 0,
        totalKeys: 0,
        error: `Unexpected WinCredPluginSyncer output`,
      };
    }
    return {
      supported: true,
      targetScope: normalizedTarget,
      synced: Number(match[1]),
      skipped: Number(match[2]),
      totalKeys: Number(match[3]),
    };
  } catch (err) {
    return {
      supported: true,
      targetScope: normalizedTarget,
      synced: 0,
      skipped: 0,
      totalKeys: 0,
      error: err?.message || "Failed to sync plugin credentials",
    };
  }
}
