/**
 * The year of a footer's copyright. The server writes it by its own clock (UTC); around New
 * Year a visitor's clock, or a page cached last year, can be in another year, and React then
 * throws #418 while hydrating. The server's year stays on the page.
 */
export function CopyrightYear() {
  return <span suppressHydrationWarning>{new Date().getFullYear()}</span>
}
