/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Website base URL the address bar shows and copies (repo-root `.env`; release CI sets the public site). */
  readonly VITE_WEB_URL?: string
}
