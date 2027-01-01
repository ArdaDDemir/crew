---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The office shows only itself

## Context and Problem Statement

The office page is the place where you allow a command, and it has your key (0077). Nothing said what the page may load, who may show it, or what it may ask of Crew.exe:

- Another page on this computer, such as the dev server of a project, could put the office into a frame that you do not see. A click there was a click on Allow.
- One text that we forget to escape would have been a program with your key.
- Crew.exe has no address bar. You could not tell another page in its window from the office. And a link in a message did nothing at all.
- The page could use every window command of Tauri. It needs five.
- Eight Rust packages of Crew.exe had known holes, three of them in the code that checks the server of an update.

## Decision Outcome

Qualifies 0032, 0040, 0077.

1. Every answer of the office has a policy for the browser: scripts, styles, and fonts come from the office only, pictures also from what the page paints itself, and requests go to the office and to Crew.exe only. No page can put the office into a frame or keep a hold on its window, and a link does not tell where you came from. The page has no script inside its HTML, so the policy needs no exception.
2. What the office answers is not kept on the disk of the browser.
3. The window of Crew.exe stays on the office. A link opens in your own browser, if it is `http` or `https`. Any other kind of address could start a program.
4. The page may ask Crew.exe for what it uses: close, minimize, maximize, and drag the window, check and install an update, start again, and send one event to the shell.
5. We updated the packages that had a known hole, and only those. The updater no longer unpacks archives, because our update is one signed installer. That removed the package with the last hole.

### Alternatives

- **Ask before a link opens.** A browser does not do that either. The address shows when you point at the link.
- **Check the texts of messages again on the server.** They are escaped where they become HTML. The policy is there for the day when that fails.

### Limits

- WebView2 sends the request for a page before it asks Crew.exe, and then does not show the answer. So a script in the page could send something away with an address. Only the scripts of the office run there.
- The policy does not protect from someone who can change the files of Crew.

### Confirmation

`guard.test.ts` reads the headers of the page, of errors, and of streams. The browser tests run under the policy, and every refused script or picture fails them. `links.rs` has the tests for addresses. `bun run desktop:smoke` tries in the real window to leave the office, to reach another address, and to use a command that it may not.
