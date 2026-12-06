if (!globalThis[Symbol.for('open-agricola.typescript-runtime')]) {
  const { register } = await import('tsx/esm/api')
  register()
}
await import('./replay-validation-worker.ts')
