---
name: model-exclusive-phases-as-variants
subject: Application state describing one workflow, including React component
  state, hook results and mutation workflow outcomes.
requirement: Represent mutually exclusive phases as a Schema-backed union with
  phase-specific data on the corresponding variant. Keep independent facts
  independent; a genuinely binary flag is fine.
applicability: A record whose shape an external or persisted format fixes, such
  as an API contract, a database or Zero row or a stored cursor, keeps that
  shape; model the phases where it is decoded into application state.
purpose: An impossible state should not need defensive checks in every reader.
---

```ts
// Avoid
const [pending, setPending] = useState(false);
const [error, setError] = useState<string>();

// Prefer
const SignOut = Schema.TaggedUnion({
  Idle: {},
  SigningOut: {},
  Failed: { message: Schema.String },
});
type SignOut = typeof SignOut.Type;

const [state, setState] = useState<SignOut>(() => SignOut.cases.Idle.make({}));
```
