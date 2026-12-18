'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { RotateCw } from 'lucide-react'
import { Button } from './ui'

export function RefreshStatus() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      <RotateCw size={15} aria-hidden="true" />{' '}
      {pending ? 'Refreshing…' : 'Refresh status'}
    </Button>
  )
}
