import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { loadDataset, postingChecksums, sha256, source } from './dataset.js'

const localPath = process.env.EMSCAD_CSV
const url = `https://huggingface.co/datasets/${source.name}/resolve/${source.revision}/fake_job_postings.csv`
async function download() {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
  if (!response.ok)
    throw new Error(`Dataset download failed (HTTP ${response.status})`)
  return new Uint8Array(await response.arrayBuffer())
}
const { dev, splits, manifest } = await loadDataset(
  localPath ? await readFile(localPath) : await download(),
)
const root = new URL('../datasets/', import.meta.url)
await mkdir(new URL('dev/', root), { recursive: true, mode: 0o700 })
await mkdir(new URL('development-gold/', root), {
  recursive: true,
  mode: 0o700,
})
async function write(relative: string, data: string) {
  const output = new URL(relative, root)
  const temp = new URL(`${relative}.${process.pid}.tmp`, root)
  await writeFile(temp, data, { mode: 0o600, flag: 'wx' })
  await rename(temp, output)
}
const exportedChecksums: Record<string, string> = {}
for (const [name, members] of Object.entries({ ...splits, pool: dev })) {
  const data =
    members.map(({ posting }) => JSON.stringify(posting)).join('\n') + '\n'
  const checksum = sha256(data)
  if (postingChecksums[name as keyof typeof postingChecksums] !== checksum) {
    throw new Error(`Prepared ${name} file differs from the pinned export`)
  }
  exportedChecksums[name] = checksum
  await write(`dev/${name}.jsonl`, data)
  if (name !== 'pool') {
    await write(
      `development-gold/${name}.jsonl`,
      members
        .map(({ posting, gold }) =>
          JSON.stringify({ jobId: posting.jobId, gold }),
        )
        .join('\n') + '\n',
    )
  }
}
const output = JSON.stringify(
  { ...manifest, postingChecksums: exportedChecksums },
  null,
  2,
)
await write('dataset-manifest.json', output + '\n')
console.log(output)
