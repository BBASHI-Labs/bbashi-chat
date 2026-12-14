// Browser key names (KeyboardEvent.code, as Settings stores them) -> uiohook key codes, and the browser's
// mouse button numbers (1 middle, 2 right, 3 back, 4 forward) -> uiohook's (3 middle, 2 right, 4 back, 5 forward).
const { UiohookKey: K } = require("uiohook-napi");

function keycodeOf(code) {
  if (/^Key[A-Z]$/.test(code)) return K[code[3]];
  if (/^Digit[0-9]$/.test(code)) return K[code[5]];
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return K[code];
  if (/^Numpad[0-9]$/.test(code)) return K[code];
  const map = {
    Backquote: K.Backquote, Minus: K.Minus, Equal: K.Equal, BracketLeft: K.BracketLeft, BracketRight: K.BracketRight,
    Backslash: K.Backslash, Semicolon: K.Semicolon, Quote: K.Quote, Comma: K.Comma, Period: K.Period, Slash: K.Slash,
    Space: K.Space, Tab: K.Tab, CapsLock: K.CapsLock, Enter: K.Enter, Backspace: K.Backspace, Escape: K.Escape,
    ShiftLeft: K.Shift, ShiftRight: K.ShiftRight, ControlLeft: K.Ctrl, ControlRight: K.CtrlRight, AltLeft: K.Alt, AltRight: K.AltRight,
    MetaLeft: K.Meta, MetaRight: K.MetaRight, Insert: K.Insert, Delete: K.Delete, Home: K.Home, End: K.End, PageUp: K.PageUp, PageDown: K.PageDown,
    ArrowUp: K.ArrowUp, ArrowDown: K.ArrowDown, ArrowLeft: K.ArrowLeft, ArrowRight: K.ArrowRight,
    NumpadAdd: K.NumpadAdd, NumpadSubtract: K.NumpadSubtract, NumpadMultiply: K.NumpadMultiply, NumpadDivide: K.NumpadDivide,
    NumpadDecimal: K.NumpadDecimal, NumpadEnter: K.NumpadEnter, ScrollLock: K.ScrollLock, PrintScreen: K.PrintScreen, NumLock: K.NumLock,
  };
  return map[code];
}
const mouseOf = (b) => ({ 1: 3, 2: 2, 3: 4, 4: 5 })[b];

/** Does this uiohook event match the key the page picked? */
function matches(key, e, isMouse) {
  if (!key) return false;
  if (key.kind === "mouse") return isMouse && e.button === mouseOf(key.button);
  return !isMouse && keycodeOf(key.code) !== undefined && e.keycode === keycodeOf(key.code);
}
module.exports = { keycodeOf, mouseOf, matches };
