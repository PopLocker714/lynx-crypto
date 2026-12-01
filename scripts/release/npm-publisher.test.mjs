import { expect, mock, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publishAcceptedArchive } from './npm-publisher.mjs'

const metadata = { name: '@lynx-lab/crypto', version: '1.2.3' }

function candidate(packageMetadata = metadata) {
    const root = mkdtempSync(join(tmpdir(), 'lynx-npm-publisher-test-'))
    try {
        mkdirSync(join(root, 'package'))
        writeFileSync(join(root, 'package/package.json'), JSON.stringify(packageMetadata))
        const archive = execFileSync('tar', ['-czf', '-', '-C', root, 'package'])
        return {
            archive,
            manifest: { ...metadata, sha256: createHash('sha256').update(archive).digest('hex') },
        }
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
}

function transport(response = Response.json({ token: 'test-npm-token' })) {
    return {
        getToken: mock(async () => 'test-github-token'),
        request: mock(async () => response),
        mask: mock(() => {}),
        upload: mock(async () => {}),
    }
}

test('uploads the verified bytes using a package-scoped OIDC exchange and provenance', async () => {
    const { archive, manifest } = candidate()
    const io = transport()
    await publishAcceptedArchive(archive, manifest, io)

    expect(io.getToken).toHaveBeenCalledWith('npm:registry.npmjs.org')
    expect(io.request).toHaveBeenCalledWith(
        'https://registry.npmjs.org/-/npm/v1/oidc/token/exchange/package/@lynx-lab%2fcrypto',
        expect.objectContaining({
            method: 'POST',
            redirect: 'error',
            headers: { Authorization: 'Bearer test-github-token', Accept: 'application/json' },
        })
    )
    expect(io.mask).toHaveBeenCalledWith('test-npm-token')
    expect(io.upload).toHaveBeenCalledTimes(1)
    expect(io.upload).toHaveBeenCalledWith(metadata, archive, {
        registry: 'https://registry.npmjs.org/',
        '//registry.npmjs.org/:_authToken': 'test-npm-token',
        access: 'public',
        defaultTag: 'latest',
        provenance: true,
        fetchRetries: 0,
    })
    expect(io.upload.mock.calls[0][1]).toBe(archive)
})

test('rejects changed archive bytes before asking for credentials', async () => {
    const { archive, manifest } = candidate()
    archive[0] ^= 0xff
    const io = transport()
    await expect(publishAcceptedArchive(archive, manifest, io)).rejects.toThrow(
        'Archive changed before publish'
    )
    expect(io.getToken).not.toHaveBeenCalled()
})

test.each([
    { ...metadata, private: true },
    { ...metadata, name: '@other/crypto' },
])(
    'rejects private or mismatched archive metadata before asking for credentials',
    async (packageMetadata) => {
        const { archive, manifest } = candidate(packageMetadata)
        const io = transport()
        await expect(publishAcceptedArchive(archive, manifest, io)).rejects.toThrow(
            'Archive metadata mismatch/private package'
        )
        expect(io.getToken).not.toHaveBeenCalled()
    }
)

test.each([
    [() => Response.json({}, { status: 401 }), 'npm OIDC exchange failed: HTTP 401'],
    [() => Response.json({ token: '' }), 'npm OIDC response missing token'],
    [() => new Response('unusable body'), 'npm OIDC response missing token'],
])(
    'rejects a failed exchange without falling back to other credentials',
    async (reply, message) => {
        const { archive, manifest } = candidate()
        const io = transport(reply())
        await expect(publishAcceptedArchive(archive, manifest, io)).rejects.toThrow(message)
        expect(io.upload).not.toHaveBeenCalled()
    }
)
