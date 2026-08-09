import { Button } from '../components/ui/button.jsx'

// GOOD implementation: reuses the design-system component.
export function Reference() {
  return (
    <div className="page">
      <Button variant="primary">Pay now</Button>
    </div>
  )
}
