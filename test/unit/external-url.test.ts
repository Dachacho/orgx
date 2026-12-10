import { describe, expect, it, vi } from 'vitest'
import { openExternalUrl } from '../../src/main/external-url'
import { allowedExternalUrl } from '../../src/shared/external-url'

describe('external URL allowlist', () => {
  it('accepts http and https URLs unchanged', () => {
    expect(allowedExternalUrl('https://example.com/path')).toBe('https://example.com/path')
    expect(allowedExternalUrl('http://example.com')).toBe('http://example.com')
    expect(allowedExternalUrl('HTTPS://example.com')).toBe('HTTPS://example.com')
  })

  it('refuses file, javascript, data and custom protocols', () => {
    expect(allowedExternalUrl('file:///etc/passwd')).toBeNull()
    expect(allowedExternalUrl('javascript:alert(1)')).toBeNull()
    expect(allowedExternalUrl('data:text/html,hi')).toBeNull()
    expect(allowedExternalUrl('orgx://open')).toBeNull()
    expect(allowedExternalUrl('ftp://example.com')).toBeNull()
  })

  it('refuses malformed strings and a URL without a host', () => {
    expect(allowedExternalUrl('')).toBeNull()
    expect(allowedExternalUrl('   ')).toBeNull()
    expect(allowedExternalUrl('not a url')).toBeNull()
    expect(allowedExternalUrl('https://')).toBeNull()
    expect(allowedExternalUrl('https://exa mple.com')).toBeNull()
  })
})

describe('openExternalUrl', () => {
  it('hands an allowed URL to the opener exactly once', () => {
    const open = vi.fn()
    expect(openExternalUrl('https://example.com/a', open)).toBe(true)
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith('https://example.com/a')
  })

  it('never calls the opener for a rejected scheme or malformed value', () => {
    const open = vi.fn()
    for (const raw of ['file:///etc/passwd', 'javascript:alert(1)', 'not a url', '']) {
      expect(openExternalUrl(raw, open)).toBe(false)
    }
    expect(open).not.toHaveBeenCalled()
  })
})
