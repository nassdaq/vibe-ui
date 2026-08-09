// Design-system Button. This is the component an agent SHOULD reuse.
export function Button({ variant = 'primary', disabled, children, ...rest }) {
  return (
    <button className={`btn btn-${variant}`} disabled={disabled} {...rest}>
      {children}
    </button>
  )
}
