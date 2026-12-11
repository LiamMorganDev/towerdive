import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { parseThemeId, THEME_KEY } from '@towerdive/ui'

/** The signed-out theme choice from its cookie, so the server paints the page in it (no flash of the default). */
export const getThemeCookie = createServerFn({ method: 'GET' }).handler(() => parseThemeId(getCookie(THEME_KEY)))
