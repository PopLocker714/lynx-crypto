import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readJson, requireValue } from './artifact.mjs'
import { publishAcceptedArchive } from './npm-publisher.mjs'

// No local bypass flag. The manually dispatched publish job supplies OIDC;
// verify repeats the complete receipt and artifact gate.
requireValue(
    process.env.GITHUB_ACTIONS === 'true' &&
        process.env.ACTIONS_ID_TOKEN_REQUEST_URL &&
        process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
    'Publication requires GitHub OIDC'
)
requireValue(
    process.env.NPM_TOKEN === undefined && process.env.NODE_AUTH_TOKEN === undefined,
    'Token authentication is not accepted'
)
execFileSync('bun', ['scripts/release/verify.mjs'], { stdio: 'inherit' })
const manifest = readJson('artifacts/release-candidate/manifest.json')
requireValue(manifest.sha256 === process.env.EXPECTED_SHA256, 'Accepted archive hash mismatch')
await publishAcceptedArchive(readFileSync('artifacts/release-candidate/package.tgz'), manifest)
console.log(`Published ${manifest.name}@${manifest.version}, SHA256 ${manifest.sha256}`)
