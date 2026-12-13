import type { Register, EngineInterface } from 'claude-code'

// Claude Code exposes no vim-mode event, so this follows the mode from the
// keys pressed at the prompt and sets the cursor shape on the keypress.
// The status line script (statusline-cursor.sh in this repo) reports the real
// mode ~300 ms later: it corrects the cursor and writes the mode to a file
// this mod re-reads whenever typing has paused, so a wrong guess never sticks.

type Mode = 'INSERT' | 'NORMAL' | 'VISUAL'

const BAR = 5 // blinking bar
const BLOCK = 1 // blinking block
const RESYNC_AFTER_MS = 600

const TO_INSERT = new Set(['i', 'a', 'I', 'A', 'o', 'O', 's', 'S', 'C'])
const OPERATORS = new Set(['c', 'd', 'y', '>', '<'])
const TAKES_CHAR = new Set(['f', 'F', 't', 'T', 'r', 'g', 'm', 'z', '"', "'", '`'])

let mode: Mode = 'INSERT' // Claude Code's vim mode starts in INSERT
let op: string | null = null // pending operator (c, d, y, ...)
let awaitingChar = false // next key is an argument (f<x>, r<x>, ci<x>, ...)
let lastKeyAt = 0
let lastShape = 0

let target: Promise<{ tty: string; modeFile: string } | null> | null = null

// The terminal is the one Claude Code itself runs on: the nearest ancestor
// with a controlling tty. The status line script names its mode file after it.
function findTarget($: EngineInterface) {
  target ??= $.process
    .run([
      'sh',
      '-c',
      'p=$PPID; while [ "${p:-1}" -gt 1 ]; do t=$(ps -o tty= -p "$p" | tr -d " "); ' +
        // no terminal is "?" on Linux and "??" on macOS
        'case "$t" in ""|*"?"*) ;; *) echo "/dev/$t"; ' +
        'echo "${XDG_RUNTIME_DIR:-/tmp}/claude-vim-mode.$(echo "$t" | tr / -)"; exit ;; esac; ' +
        'p=$(ps -o ppid= -p "$p" | tr -d " "); done',
    ])
    .then(r => {
      const [tty, modeFile] = r.stdout.trim().split('\n')
      return tty && modeFile ? { tty, modeFile } : null
    })
    .catch(() => null)
  return target
}

async function setShape($: EngineInterface, shape: number) {
  if (shape === lastShape) return
  lastShape = shape
  const t = await findTarget($)
  if (!t) return
  await $.process
    .run(['sh', '-c', 'printf "\\033[%s q" "$1" > "$2"', 'sh', String(shape), t.tty])
    .catch(() => {})
}

async function resync($: EngineInterface) {
  const t = await findTarget($)
  if (!t) return
  try {
    const real = (await $.fs.read(t.modeFile)).trim().toUpperCase()
    if (real === 'INSERT' || real === 'NORMAL' || real === 'VISUAL') {
      mode = real
      op = null
      awaitingChar = false
      lastShape = mode === 'INSERT' ? BAR : BLOCK // the script set it already
    }
  } catch {
    // no file yet: keep the guess
  }
}

function step(key: string, ctrl: boolean): void {
  const escape = key === 'escape' || (ctrl && key === '[')
  if (mode === 'INSERT') {
    if (escape) mode = 'NORMAL'
    return
  }
  if (escape) {
    mode = 'NORMAL'
    op = null
    awaitingChar = false
    return
  }
  if (ctrl || key.length !== 1) return // arrows, return, ctrl chords: no change

  if (awaitingChar) {
    awaitingChar = false
    if (op) finishOperator()
    return
  }

  if (mode === 'VISUAL') {
    if (key === 'v' || key === 'V') mode = 'NORMAL'
    else if ('csCSR'.includes(key)) mode = 'INSERT'
    else if ('dyxXDY<>J'.includes(key)) mode = 'NORMAL'
    else if (key === 'i' || key === 'a' || TAKES_CHAR.has(key)) awaitingChar = true
    return
  }

  // NORMAL
  if (/[0-9]/.test(key) && !(key === '0' && !op)) return // counts
  if (op) {
    if (key === op) return finishOperator() // cc, dd, yy
    if (key === 'i' || key === 'a' || TAKES_CHAR.has(key)) {
      awaitingChar = true // text object or char motion
      return
    }
    return finishOperator() // any other key ends the motion
  }
  if (OPERATORS.has(key)) op = key
  else if (TO_INSERT.has(key)) mode = 'INSERT'
  else if (key === 'v' || key === 'V') mode = 'VISUAL'
  else if (TAKES_CHAR.has(key)) awaitingChar = true
}

function finishOperator() {
  mode = op === 'c' ? 'INSERT' : 'NORMAL'
  op = null
}

export const register: Register = on => {
  on('ui.key', { component: 'Prompt' }, async ($, e, next) => {
    const now = Date.now()
    if (now - lastKeyAt > RESYNC_AFTER_MS) await resync($)
    lastKeyAt = now

    const key = e.shift && /^[a-z]$/.test(e.key) ? e.key.toUpperCase() : e.key
    step(key, e.ctrl === true)
    void setShape($, mode === 'INSERT' ? BAR : BLOCK)

    return next(e)
  })
}
