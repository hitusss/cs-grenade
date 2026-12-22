---
name: error-message-names-failure-and-reason
subject: Error messages written where an error is shown, such as rendered
  errors and public error responses.
requirement: Each error message names the operation or outcome that failed and
  states the most specific safe reason the application knows.
applicability: Applies whenever the application has classified the cause. A
  generic message is acceptable only when no classified cause exists. Test
  assertions that quote or match messages are not subjects.
purpose: Lets a human or agent understand what happened and why without reading
  traces or source.
---

Good: `No Tactic has the ID tactic_…. Check the Tactic ID and try again.`

Avoid: `Something went wrong.`
