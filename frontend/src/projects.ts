import type { Inspection, Notes, Options } from './api'

export type Stage = 0 | 1 | 2 | 3 | 4
export type ArchivedReview = { settings: Options; modelRevision: string | null; notes: Notes; archivedAt: number }

export interface Project {
  schemaVersion: 1
  id: string
  stamp: string
  resultStamp: string
  data: Inspection
  stage: Stage
  validated: boolean
  reviewed: boolean
  exported: boolean
  notes: Notes
  archivedReviews: ArchivedReview[]
  updatedAt: number
}

export function completedStages(project: Project): readonly boolean[] {
  return [true, !!project.data.reconstruction, project.validated, project.reviewed, project.exported]
}

const STORE = 'projects'
const SAVE_LIMIT = 8
let connection: Promise<IDBDatabase> | undefined

function openDatabase() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('IndexedDB indisponível')); return }
    const request = indexedDB.open('geonexo-workspace', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt')
    }
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => { database.close(); connection = undefined }
      resolve(database)
    }
    request.onerror = () => reject(request.error)
  })
  return connection
}

export async function readProjects(): Promise<Project[]> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE).objectStore(STORE).index('updatedAt').getAll()
    request.onsuccess = () => resolve((request.result as Project[]).filter((item) => item.schemaVersion === 1 && !!item.data.waid_revision).reverse())
    request.onerror = () => reject(request.error)
  })
}

export async function readProject(id: string): Promise<Project | undefined> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE).objectStore(STORE).get(id)
    request.onsuccess = () => resolve(request.result as Project | undefined)
    request.onerror = () => reject(request.error)
  })
}

export async function writeProject(project: Project, expectedStamp?: string): Promise<boolean> {
  if (!project.data.waid_revision) return false
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    let written = false
    const current = store.get(project.id)
    current.onsuccess = () => {
      const stored = current.result as Project | undefined
      if (stored?.stamp !== expectedStamp) return
      store.put(project)
      written = true
      const keys = store.index('updatedAt').getAllKeys()
      keys.onsuccess = () => {
        for (const key of keys.result.slice(0, -SAVE_LIMIT)) store.delete(key)
      }
    }
    transaction.oncomplete = () => resolve(written)
    transaction.onabort = () => reject(transaction.error)
  })
}
