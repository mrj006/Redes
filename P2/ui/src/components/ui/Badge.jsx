// src/components/ui/Badge.jsx
export default function Badge({ variant = 'info', children }) {
  return <span className={`badge-${variant}`}>{children}</span>
}
