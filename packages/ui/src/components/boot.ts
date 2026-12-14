/**
 * Boot screen: painted by the HTML itself before the app stylesheet / bundle arrive, so a cold load shows the
 * wordmark on the ground colour instead of unstyled content on white. Plain strings (no React, no Tailwind): the
 * web root renders them in its document, the desktop's vite.config injects them into index.html.
 * Hidden by `html[data-booted]` (markHydrated) and, on web, by its stylesheet once it loads.
 */
export const BOOT_CSS = `html{background:#100f1c;color-scheme:dark}
#td-boot{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:inherit;color:#e2e6f5;font-family:"Barlow Condensed","Barlow",system-ui,sans-serif;transition:opacity .25s ease,visibility 0s .25s}
html[data-booted] #td-boot{opacity:0;visibility:hidden;pointer-events:none}
#td-boot>div{display:flex;flex-direction:column;align-items:center;gap:18px;animation:td-boot-in .4s ease-out both}
#td-boot b{display:flex;align-items:center;gap:10px;font-size:28px;line-height:1;font-weight:700;letter-spacing:-.01em;background:linear-gradient(90deg,#e2e6f5 40%,#fff 50%,#e2e6f5 60%) 0/300% 100%;-webkit-background-clip:text;background-clip:text;animation:td-boot-shine 2s linear infinite}
#td-boot b span{color:transparent}
#td-boot i{font-style:normal;color:#cba6f7}
#td-boot svg{width:20px;height:28px;color:#cba6f7}
#td-boot small{font-family:system-ui,sans-serif;font-size:13px;color:#a6adc8;animation:td-boot-fade 1.6s ease-in-out infinite}
@keyframes td-boot-in{from{opacity:0;transform:translateY(6px)}}
@keyframes td-boot-shine{to{background-position:-150% 0}}
@keyframes td-boot-fade{50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){#td-boot *{animation:none!important}}`

/** Inner markup of `<div id="td-boot">`; same mark geometry as TowerMark. */
export const BOOT_HTML = `<div role="status" aria-label="Loading towerdive"><b><svg viewBox="0 0 245 345" width="20" height="28" aria-hidden="true"><g fill="currentColor"><path d="M11 0 H58 V35 H91 V0 H139 V35 H169 V0 H216 V62 L191 86 H36 L11 62 Z"/><path d="M38 100 H187 L214 264 L245 244 L220 345 L157 287 L187 280 L32 131 Z"/><path d="M28 155 L152 300 H0 Z"/></g></svg><span>tower<i>dive</i></span></b><small>Loading the Rift…</small></div>`
