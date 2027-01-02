# Install

## Windows (start here)

1. Download **[Crew_0.19.0_x64-setup.exe](https://github.com/ArdaDDemir/crew/releases/download/v0.19.0/Crew_0.19.0_x64-setup.exe)** (or the [MSI](https://github.com/ArdaDDemir/crew/releases/download/v0.19.0/Crew_0.19.0_x64_en-US.msi)).
2. The [release page](https://github.com/ArdaDDemir/crew/releases/tag/v0.19.0) also has a portable zip.
3. Install. WebView2 is Windows 11 / current Edge. Windows may say that it does not know the publisher, because Crew has no paid certificate. To check the file, compare what `Get-FileHash .\Crew_0.19.0_x64-setup.exe` prints with the SHA-256 on the release page.
4. Launch Crew. Pick a **project folder**. Crew writes `.crew/` in that folder. If it has one already, Crew shows what it turns on and [waits for your OK](Permissions.md).
5. Settings → Providers → paste an [OpenRouter](https://openrouter.ai) API key (or another OpenAI-compatible base URL).

Portable: **[Crew-0.19.0-windows-portable.zip](https://github.com/ArdaDDemir/crew/releases/download/v0.19.0/Crew-0.19.0-windows-portable.zip)**. Unzip so `Crew.exe`, `crew-server.exe`, and `public/` sit together. Double-click `Crew.exe`.

The browser tools need Playwright and its Chromium, which are **not** inside Crew.exe. When a person opens a page for the first time, Crew makes the folder `.crew\browser` in your home folder and says what to run there: `bun add playwright`, then `bunx playwright install chromium`. With npm it is `npm install playwright`, then `npx playwright install chromium`.

## From source

[Bun](https://bun.sh) 1.4+. Window build also needs [Rust](https://rustup.rs) 1.77+, and the browser tools need `bunx playwright install chromium` once.

```powershell
git clone https://github.com/ArdaDDemir/crew.git
cd crew
bun install
bun test
bun run ui
```

Paste your API key under Settings → Providers. For the CLI, `bun run crew -- config set key` asks for it. Typed as part of a command, it would stay in the history of your terminal.

Office: open the link that `bun run ui` prints. It has the key of this start, so the address alone shows a locked page.  
Window: `bun run desktop`  
Installers: `bun run desktop:build`

CLI `crew` is tests and scripts, not a TUI.

## Loopback daemon

`bun run serve` / `crew serve` is the same office on `127.0.0.1`. `--hostname` must be loopback. It prints a link with a new key at each start; every request needs that key or an invite (`Authorization: Bearer`). Still not `0.0.0.0`.
