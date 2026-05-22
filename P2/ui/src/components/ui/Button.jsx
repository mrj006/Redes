// src/components/ui/Button.jsx
import LoadingSpinner from './LoadingSpinner'

export default function Button({
  variant = 'primary',
  loading = false,
  disabled = false,
  children,
  className = '',
  ...props
}) {
  const cls = {
    primary: 'btn-primary',
    danger: 'btn-danger',
    ghost: 'btn-ghost',
  }[variant] || 'btn-primary'

  return (
    <button
      className={`${cls} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <LoadingSpinner size="sm" className="mr-1" />}
      {children}
    </button>
  )
}
