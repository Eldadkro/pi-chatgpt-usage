# ChatGPT Usage

Check your remaining **five-hour and weekly Codex limits** without leaving the Pi Roam composer. The top half of the circle shows the five-hour allowance; the bottom half shows the weekly allowance. Both arcs shrink as you use your plan.

![Example: a split-circle meter and its popover showing the limits, reset countdowns and credits](docs/preview.svg)

Hover to see the plan, percentages, reset countdowns and credits when available. Click to pin the panel, use **↻** to refresh, or press **Escape** to dismiss. A dashed arc means that the limit is unavailable, not exhausted.

## Install

This is a **Pi Roam** plugin, not a terminal Pi extension. It targets Pi Roam 1.10.0 with the built-in `pi.providers` and `pi.transcript` plugins. Run on the machine hosting Pi Roam:

```sh
git clone https://github.com/Eldadkro/pi-chatgpt-usage.git
cd pi-chatgpt-usage
pi-roam plugin install "$PWD"
```

Keep the checkout in place. Choose the setup below that matches your Pi provider. The meter is visible to Pi owners only and looks for a visible OAuth provider they can manage. API keys do not provide subscription limits.

### OpenAI sign-in + local Codex CLI

Keep using the regular OpenAI provider in Pi. The plugin reads usage from the **Codex CLI account on the server**, which may be different from your Pi account. Tested with Codex CLI 0.174.0 on macOS.

1. Install the [Codex CLI](https://developers.openai.com/codex/cli/) if necessary. Run `codex login status` as the server user. If needed, run `codex login` and sign in with ChatGPT.
2. Ask your Pi agent for your Pi **person ID** (not a session or workspace ID). Authorize that single owner on the server, replacing the placeholder below:

   ```sh
   mkdir -p ~/.config/pi-chatgpt-usage
   (umask 077; printf '%s\n' 'YOUR_PI_PERSON_ID' > ~/.config/pi-chatgpt-usage/owner)
   ```

3. Open a session and refresh the meter. The source should say **Codex CLI**. To revoke access, remove the `owner` file. No passwords or tokens belong in this file.

### OpenAI Codex provider in Pi

If Pi already has a manageable **OpenAI Codex** OAuth provider, the plugin prefers it. No CLI or owner file is needed for this mode. It uses the undocumented ChatGPT usage endpoint, which can change or reject requests. The plugin does not silently switch accounts if that request fails.

## How it works

- The CLI adapter launches a short-lived `codex app-server` over standard input/output, calls `account/rateLimits/read`, then closes it. It does not submit a prompt, open a listening port or read Codex credential files.
- Only normalized usage fields and status messages reach the toolbar. In provider mode, OAuth credentials stay on the Pi server.
- The meter refreshes every five minutes while visible, on returning to the tab and after a reported reset. Reads can reuse a cached result for 30 seconds in CLI mode or 10 seconds in provider mode.
- If the CLI cannot start, check that it is available to the **server process**, not only your interactive shell. The adapter checks `~/.bun/bin`, `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin` and then `PATH`.

## Development

Run `npm test` with Node 26.15.1 or newer. The adapter tests use fixtures, mocked HTTP and temporary files; no OpenAI login is required. With the matching Pi Roam SDK and dev dependencies installed, run `npm run check` for TypeScript, Biome and plugin validation. Use `pi-roam apply` to reload a local installation after edits.

Independent community plugin. Not affiliated with OpenAI.
