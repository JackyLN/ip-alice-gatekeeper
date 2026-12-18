import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react'
import { CircleAlert, CircleCheck, CircleMinus } from 'lucide-react'

export function Button({
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`button ${className ?? ''}`} {...props} />
}

export function TextField({
  id,
  label,
  ...props
}: ComponentProps<'input'> & { id: string; label: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} {...props} />
    </div>
  )
}

export function DataTable({
  caption,
  columns,
  children,
}: {
  caption: string
  columns: readonly string[]
  children: ReactNode
}) {
  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export function Status({
  state,
}: {
  state: 'healthy' | 'unavailable' | 'unknown'
}) {
  const Icon =
    state === 'healthy'
      ? CircleCheck
      : state === 'unavailable'
        ? CircleAlert
        : CircleMinus
  const text = {
    healthy: 'Operational',
    unavailable: 'Unavailable',
    unknown: 'Unknown',
  }[state]
  return (
    <span className={`status status-${state}`}>
      <Icon size={14} aria-hidden="true" />
      {text}
    </span>
  )
}
