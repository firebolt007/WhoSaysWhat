import type { Appearance, ModelInfo, ModelPackage } from './types'
const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
const completed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () =>
      reject(tx.error ?? new Error('Avatar storage transaction aborted'))
    tx.onerror = () => reject(tx.error)
  })
export class AvatarRepository {
  private constructor(private db: IDBDatabase) {}
  static async open(): Promise<AvatarRepository> {
    const request = indexedDB.open('whosayswhat.avatar', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('models', { keyPath: 'id' })
      request.result.createObjectStore('packages')
      request.result.createObjectStore('appearances', { keyPath: 'key' })
    }
    const db = await result(request)
    db.onversionchange = () => db.close()
    return new AvatarRepository(db)
  }
  async read(): Promise<{ models: ModelInfo[]; appearances: Appearance[] }> {
    const tx = this.db.transaction(['models', 'appearances'])
    const [models, appearances] = await Promise.all([
      result<ModelInfo[]>(tx.objectStore('models').getAll()),
      result<Appearance[]>(tx.objectStore('appearances').getAll()),
    ])
    return { models, appearances }
  }
  async add(model: ModelInfo, data: ModelPackage): Promise<void> {
    const tx = this.db.transaction(['models', 'packages'], 'readwrite'),
      done = completed(tx)
    tx.objectStore('models').add(model)
    tx.objectStore('packages').add(data, model.id)
    await done
  }
  async updateMetadata(model: ModelInfo): Promise<void> {
    const tx = this.db.transaction('models', 'readwrite'),
      done = completed(tx)
    tx.objectStore('models').put(model)
    await done
  }
  async package(id: string): Promise<ModelPackage> {
    const data = await result<ModelPackage | undefined>(
      this.db.transaction('packages').objectStore('packages').get(id),
    )
    if (!data) throw new Error('Stored model package is missing')
    return data
  }
  async save(appearance: Appearance): Promise<void> {
    const tx = this.db.transaction('appearances', 'readwrite'),
      done = completed(tx)
    tx.objectStore('appearances').put(appearance)
    await done
  }
  async deleteModel(id: string, updates: Appearance[]): Promise<void> {
    const tx = this.db.transaction(
        ['models', 'packages', 'appearances'],
        'readwrite',
      ),
      done = completed(tx)
    tx.objectStore('models').delete(id)
    tx.objectStore('packages').delete(id)
    updates.forEach((update) => tx.objectStore('appearances').put(update))
    await done
  }
  close(): void {
    this.db.close()
  }
}
