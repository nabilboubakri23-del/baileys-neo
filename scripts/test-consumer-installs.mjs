// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.7: verify GitHub and npm-pack installs from outside the repository tree.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fixture = join(root, 'test', 'consumer-project')
const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const repositoryUrl = metadata.repository.url.replace(/^git\+/, '').replace(/\.git$/, '')
const repositoryPath = new URL(repositoryUrl).pathname.replace(/^\//, '').replace(/\.git$/, '')
const repository = process.env.CONSUMER_GIT_REPOSITORY ?? repositoryPath
const gitRef = process.env.CONSUMER_GIT_REF ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()

assert.match(repository, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'GitHub repository is owner/name')
assert.match(gitRef, /^[A-Za-z0-9._/-]+$/, 'GitHub ref is a branch, tag or commit')

const temporaryRoot = await mkdtemp(join(tmpdir(), 'baileys-neo-consumer-'))
const artifactDirectory = join(temporaryRoot, 'artifacts')
await mkdir(artifactDirectory)

const run = (command, args, options = {}) => execFileSync(command, args, {
	cwd: options.cwd ?? root,
	stdio: options.stdio ?? 'inherit',
	maxBuffer: 4 * 1024 * 1024,
	env: { ...process.env, ...options.env }
})

try {
	const packed = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', artifactDirectory], {
		cwd: root,
		stdio: ['ignore', 'pipe', 'inherit']
	}).toString())
	assert.equal(packed.length, 1, 'npm pack creates one consumer artifact')
	assert.equal(packed[0].name, metadata.name, 'packed artifact is the Baileys-Neo package')
	assert.equal(packed[0].version, metadata.version, 'packed artifact version matches checkout')
	const tarball = join(artifactDirectory, packed[0].filename)

	const consumers = [
		{ name: 'github', specification: `git+https://github.com/${repository}.git#${gitRef}` },
		{ name: 'packed-artifact', specification: `file:${tarball}` }
	]

	for (const consumer of consumers) {
		const directory = join(temporaryRoot, consumer.name)
		await cp(fixture, directory, { recursive: true })
		console.log(`\n=== ${consumer.name}: npm install ${consumer.specification} ===`)
		run('npm', ['install', '--no-audit', '--no-fund', '--save-exact', consumer.specification], { cwd: directory })
		console.log(`=== ${consumer.name}: runtime smoke ===`)
		run('npm', ['run', 'smoke'], { cwd: directory, env: { BAILEYS_NEO_EXPECTED_VERSION: metadata.version } })
		console.log(`=== ${consumer.name}: declaration smoke ===`)
		run('npm', ['run', 'typecheck'], { cwd: directory })
	}

	console.log(`\nALL PASS consumer installs: GitHub ${repository}#${gitRef} and packed ${metadata.name}@${metadata.version}`)
} finally {
	await rm(temporaryRoot, { recursive: true, force: true })
}
