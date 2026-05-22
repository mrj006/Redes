// src/components/ui/ThemeToggle.jsx
import { Sun, Moon } from 'lucide-react'
import { useTheme } from '../../hooks/useTheme'

export default function ThemeToggle() {
  const { theme, toggle } = useTheme()

  return (
    <button
      onClick={toggle}
      className="p-2 rounded-lg transition-all hover:opacity-70"
      style={{
        color: 'var(--text-secondary)',
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border-default)',
      }}
      title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
    >
      {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  )
}
