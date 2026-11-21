'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'

const LEVEL_OPTIONS = [
  { value: 'vazio', label: 'Vazio' },
  { value: '1/4', label: '1/4' },
  { value: '2/4', label: '2/4' },
  { value: '3/4', label: '3/4' },
  { value: 'cheio', label: 'Cheio' },
] as const

interface Props {
  slug: string
  label: string
  type?: 'boolean' | 'level' | 'option'
  options?: readonly { value: string; label: string }[]
  value?: string
  onChange?: (value: string) => void
}

export function ChecklistItem({ slug, label, type = 'boolean', options, value, onChange }: Props) {
  const defaultValue = type === 'level' ? 'cheio' : type === 'option' ? (options?.[0]?.value || 'cartao') : 'ok'
  const [status, setStatus] = useState(value || defaultValue)

  const handleChange = (v: string) => {
    setStatus(v)
    onChange?.(v)
  }

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3.5">
      <div className={cn(
        'flex flex-col gap-2',
        type === 'boolean' ? 'sm:flex-row sm:items-center sm:justify-between sm:gap-3' : 'sm:flex-col sm:gap-2'
      )}>
        <Label className="text-base font-semibold leading-tight">{label}</Label>
        <RadioGroup
          name={`check_${slug}`}
          value={status}
          onValueChange={handleChange}
          className="flex w-full flex-row flex-wrap gap-x-5 gap-y-3"
        >
          {type === 'boolean' ? (
            <>
              <label className="flex min-h-11 items-center gap-2">
                <RadioGroupItem value="ok" className="data-checked:bg-primary" />
                <span className="text-base">OK</span>
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <RadioGroupItem value="alteracao" className="data-checked:border-warning data-checked:bg-warning" />
                <span className="text-base">Com Alteração</span>
              </label>
            </>
          ) : type === 'level' ? (
            LEVEL_OPTIONS.map((opt) => (
              <label key={opt.value} className="flex min-h-11 items-center gap-2">
                <RadioGroupItem value={opt.value} className="data-checked:bg-primary" />
                <span className="text-base">{opt.label}</span>
              </label>
            ))
          ) : (
            (options || []).map((opt) => (
              <label key={opt.value} className="flex min-h-11 items-center gap-2">
                <RadioGroupItem value={opt.value} className="data-checked:bg-primary" />
                <span className="text-base">{opt.label}</span>
              </label>
            ))
          )}
        </RadioGroup>
      </div>

      {type === 'boolean' && status === 'alteracao' && (
        <Textarea
          name={`obs_${slug}`}
          rows={2}
          placeholder="Descreva a alteração..."
          className={cn('resize-none')}
        />
      )}
    </div>
  )
}
