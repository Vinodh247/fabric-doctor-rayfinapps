export type Loaded = { status: 'empty' } | { status: 'ready'; fileName: string; value: unknown } | { status: 'error'; message: string };

/** The files chosen on the import screen. Held by the app so that they survive a visit to the guide. Never saved. */
export interface FarFiles {
  findings: Loaded;
  inventory: Loaded;
}

export const NO_FAR_FILES: FarFiles = { findings: { status: 'empty' }, inventory: { status: 'empty' } };
