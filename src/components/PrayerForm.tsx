import { Globe, Info, Send, Tag } from 'lucide-react'
import { Avatar } from './Avatar'
import { useState } from 'react'
import { useCircles } from '../AppContext'
import type { PrayerCategory, PrayerScope } from '../types'

const categories: PrayerCategory[] = ['Spiritual Growth', 'Family', 'Work or School', 'Health', 'Other']

export function PrayerForm({ onDone }: { onDone: () => void }) {
  const { addPrayer, data } = useCircles()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<PrayerCategory>('Spiritual Growth')
  const [scope, setScope] = useState<PrayerScope>('organization')
  const [groupId, setGroupId] = useState(data?.group?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canChooseCircle = data?.currentUser.role === 'leader' || data?.currentUser.role === 'admin'
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true); setError('')
    try { await addPrayer({ title, description, category, scope, groupId: scope === 'circle' ? groupId : undefined }); onDone() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Prayer could not be shared.') }
    finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      {data && <div className="flex items-center gap-3">
        <Avatar person={data.currentUser} size="lg" />
        <div className="min-w-0">
          <p className="mb-1 font-semibold text-ink">{data.currentUser.fullName}</p>
          <div className="relative inline-flex max-w-full items-center">
            <Globe size={16} className="pointer-events-none absolute left-3 text-ink" />
            <select aria-label="Prayer audience" className="min-h-11 max-w-full rounded-full border border-line bg-transparent py-2 pl-9 pr-3 text-sm text-ink" value={scope === 'organization' ? 'organization' : groupId} onChange={(event) => {
              const value = event.target.value
              setScope(value === 'organization' ? 'organization' : 'circle')
              setGroupId(value === 'organization' ? '' : value)
            }}>
              <option value="organization">Entire organization</option>
              {(canChooseCircle ? data.groups : data.group ? [data.group] : []).map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </div>
        </div>
      </div>}
      <div className="rounded-2xl border border-line p-4 sm:p-5 focus-within:border-olive">
        <label className="sr-only" htmlFor="prayer-title">What can we pray for?</label>
        <input id="prayer-title" className="w-full min-w-0 border-0 bg-transparent font-display text-2xl text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-olive sm:text-3xl" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={100} placeholder="What can we pray for?" />
        <label className="sr-only" htmlFor="prayer-description">Share a little more</label>
        <textarea id="prayer-description" className="mt-3 min-h-28 w-full resize-y rounded-md border-0 bg-transparent text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-olive" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={800} placeholder="Share what’s on your heart…" />
      </div>
      <fieldset className="flex flex-wrap items-center gap-3">
        <legend className="sr-only">Category</legend>
        <span aria-hidden="true" className="inline-flex items-center gap-2 text-sm text-ink"><Tag size={18} /> Category</span>
        <div className="flex flex-wrap gap-2">{categories.map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)} className={`choice-chip ${category === item ? 'choice-chip-active' : ''}`}>{item}</button>)}</div>
      </fieldset>
      <p className="flex items-start gap-3 border-t border-line pt-4 text-sm text-muted"><Info size={18} className="mt-0.5 shrink-0" /><span>{scope === 'organization' ? `Visible to everyone in ${data?.organization.name ?? 'your organization'}.` : `Only members of ${data?.groups.find((group) => group.id === groupId)?.name ?? data?.group?.name ?? 'your Circle'} can see this prayer.`}</span></p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button disabled={busy} className="primary-button min-h-12 w-full justify-center rounded-full"><Send size={18} />{busy ? 'Sharing…' : 'Share Prayer Request'}</button>
    </form>
  )
}
