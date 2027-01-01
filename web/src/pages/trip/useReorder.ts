import { useState } from 'react'
import { useToast } from '../../components/ui'
import { api } from '../../lib/api'
import { useTrip } from './ctx'

export function useReorder<T extends { id: number }>(
  base: string, items: T[], visible: T[], update: (items: T[]) => void, label: (item: T) => string,
) {
  const { canEdit, reload } = useTrip()
  const { toast } = useToast()
  const [saving, setSaving] = useState(false)
  const [announcement, announce] = useState('')
  const move = (from: number) => async (to: number) => {
    if (saving || from === to || !visible[to]) return
    const reordered = [...visible]
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)
    // Only replace visible slots so filtered items stay in place.
    const slots = new Set(visible.map(item => item.id))
    let next = 0
    const result = items.map(item => slots.has(item.id) ? reordered[next++] : item)
    setSaving(true)
    update(result)
    try {
      await api.put(base + '/reorder', {
        previous: items.map(item => item.id),
        ids: result.map(item => item.id),
      })
      announce(label(moved) + ' moved to position ' + (to + 1) + ' of ' + visible.length)
    } catch (e) {
      update(items)
      toast((e as Error).message, 'err')
      await reload()
    } finally { setSaving(false) }
  }
  return { move: canEdit && visible.length > 1 ? move : undefined, announcement, saving }
}
