// BAD implementation: agent recreated the button inline instead of importing it.
// Emits byte-identical markup to <Button variant="primary">, so pixels match exactly.
export function Bespoke() {
  return (
    <div className="page">
      <button className="btn btn-primary">Pay now</button>
    </div>
  )
}
