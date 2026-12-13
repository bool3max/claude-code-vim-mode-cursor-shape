# claude-code-vim-mode-cursor-shape

Gives Claude Code's vim mode a thin bar cursor in INSERT mode and a block cursor in NORMAL and VISUAL mode.

![The prompt switching from NORMAL (block cursor) to INSERT (bar cursor) to VISUAL and back to NORMAL](assets/demo.gif)

> This behavior is present in the Codex and OpenCode TUIs and is an active feature request for Claude Code. Once CC supports this functionality natively, this plugin will be deprecated.

## Why

Claude Code's vim mode has no setting for the cursor shape, so it always shows a block. The status line _does_ receive the current mode, but Claude Code waits 300 ms after changes stop before running it, so a cursor driven by the status line alone **lags visibly**.

## How it works

It has two parts:

- **`src/vim-cursor`, a Claude Code mod.** It hears every key pressed at the prompt, before vim mode handles it. It keeps a guess of the vim mode: Esc goes to NORMAL; `i a I A o O s S C` and `c` plus a motion go to INSERT; `d`/`y` operators, `f<x>`, `r<x>` and counts don't change it. When the shape needs to change, it writes the cursor-shape escape code (DECSCUSR) to the terminal Claude Code runs on, so the cursor switches on the keypress itself.
- **`src/statusline-cursor.sh`, a status line command.** About 300 ms after each change it gets the real mode from Claude Code, sets the cursor to match and saves the mode to a small file. Whenever typing has paused, the mod re-reads that file and resets its guess, so a wrong guess never lasts.

Both find the terminal by walking up their parent processes to `claude`, since Claude Code runs them without a terminal of their own.

## Installation

Requires Claude Code's vim mode (`/config` → Editor mode), `jq` in `$PATH`, and a terminal that supports cursor-shape escape codes, such as kitty, Ghostty, WezTerm, foot or iTerm2. Works on Linux and macOS; macOS's built-in Terminal.app may ignore the cursor-shape codes.

1. Install the mod. At the Claude Code prompt:

   ```
   /plugin install vim-cursor --marketplace bool3max/claude-code-vim-mode-cursor-shape
   ```

   Or from a shell:

   ```sh
   claude plugin install vim-cursor --marketplace bool3max/claude-code-vim-mode-cursor-shape
   ```

   Answer `y` to add the marketplace, then pick the user scope.

2. Install the status line script:

   ```sh
   curl -fsSL -o ~/.claude/statusline-cursor.sh \
     https://raw.githubusercontent.com/bool3max/claude-code-vim-mode-cursor-shape/main/src/statusline-cursor.sh
   ```

   Then set it as your status line in `~/.claude/settings.json`:

   ```json
   "statusLine": {
     "type": "command",
     "command": "bash ~/.claude/statusline-cursor.sh"
   }
   ```

   If you already have a status line command, append it as arguments, and the script passes it the same input:

   ```json
   "command": "bash ~/.claude/statusline-cursor.sh bash /path/to/your-own-existing-statusline.sh"
   ```

Restart Claude Code. The mod works without the status line script, but then a wrong guess isn't corrected.
