// Saving rules for one poem. No React or network code here, so tests/ can run it directly.
//
//  1. Nothing is saved until the poem has loaded, so a failed load can never blank it.
//  2. Only changed text is saved, and saves run one at a time, in order.
//  3. Every edit is also kept on this device until the server confirms it.

export type Backup = { text: string; base: string };

export type BackupStore = {
  read(): Promise<Backup | null>;
  write(b: Backup): Promise<void>;
  remove(): Promise<void>;
};

export type LoadResult<D> = {
  draft: D;
  /** Unsaved text found on this device was put back automatically. */
  restored: boolean;
  /** Unsaved text was found, but the saved poem has changed since. The writer must choose. */
  conflict: string | null;
};

export class DraftSession<D extends { text: string }> {
  text = "";
  private saved: string | null = null; // null until loaded
  private closed = false;
  private saves: Promise<unknown> = Promise.resolve();
  private backups: Promise<unknown> = Promise.resolve();
  private remote: { load(): Promise<D>; save(text: string): Promise<D> };
  private store: BackupStore;

  constructor(
    remote: { load(): Promise<D>; save(text: string): Promise<D> },
    store: BackupStore
  ) {
    this.remote = remote;
    this.store = store;
  }

  get ready() {
    return this.saved !== null;
  }

  get dirty() {
    return this.saved !== null && this.text !== this.saved;
  }

  async load(): Promise<LoadResult<D>> {
    const draft = await this.remote.load();
    const backup = await this.store.read().catch(() => null);
    this.text = this.saved = draft.text;
    if (!backup || backup.text === draft.text) {
      return { draft, restored: false, conflict: null };
    }
    if (backup.base === draft.text) {
      this.text = backup.text;
      return { draft, restored: true, conflict: null };
    }
    return { draft, restored: false, conflict: backup.text };
  }

  edit(text: string) {
    if (this.saved === null || this.closed) return;
    this.text = text;
    this.backUp({ text, base: this.saved });
  }

  /** Save the latest text. Rejects if the server did not accept it. Resolves null if nothing changed. */
  flush(): Promise<D | null> {
    const run = this.saves.then(() => this.saveLatest());
    this.saves = run.catch(() => {});
    return run;
  }

  /** Stop saving for good, e.g. before deleting. Resolves when any save under way has finished. */
  async close() {
    this.closed = true;
    await this.saves;
  }

  reopen() {
    this.closed = false;
  }

  async forgetBackup() {
    this.backUp(null);
    await this.backups;
  }

  private async saveLatest(): Promise<D | null> {
    if (this.closed || !this.dirty) return null;
    const text = this.text;
    const draft = await this.remote.save(text);
    this.saved = text;
    this.backUp(this.text === text ? null : { text: this.text, base: text });
    return draft;
  }

  private backUp(b: Backup | null) {
    this.backups = this.backups
      .then(() => (b ? this.store.write(b) : this.store.remove()))
      .catch(() => {});
  }
}
