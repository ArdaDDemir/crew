---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The office keeps waiting questions, and can notify you

## Context and Problem Statement

A permission question went only to the window that started the run ([ADR-0066](0066-permission-asks-have-ids.md)). If you opened another room or reloaded, the card was gone, and the person waited until you pressed Stop. If you were in another program, nothing told you. Closing the window during a run also ended the run.

## Decision Outcome

1. The host keeps the open questions with their room. `/api/bootstrap` lists them as `asks`, and `/api/watch` changes when they change. The page draws its cards from that list.
2. The rail marks a room that waits, and the page title counts the questions.
3. A question sends one notification if the window is not in front. It is on in Crew.exe. In a browser you switch it on in Settings, because the browser asks for permission.
4. Crew.exe shows it through `tauri-winrt-notification`. The page emits `crew-needs-you`, as it does for **Open project**. A click brings the window back. The taskbar button also flashes.
5. Windows ignores an app it does not know, and the portable Crew.exe has no Start menu entry. So Crew.exe writes its name and icon under `HKCU\Software\Classes\AppUserModelId\app.crew.desktop`. The uninstaller does not remove it.
6. A run goes on when its window closes. Stop still ends it.

### Alternatives

- **`tauri-plugin-notification`.** On desktop it cannot react to a click, and it does not register a portable app.
- **Notify when a run ends, too.** Too many notifications for short jobs. It can come later as its own setting.

### Confirmation

`office.e2e.ts` leaves the room, reloads, and counts notifications. `desktop:smoke` checks that Windows accepted one from the real window.
