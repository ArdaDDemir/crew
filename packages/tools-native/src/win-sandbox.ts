/**
 * The part of the sandbox that talks to Windows (ADR-0086). It runs as a process of its own, because a large
 * project takes seconds to label, and the office must not wait for that.
 *
 * Windows gives every file and process an integrity level. A process at the low level cannot write to a file
 * at a higher one, whoever owns it. So the project gets the low level while commands run in it, and they do too.
 */
import { dlopen, FFIType as T } from "bun:ffi";

export const SANDBOX_CALL = "--crew-sandbox";

/** A command may write here. */
const LOW = "S:(ML;OICI;NW;;;LW)";
/** It may read here, but not write. */
const READ_ONLY = "S:(ML;OICI;NW;;;ME)";
/** It may not even read here. */
const CLOSED = "S:(ML;OICI;NWNRNX;;;ME)";
const LABELS = { low: LOW, "read-only": READ_ONLY, closed: CLOSED };
export type Label = keyof typeof LABELS;

export type SandboxCall =
  | { do: "label"; paths: [path: string, label: Label][] }
  /** `keep` are files and folders that nobody may move or delete while the command runs. */
  | { do: "run"; command: string; cwd: string; keep: string[] };

const wide = (text: string) => Buffer.from(`${text}\0`, "utf16le");
const pointer = () => new BigUint64Array(1);

function windows() {
  const kernel = dlopen("kernel32.dll", {
    AssignProcessToJobObject: { args: [T.u64, T.u64], returns: T.i32 },
    CreateFileW: { args: [T.ptr, T.u32, T.u32, T.ptr, T.u32, T.u32, T.u64], returns: T.u64 },
    CreateJobObjectW: { args: [T.ptr, T.ptr], returns: T.u64 },
    GetCurrentProcess: { args: [], returns: T.u64 },
    GetExitCodeProcess: { args: [T.u64, T.ptr], returns: T.i32 },
    GetLastError: { args: [], returns: T.u32 },
    GetStdHandle: { args: [T.i32], returns: T.u64 },
    ResumeThread: { args: [T.u64], returns: T.u32 },
    SetHandleInformation: { args: [T.u64, T.u32, T.u32], returns: T.i32 },
    SetInformationJobObject: { args: [T.u64, T.i32, T.ptr, T.u32], returns: T.i32 },
    TerminateProcess: { args: [T.u64, T.u32], returns: T.i32 },
    WaitForSingleObject: { args: [T.u64, T.u32], returns: T.u32 },
  }).symbols;
  const security = dlopen("advapi32.dll", {
    ConvertStringSecurityDescriptorToSecurityDescriptorW: { args: [T.ptr, T.u32, T.ptr, T.ptr], returns: T.i32 },
    ConvertStringSidToSidW: { args: [T.ptr, T.ptr], returns: T.i32 },
    CreateProcessAsUserW: {
      args: [T.u64, T.ptr, T.ptr, T.ptr, T.ptr, T.i32, T.u32, T.ptr, T.ptr, T.ptr, T.ptr],
      returns: T.i32,
    },
    CreateRestrictedToken: { args: [T.u64, T.u32, T.u32, T.ptr, T.u32, T.ptr, T.u32, T.ptr, T.ptr], returns: T.i32 },
    GetSecurityDescriptorSacl: { args: [T.u64, T.ptr, T.ptr, T.ptr], returns: T.i32 },
    OpenProcessToken: { args: [T.u64, T.u32, T.ptr], returns: T.i32 },
    SetNamedSecurityInfoW: { args: [T.ptr, T.i32, T.u32, T.u64, T.u64, T.u64, T.u64], returns: T.u32 },
    SetTokenInformation: { args: [T.u64, T.i32, T.ptr, T.u32], returns: T.i32 },
  }).symbols;
  /** Every step has to work. A command never runs with less protection than it should have. */
  const must = (result: number, step: string) => {
    if (!result) throw new Error(`${step} failed with Windows error ${kernel.GetLastError()}`);
  };
  return { kernel, security, must };
}

function label(paths: [path: string, label: Label][]): void {
  const { security, must } = windows();
  for (const [path, name] of paths) {
    const descriptor = pointer();
    must(security.ConvertStringSecurityDescriptorToSecurityDescriptorW(wide(LABELS[name]), 1, descriptor, null), "the label");
    const sacl = pointer();
    must(security.GetSecurityDescriptorSacl(descriptor[0]!, new Int32Array(1), sacl, new Int32Array(1)), "the label");
    const FILE = 1;
    const LABEL_INFORMATION = 0x10;
    const error = security.SetNamedSecurityInfoW(wide(path), FILE, LABEL_INFORMATION, 0n, 0n, 0n, sacl[0]!);
    if (error) throw new Error(`Windows cannot label ${path} (error ${error})`);
  }
}

