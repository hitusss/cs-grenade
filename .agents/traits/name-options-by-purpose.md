---
name: name-options-by-purpose
subject: Option, field and argument names in a module's public API.
requirement: Name an option for what it is for from the caller's side, not for
  how it works or how it is shown (`reads`, not `shows`; `onUnreachable` for a
  callback, `unreachable` for a predicate). Pair a name with its counterpart
  (`reads`/`changes`, `hold`/`follow`, `success`/`error`). Use Effect's name for
  the same concept (`pollInterval`, `idleTimeout`, `maxAttempts`), plain
  English rather than jargon or abbreviations, and one name for one concept
  across modules.
purpose: A call site reads as a sentence about the caller's intent, and a
  reader who knows Effect already knows what each option means.
---

```diff
- <TacticBoard shows={tactic.drawings} onPen={setDrawings} />
- useNow({ checkEvery: "1 minute" })
+ <TacticBoard drawings={tactic.drawings} onDrawingsChange={setDrawings} />
+ useNow({ pollInterval: "1 minute" })
```
