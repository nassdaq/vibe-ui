// Runs INSIDE the page. For every interactive host element, walk the React fiber
// tree upward to the nearest component fiber — that component is what rendered it.
// If that component is in the design-system inventory, the element is "reused".
// If it's an app/page component, the element was hand-rolled: bespoke.
export const probeSource = function probe(inventory) {
  const FIBER_KEY_PREFIX = '__reactFiber$'
  const INTERACTIVE = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="menuitem"]'

  function getFiber(node) {
    const key = Object.keys(node).find((k) => k.startsWith(FIBER_KEY_PREFIX))
    return key ? node[key] : null
  }

  function componentName(type) {
    if (typeof type === 'function') return type.displayName || type.name || null
    // forwardRef / memo wrappers
    if (type && typeof type === 'object') {
      if (type.displayName) return type.displayName
      if (type.render) return type.render.displayName || type.render.name || null
      if (type.type) return componentName(type.type)
    }
    return null
  }

  // Nearest ancestor fiber that is a component (not a host element / fragment).
  function owningComponent(fiber) {
    let f = fiber ? fiber.return : null
    while (f) {
      const name = componentName(f.type)
      if (name) return { name, fiber: f }
      f = f.return
    }
    return null
  }

  // Full component ancestry, outermost-last.
  function ancestry(fiber) {
    const chain = []
    let f = fiber ? fiber.return : null
    while (f) {
      const name = componentName(f.type)
      if (name) chain.push(name)
      f = f.return
    }
    return chain
  }

  const results = []
  for (const node of document.querySelectorAll(INTERACTIVE)) {
    const fiber = getFiber(node)
    const owner = owningComponent(fiber)
    const chain = ancestry(fiber)
    const ownerName = owner ? owner.name : null
    const fromLibrary = !!ownerName && inventory.includes(ownerName)
    // A library component anywhere in the ancestry but not as direct owner means
    // it was composed around, not rendered by — still counts as not-reused for
    // this element specifically.
    results.push({
      tag: node.tagName.toLowerCase(),
      text: (node.textContent || '').trim().slice(0, 40),
      renderedBy: ownerName,
      ancestry: chain,
      provenance: fromLibrary ? 'design-system' : 'bespoke',
      fiberFound: !!fiber,
    })
  }

  const total = results.length
  const reused = results.filter((r) => r.provenance === 'design-system').length
  return {
    reactDetected: results.some((r) => r.fiberFound),
    elements: results,
    score: {
      interactiveElements: total,
      reusedFromDesignSystem: reused,
      bespoke: total - reused,
      reuseRate: total ? +(reused / total).toFixed(3) : null,
    },
  }
}