function run({ command, cwd, keep }: Extract<SandboxCall, { do: "run" }>): number {
  const { kernel, security, must } = windows();

  // our own token, without its privileges, and at the low level
  const own = pointer();
  must(security.OpenProcessToken(kernel.GetCurrentProcess(), 0x8b, own), "OpenProcessToken");
  const token = pointer();
  const DISABLE_MAX_PRIVILEGE = 1;
  must(security.CreateRestrictedToken(own[0]!, DISABLE_MAX_PRIVILEGE, 0, null, 0, null, 0, null, token), "CreateRestrictedToken");
  const lowLevel = pointer();
  must(security.ConvertStringSidToSidW(wide("S-1-16-4096"), lowLevel), "ConvertStringSidToSidW");
  const level = Buffer.alloc(16);
  level.writeBigUInt64LE(lowLevel[0]!, 0);
  level.writeUInt32LE(0x20, 8); // SE_GROUP_INTEGRITY
  const TOKEN_INTEGRITY_LEVEL = 25;
  must(security.SetTokenInformation(token[0]!, TOKEN_INTEGRITY_LEVEL, level, level.length), "SetTokenInformation");

  // a label does not stop a rename: who may change a folder may rename what is in it. An open handle does
  for (const path of keep) {
    const [READ_DATA, SHARE_READ_WRITE, OPEN_EXISTING, BACKUP_SEMANTICS] = [1, 3, 3, 0x02000000] as const;
    const handle = BigInt(kernel.CreateFileW(wide(path), READ_DATA, SHARE_READ_WRITE, null, OPEN_EXISTING, BACKUP_SEMANTICS, 0n));
    if (BigInt.asIntN(64, handle) === -1n) throw new Error(`Windows cannot hold ${path} (error ${kernel.GetLastError()})`);
  }

  // all that the command starts ends with it, and with us
  const job = kernel.CreateJobObjectW(null, null);
  const limits = Buffer.alloc(144);
  limits.writeUInt32LE(0x2000, 16); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
  const EXTENDED_LIMITS = 9;
  must(kernel.SetInformationJobObject(job, EXTENDED_LIMITS, limits, limits.length), "SetInformationJobObject");

  const startup = Buffer.alloc(104);
  startup.writeUInt32LE(startup.length, 0);
  startup.writeUInt32LE(0x100, 60); // STARTF_USESTDHANDLES
  for (const [i, which] of [-10, -11, -12].entries()) {
    const handle = kernel.GetStdHandle(which);
    kernel.SetHandleInformation(handle, 1, 1); // inherit
    startup.writeBigUInt64LE(BigInt(handle), 80 + i * 8);
  }
  const started = Buffer.alloc(24);
  const SUSPENDED_WITHOUT_WINDOW = 0x08000004;
  const line = wide(`cmd.exe /d /s /c "${command}"`); // as `shell: true` of Node does it
  must(
    security.CreateProcessAsUserW(token[0]!, null, line, null, null, 1, SUSPENDED_WITHOUT_WINDOW, null, wide(cwd), startup, started),
    "CreateProcessAsUserW",
  );
  const child = started.readBigUInt64LE(0);
  if (!kernel.AssignProcessToJobObject(job, child)) {
    kernel.TerminateProcess(child, 1);
    must(0, "AssignProcessToJobObject");
  }
  kernel.ResumeThread(started.readBigUInt64LE(8));
  kernel.WaitForSingleObject(child, 0xffffffff);
  const code = new Uint32Array(1);
  must(kernel.GetExitCodeProcess(child, code), "GetExitCodeProcess");
  return code[0]!;
}

/** Nothing else of Crew runs in this process. */
export function sandboxMain(call: string): never {
  try {
    const what = JSON.parse(call) as SandboxCall;
    if (what.do === "run") process.exit(run(what));
    label(what.paths);
    process.exit(0);
  } catch (err) {
    console.error(`sandbox: ${(err as Error).message}`);
    process.exit(SANDBOX_FAILED);
  }
}

/** Not a code that programs use. */
export const SANDBOX_FAILED = 0xc0de;

if (import.meta.main && process.argv[2] === SANDBOX_CALL) sandboxMain(process.argv[3]!);
