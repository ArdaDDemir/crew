# Security

Crew gives AI agents real tools on your computer. This page says how to report a problem, what protects you, and what does not.

## Report a problem

Use [Report a vulnerability](https://github.com/ArdaDDemir/crew/security/advisories/new) on GitHub. Only the maintainer can read it. Please do not open a public issue for it.

Say which version you have, what someone can do with the problem, and how to see it. Use made-up keys and names. Only the newest version gets fixes. What was open before is in the [changelog](CHANGELOG.md), under Security.

## What protects you

| From | How |
|---|---|
| A web page, or a program that only sends requests | Every request needs [a key made at each start](docs/adr/0077-the-office-needs-a-key.md), and [other origins are refused](docs/adr/0064-loopback-rejects-foreign-origins.md). |
| A project folder from someone else | [Nothing in it runs before you agree](docs/adr/0078-a-project-waits-for-its-owner.md) to the list. It also has what [Git would start by itself](docs/adr/0085-what-git-starts-waits-too.md). [A program comes from your PATH](docs/adr/0083-a-program-comes-from-your-path.md), not from the project. |
| An agent that follows orders from a text it read | [Four modes](docs/wiki/Permissions.md) decide what it may do without you. They look at [the real file](docs/adr/0079-a-permission-is-for-the-real-file.md), and the question shows all of a command. |
| A command that goes wrong | On Windows and Linux it runs [in a sandbox](docs/adr/0086-commands-run-in-a-sandbox.md): it writes only in the project, and cannot read Crew's keys. To leave it, or to [use the network](docs/adr/0087-commands-ask-for-the-network.md), a command asks you. |
| Keys in the wrong place | The programs that Crew starts [do not get its keys](docs/adr/0080-keys-stay-with-crew.md), except OpenCode and Codex, which can be set up with your OpenRouter key. Secrets that Crew knows are hidden from the model and the log. |
| People whom you invite, also on Discord | [Only you say yes](docs/adr/0082-only-you-say-yes.md). Their jobs ask you in every mode. |
| Code in a message | The page [loads nothing from elsewhere](docs/adr/0081-the-office-shows-only-itself.md) and runs only its own scripts. |
| A false update, or a bad package | [Updates are signed for their version, and packages are checked](docs/adr/0084-packages-and-updates-are-checked.md). |

## What does not

- **The sandbox has limits.** A command can read most of your other files. With your yes to the network it can send them away. On Windows, a program that means harm can use the network without your yes: what stops it there is a setting that npm, Git, and others follow. Use `supervised` for work that you do not trust. There is no sandbox on macOS, on a Linux where bubblewrap does not work, and in `full-access`: a command can change everything that you can.
- **Another program that runs as you** can read your files, also your API keys in `~/.crew`.
- **Claude Code, Codex, Grok, and OpenCode** have tools and rules of their own. Crew starts them in the mode that is closest to yours, and never in `supervised`. They cannot ask you.
- **What an invited person writes** stays in the room, and agents read it in your next job there. Set a room that you share to `supervised`.
- **The first download** has no certificate that Windows knows. [Compare its SHA-256](docs/wiki/Install.md) with the release page.
