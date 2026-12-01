import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { getIDToken, setSecret } from '@actions/core'
import { publish } from 'libnpmpublish'
import { requireValue } from './artifact.mjs'

const registry = 'https://registry.npmjs.org/'

// The CLI uses the package-specific OIDC exchange before delegating the upload
// and Sigstore attestation to libnpmpublish. Keep the token scoped to this request.
export async function publishAcceptedArchive(
    archive,
    manifest,
    { getToken = getIDToken, request = fetch, mask = setSecret, upload = publish } = {}
) {
    requireValue(
        createHash('sha256').update(archive).digest('hex') === manifest.sha256,
        'Archive changed before publish'
    )
    const metadata = JSON.parse(
        execFileSync('tar', ['-xzOf', '-', 'package/package.json'], {
            input: archive,
            encoding: 'utf8',
        })
    )
    requireValue(
        /^@lynx-lab\/[a-z-]+$/.test(metadata.name) &&
            metadata.name === manifest.name &&
            metadata.version === manifest.version &&
            metadata.private !== true,
        'Archive metadata mismatch/private package'
    )

    const idToken = await getToken('npm:registry.npmjs.org').catch(() => {
        throw new Error('Cannot obtain GitHub OIDC identity for npm')
    })
    requireValue(typeof idToken === 'string' && idToken.length > 0, 'Missing GitHub OIDC identity')
    const escapedName = metadata.name.replace('/', '%2f')
    const response = await request(
        `${registry}-/npm/v1/oidc/token/exchange/package/${escapedName}`,
        {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(30_000),
            headers: { Authorization: `Bearer ${idToken}`, Accept: 'application/json' },
        }
    ).catch(() => {
        throw new Error('Cannot reach npm OIDC exchange')
    })
    requireValue(response.ok, `npm OIDC exchange failed: HTTP ${response.status}`)
    const { token } = (await response.json().catch(() => null)) ?? {}
    requireValue(typeof token === 'string' && token.length > 0, 'npm OIDC response missing token')
    mask(token)

    await upload(metadata, archive, {
        registry,
        '//registry.npmjs.org/:_authToken': token,
        access: 'public',
        defaultTag: 'latest',
        provenance: true,
        fetchRetries: 0,
    })
}
