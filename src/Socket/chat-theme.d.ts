// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Chat Wallpaper + Themes — typed API surface.

import type { proto } from '#vendor/protococktail'
import type { MessageRelayOptions, SocketConfig, WAMediaUpload } from '../Types/index.js'
import type { makeGroupStatusSocket } from './group-status.js'

export declare const CHAT_THEMES: readonly [
    'Default-Blue@Minimal',
    'Default-Blue@Tonal@Minimal',
    'Emerald@Minimal',
    'Emerald@Tonal@Minimal',
    'Pink@Minimal',
    'Red@Minimal',
    'Royal-Blue@Minimal',
    'Tyrian-Purple@Minimal',
    'WhatsApp-Green@Minimal'
]

export declare const CHAT_THEME_SET: Set<string>

export declare const toArgb: (value: number | string | undefined | null) => number | undefined

export type ChatThemeColorOptions = {
    backgroundLightArgb?: number
    backgroundDarkArgb?: number
    /** Hex alias for backgroundLightArgb (`#RRGGBB` or `#AARRGGBB`). */
    colorLight?: string
    /** Hex alias for backgroundDarkArgb. */
    colorDark?: string
    isDoodleEnabled?: boolean
}

export type ChatWallpaperOptions = MessageRelayOptions & {
    /** 0–1, how much the image is dimmed behind messages. */
    dimLevel?: number
    settingTimestampMs?: number
    mediaUploadTimeoutMs?: number
}

export type ChatThemeOptions = MessageRelayOptions & {
    settingTimestampMs?: number
    /** When true, reject colorSchemeId values outside CHAT_THEMES. */
    strictPresets?: boolean
}

export type PreuploadedWallpaper = proto.Message.IChatCustomImageWallpaper

export type ChatThemeBatchSpec =
    | { kind: 'preset'; theme: string; options?: ChatThemeOptions & { delayMs?: number } }
    | { kind: 'solid'; color: ChatThemeColorOptions; options?: ChatThemeOptions & { delayMs?: number } }
    | {
            kind: 'wallpaper'
            image: WAMediaUpload | PreuploadedWallpaper
            options?: ChatWallpaperOptions & { delayMs?: number }
      }
    | { kind: 'clear'; options?: ChatThemeOptions & { delayMs?: number } }

export type ChatThemeBatchResult =
    | { jid: string; ok: true; id: string }
    | { jid: string; ok: false; error: unknown }

export declare const makeChatThemeSocket: (config: SocketConfig) => ReturnType<typeof makeGroupStatusSocket> & {
    setChatTheme: (
        jid: string,
        theme: string | proto.Message.IChatThemeSetting,
        options?: ChatThemeOptions
    ) => Promise<string>
    setChatThemeColor: (
        jid: string,
        colorOptions?: ChatThemeColorOptions,
        options?: ChatThemeOptions
    ) => Promise<string>
    clearChatTheme: (jid: string, options?: ChatThemeOptions) => Promise<string>
    setChatWallpaper: (
        jid: string,
        image: WAMediaUpload | PreuploadedWallpaper,
        options?: ChatWallpaperOptions
    ) => Promise<string>
    applyChatThemeBatch: (jids: string[], spec: ChatThemeBatchSpec) => Promise<ChatThemeBatchResult[]>
    CHAT_THEMES: typeof CHAT_THEMES
}

export type ChatThemeSocket = ReturnType<typeof makeChatThemeSocket>
