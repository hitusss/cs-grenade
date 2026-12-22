---
name: durable-public-vocabulary
subject: Names, public documentation, UI copy, and rendered error messages.
requirement: Text written for users and callers uses the domain words its
  readers know and would search for. Ticket names, migration phases, internal
  storage fields, framework or runtime mechanics, and planning language appear
  only in text written for maintainers and operators.
applicability: Maintainer and operator text includes code comments, internal
  JSDoc, logs, and runbooks; whether a comment belongs at all is decided by
  `explain-surprises-not-statements`. A message that asks the caller to correct a request
  field may name that field. Stable public codes and identifiers keep their
  names.
purpose: Keeps public text meaningful after the project's internal history changes.
---

Public: `This Tactic was not found. Check the link and try again.`

Leaks internals: `Row not found in table tactic (zero-cache query returned undefined).`
