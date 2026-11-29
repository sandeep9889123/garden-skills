export async function openLibrary(factory = indexedDB) {
  const database = await new Promise((resolve, reject) => {
    const request = factory.open("garden-pm-library", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("projects", { keyPath: "id" });
      const revisions = db.createObjectStore("revisions", { keyPath: "id" });
      revisions.createIndex("projectId", "projectId");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const read = (store, id) =>
    new Promise((resolve, reject) => {
      const req = database.transaction(store).objectStore(store).get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  const all = (store, index, key) =>
    new Promise((resolve, reject) => {
      const source = database.transaction(store).objectStore(store);
      const req = index ? source.index(index).getAll(key) : source.getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return {
    list: async () =>
      (await all("projects")).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    get: (id) => read("projects", id),
    revisions: async (id) =>
      (await all("revisions", "projectId", id)).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    revision: (id) => read("revisions", id),
    save(record, expectedVersion = 0) {
      return new Promise((resolve, reject) => {
        const tx = database.transaction("projects", "readwrite"),
          store = tx.objectStore("projects");
        let saved, conflict;
        const req = store.get(record.id);
        req.onsuccess = () => {
          const previous = req.result;
          if ((previous?.version || 0) !== expectedVersion) {
            conflict = new Error(
              "A newer version exists in another tab. Reload it or save your draft as a copy.",
            );
            tx.abort();
            return;
          }
          saved = {
            ...record,
            version: expectedVersion + 1,
            updatedAt: new Date().toISOString(),
          };
          store.put(saved);
        };
        tx.oncomplete = () => resolve(saved);
        tx.onabort = () =>
          reject(conflict || tx.error || new Error("Could not save project."));
        tx.onerror = () => {};
      });
    },
    async checkpoint(record, label) {
      const revision = {
        id: crypto.randomUUID(),
        projectId: record.id,
        label,
        createdAt: new Date().toISOString(),
        spec: structuredClone(record.spec),
      };
      await new Promise((resolve, reject) => {
        const tx = database.transaction("revisions", "readwrite");
        tx.objectStore("revisions").put(revision);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      const versions = await this.revisions(record.id);
      if (versions.length > 25)
        await new Promise((resolve, reject) => {
          const tx = database.transaction("revisions", "readwrite");
          for (const old of versions.slice(25))
            tx.objectStore("revisions").delete(old.id);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
      return revision;
    },
    close: () => database.close(),
  };
}
