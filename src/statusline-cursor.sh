#!/bin/bash
# Claude Code status line command: sets the terminal cursor shape from the
# vim mode (bar in INSERT, block otherwise) and records the mode for the
# vim-cursor mod. Any arguments are run as the next status line command and
# get the same JSON on stdin, so an existing status line keeps working:
#
#   statusline-cursor.sh bash /path/to/your-statusline.sh
input=$(cat)
# (uppercased by jq: macOS ships bash 3.2, which has no ${var^^})
mode=$(printf '%s' "$input" | jq -r '.vim.mode // empty | ascii_upcase' 2>/dev/null)
case "$mode" in
  INSERT) shape=5 ;;   # blinking bar
  "")     shape=  ;;   # vim mode off: leave the cursor alone
  *)      shape=1 ;;   # blinking block (NORMAL, VISUAL, ...)
esac

# Claude Code runs this script without a controlling terminal, so find the
# terminal of the nearest ancestor process (the claude process itself).
if [ -n "$shape" ]; then
  p=$PPID
  while [ -n "$p" ] && [ "$p" -gt 1 ]; do
    t=$(ps -o tty= -p "$p" 2>/dev/null | tr -d ' ')
    case "$t" in
      ""|*"?"*) ;;   # no terminal: "?" on Linux, "??" on macOS
      *)
        printf '\033[%s q' "$shape" > "/dev/$t" 2>/dev/null
        # The vim-cursor mod reads the real mode from here to correct its guess.
        printf '%s\n' "$mode" > "${XDG_RUNTIME_DIR:-/tmp}/claude-vim-mode.${t//\//-}" 2>/dev/null
        break
        ;;
    esac
    p=$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' ')
  done
fi

if [ $# -gt 0 ]; then
  printf '%s' "$input" | "$@"
fi
