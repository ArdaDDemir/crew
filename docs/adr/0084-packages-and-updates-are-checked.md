---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# Packages and updates are checked

## Context and Problem Statement

People run what we build, and we build with what others publish. We looked at both ends:

- The build script gave the key that signs updates to the whole build. 309 packages are compiled for Crew.exe, and 70 of them run code of their own in that step. One bad version could have taken the key and signed an update for everyone. None of the 570 versions in the history of our lock files is known to be malicious.
- Without the Tauri tool on the disk, the script downloaded the newest one and gave it the key too.
- Crew.exe checked that an update was signed by us, and not for which version. With access to our releases, and without the key, someone could offer an old Crew with known holes as the newest one. The office in the browser did check that.
- The tests on GitHub named other people's actions by tag. A tag can be moved to other code.
- Nobody was told about a known hole in a package. For 0081 we found nine packages by hand.

## Decision Outcome

Qualifies 0062.

1. `desktop:build` compiles without the key. Only the next step gets it, which packs and signs and compiles nothing. `build.rs` stops the build if the key is there while packages run code. Every tool and package is the one in the lock files.
2. Crew.exe takes an update only if it was signed under the name of the version that it is offered as.
3. A workflow names an action by its commit, and may only read the repository. `workflows.test.ts` checks that.
4. A new version of a package waits for a week: in `bun add`, and at Dependabot, which opens one pull request a month for each kind of package. No package runs a program when Bun installs it.
5. `bun run check:deps` asks for known holes in the packages of the engine and of Crew.exe. It runs every week, and for each change of a lock file. A change to the Rust side is compiled and tested on GitHub.

### Alternatives

- **Build the releases on GitHub.** Then the key has to be a secret there, and everyone can see how a file came to be. That is a decision of its own, see the [roadmap](../roadmap.md).
- **`cargo audit`.** One more program to compile, for what is one question to osv.dev.
- **Dependabot alone.** It does not open security updates for Bun.

### Limits

- A package that runs code while it is compiled runs as you. It no longer finds the key in its environment, but it could look for the file.
- For Rust only Dependabot waits. `cargo update` by hand does not.
- Crew 0.18.0 and older do not compare the version.
- The first download has no certificate that Windows knows. The [install page](../wiki/Install.md) says how to check it.

### Confirmation

The old script stopped at the new check in `build.rs`. A Crew.exe that was built as 0.17.9 took the live update. It refused the same installer under a higher number. The audit finds the nine packages in the lock file from before 0081.
