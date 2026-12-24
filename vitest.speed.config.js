import { defineConfig } from 'vitest/config'

/** Apart from the unit tests, because timings need the machine to themselves: pnpm check:speed */
export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.speed.ts'], fileParallelism: false },
})
