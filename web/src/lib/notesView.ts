type NotesView = 'journal' | 'notes'

// One preference across trips, scoped to the local account.
const key = (userId?: number) => `trip-notes-view:${userId ?? 'local'}`
const fallback = new Map<string, NotesView>()

export function lastNotesView(userId?: number): NotesView {
  const name = key(userId)
  const pending = fallback.get(name)
  if (pending) return pending
  try {
    return localStorage.getItem(name) === 'notes' ? 'notes' : 'journal'
  } catch {
    return 'journal'
  }
}

export function rememberNotesView(userId: number | undefined, view: NotesView) {
  const name = key(userId)
  try {
    localStorage.setItem(name, view)
    fallback.delete(name)
  } catch {
    fallback.set(name, view)
  }
}
