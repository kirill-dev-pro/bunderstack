// src/storage/file-headers.ts — headers for a stored file the app streams
// from its own origin: a public bucket without a public URL (a host's shared
// bucket), local storage. The type is whatever the uploader declared, so a
// file declared as HTML or SVG and opened in a tab would run its scripts as
// the app, with the reader's session.

/** Types a browser runs script in when the file is opened as a page. */
const ACTIVE_CONTENT =
  /^(?:text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|application\/xml|application\/[\w.-]+\+xml|text\/xsl|(?:text|application)\/(?:x-)?(?:java|ecma)script|multipart\/x-mixed-replace)\s*(?:;|$)/i

/** Whether a browser would run script in a file of this type opened directly. */
export function isActiveContent(contentType: string | null): boolean {
  const type = contentType?.trim() ?? ''
  return type === '' || ACTIVE_CONTENT.test(type)
}

function sanitizeFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, '')
}

/**
 * `Content-Disposition` for a downloaded file, carrying its uploaded name.
 *
 * Header values are Latin-1 byte strings and `Headers#set` throws on anything
 * else, so a name in Cyrillic or Chinese, or a macOS screenshot name with its
 * narrow no-break space, made every download of that file answer 500. A name
 * outside printable ASCII now travels as RFC 8187 `filename*` (UTF-8,
 * percent-encoded), next to an ASCII `filename` for clients that ignore the
 * extended form (RFC 6266 §4.3). An ASCII name gives the same header as before.
 */
export function contentDisposition(
  name: string,
  type: 'inline' | 'attachment' = 'inline',
): string {
  const clean = sanitizeFilename(name)
  const fallback = clean
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '_')
  if (fallback === clean) return `${type}; filename="${clean}"`
  // encodeURIComponent leaves ' ( ) * as they are; RFC 8187 attr-char does not allow them.
  const encoded = encodeURIComponent(clean).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`
}

/**
 * A script-capable file is downloaded rather than opened, and, should a
 * browser render it anyway, runs in an opaque origin with no script. An image
 * in `<img>` is unaffected: neither header applies to a subresource. Every
 * file gets `nosniff`, so no declared type is second-guessed into a page.
 */
export function storedFileHeaders(
  source: Headers,
  filename: string | null | undefined,
): Headers {
  const headers = new Headers(source)
  const active = isActiveContent(headers.get('Content-Type'))
  headers.set('X-Content-Type-Options', 'nosniff')
  if (!headers.get('Content-Type')?.trim())
    headers.set('Content-Type', 'application/octet-stream')
  if (active) {
    headers.set(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    )
  }
  if (filename) {
    headers.set(
      'Content-Disposition',
      contentDisposition(filename, active ? 'attachment' : 'inline'),
    )
  } else if (active) {
    headers.set('Content-Disposition', 'attachment')
  }
  return headers
}
