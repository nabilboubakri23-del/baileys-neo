// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Chat Wallpaper + Themes — CHAT_THEME_SETTING protocol for DMs and groups.
// Adapted from toxic-baileys, rewritten for Neo (Rift, presets, events, batch).

import { promises as fs } from 'fs'
import { Rift } from '../Rift/index.js'
import { proto } from '#vendor/protococktail'
import { encryptedStream } from '../Utils/messages-media.js'
import { isJidGroup, isLidUser, isPnUser, isJidNewsletter } from '../WABinary/index.js'
import { makeGroupStatusSocket } from './group-status.js'

// ---------------------------------------------------------------------------
// Built-in WhatsApp chat theme presets (official colorSchemeId values)
// ---------------------------------------------------------------------------

export const CHAT_THEMES = Object.freeze([
    'Default-Blue@Minimal',
    'Default-Blue@Tonal@Minimal',
    'Emerald@Minimal',
    'Emerald@Tonal@Minimal',
    'Pink@Minimal',
    'Red@Minimal',
    'Royal-Blue@Minimal',
    'Tyrian-Purple@Minimal',
    'WhatsApp-Green@Minimal'
])

export const CHAT_THEME_SET = new Set(CHAT_THEMES)

// ---------------------------------------------------------------------------
// Color helpers
// ---------------------------------------------------------------------------

/**
 * Parse a number or CSS hex (#RGB / #RRGGBB / #AARRGGBB) into unsigned ARGB.
 * @param {number | string | undefined} value
 * @returns {number | undefined}
 */
export const toArgb = (value) => {
    if (value === undefined || value === null) return undefined
    if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0
    if (typeof value !== 'string') return undefined
    const cleaned = value.trim().replace(/^#/, '')
    if (!/^[0-9a-fA-F]{3,8}$/.test(cleaned)) return undefined
    let hex = cleaned
    if (hex.length === 3) {
        hex = hex
            .split('')
            .map((c) => c + c)
            .join('')
    }
    const parsed = parseInt(hex, 16)
    if (Number.isNaN(parsed)) return undefined
    // 6-digit RGB → full opacity ARGB; 8-digit already ARGB
    return (hex.length <= 6 ? 0xff000000 | parsed : parsed) >>> 0
}

const assertChatJid = (op, jid) => {
    if (typeof jid !== 'string' || !jid) {
        throw new Rift('INVALID_JID', `${op}: jid is required`, { operation: op, field: 'jid' })
    }
    const ok = isJidGroup(jid) || isPnUser(jid) || isLidUser(jid) || isJidNewsletter(jid)
    if (!ok) {
        throw new Rift('INVALID_JID', `${op}: jid must be a user, group or newsletter`, {
            operation: op,
            field: 'jid',
            jid
        })
    }
}

const isPreuploadedWallpaper = (image) =>
    image &&
    typeof image === 'object' &&
    !Buffer.isBuffer(image) &&
    !('url' in image) &&
    !('stream' in image) &&
    (typeof image.directPath === 'string' || image.mediaKey)

// ---------------------------------------------------------------------------
// Socket layer
// ---------------------------------------------------------------------------

/**
 * Baileys-Neo Chat Theme + Wallpaper socket.
 * Sits above Group/Channel Status so every WASocket gets theme APIs.
 */
export const makeChatThemeSocket = (config) => {
    const sock = makeGroupStatusSocket(config)
    const { ev, relayMessage, waUploadToServer } = sock
    const logger = config.logger

    const relayTheme = async (jid, chatThemeSetting, options = {}) => {
        const messageId = await relayMessage(
            jid,
            {
                protocolMessage: {
                    type: proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING,
                    chatThemeSetting: {
                        settingTimestampMs: options.settingTimestampMs ?? Date.now(),
                        ...chatThemeSetting
                    }
                }
            },
            {
                ...options,
                additionalAttributes: {
                    type: 'media',
                    ...(options.additionalAttributes || {})
                }
            }
        )
        return typeof messageId === 'string' ? messageId : messageId?.key?.id || messageId
    }

    /**
     * Apply a built-in WhatsApp theme preset (or a full chatThemeSetting object).
     * @param {string} jid
     * @param {string | object} theme colorSchemeId or full setting
     */
    const setChatTheme = async (jid, theme, options = {}) => {
        assertChatJid('setChatTheme', jid)

        let themeSetting
        if (typeof theme === 'string') {
            if (!theme.trim()) {
                throw new Rift('INVALID_ARGUMENT', 'setChatTheme: theme id must be a non-empty string', {
                    operation: 'setChatTheme',
                    field: 'theme'
                })
            }
            if (!CHAT_THEME_SET.has(theme) && options.strictPresets) {
                throw new Rift('INVALID_ARGUMENT', `setChatTheme: unknown preset "${theme}". Use CHAT_THEMES or pass strictPresets: false`, {
                    operation: 'setChatTheme',
                    field: 'theme',
                    data: { known: CHAT_THEMES }
                })
            }
            themeSetting = { colorSchemeId: theme }
        } else if (theme && typeof theme === 'object') {
            themeSetting = theme
        } else {
            throw new Rift('INVALID_ARGUMENT', 'setChatTheme: theme must be a preset string or setting object', {
                operation: 'setChatTheme',
                field: 'theme'
            })
        }

        const id = await relayTheme(jid, themeSetting, options)
        ev.emit('chat-theme.update', {
            jid,
            kind: 'preset',
            theme: typeof theme === 'string' ? theme : themeSetting.colorSchemeId,
            id
        })
        return id
    }

    /**
     * Solid background color (light + dark ARGB) with optional doodle pattern.
     * Accepts numbers or hex strings (`#FF69B4`, `#AARRGGBB`).
     */
    const setChatThemeColor = async (jid, colorOptions = {}, options = {}) => {
        assertChatJid('setChatThemeColor', jid)

        const light = toArgb(colorOptions.backgroundLightArgb ?? colorOptions.colorLight)
        const dark = toArgb(colorOptions.backgroundDarkArgb ?? colorOptions.colorDark)

        if (light === undefined && dark === undefined) {
            throw new Rift('INVALID_ARGUMENT', 'setChatThemeColor: provide backgroundLightArgb/colorLight or backgroundDarkArgb/colorDark', {
                operation: 'setChatThemeColor',
                field: 'colorOptions'
            })
        }

        const backgroundLightArgb = light ?? dark
        const backgroundDarkArgb = dark ?? light

        const id = await relayTheme(
            jid,
            {
                solidColor: {
                    backgroundLightArgb,
                    backgroundDarkArgb,
                    isDoodleEnabled: colorOptions.isDoodleEnabled ?? false
                }
            },
            options
        )

        ev.emit('chat-theme.update', {
            jid,
            kind: 'solid',
            backgroundLightArgb,
            backgroundDarkArgb,
            isDoodleEnabled: colorOptions.isDoodleEnabled ?? false,
            id
        })
        return id
    }

    /** Remove any custom theme / wallpaper and restore the default. */
    const clearChatTheme = async (jid, options = {}) => {
        assertChatJid('clearChatTheme', jid)
        const id = await relayTheme(jid, { clearTheme: true }, options)
        ev.emit('chat-theme.update', { jid, kind: 'clear', id })
        return id
    }

    /**
     * Upload an image (or reuse pre-uploaded media) and set it as the chat wallpaper.
     * Accepts Buffer, { url }, { stream }, or pre-uploaded { directPath, mediaKey, fileEncSha256, fileSha256 }.
     */
    const setChatWallpaper = async (jid, image, options = {}) => {
        assertChatJid('setChatWallpaper', jid)
        if (image == null) {
            throw new Rift('INVALID_ARGUMENT', 'setChatWallpaper: image is required', {
                operation: 'setChatWallpaper',
                field: 'image'
            })
        }

        const dimLevel =
            typeof options.dimLevel === 'number' && Number.isFinite(options.dimLevel)
                ? Math.min(1, Math.max(0, options.dimLevel))
                : 0

        let customImage

        if (isPreuploadedWallpaper(image)) {
            customImage = {
                directPath: image.directPath,
                mediaKey: image.mediaKey,
                fileEncSha256: image.fileEncSha256,
                fileSha256: image.fileSha256,
                dimLevel: image.dimLevel ?? dimLevel
            }
        } else {
            const media =
                Buffer.isBuffer(image) || (typeof image === 'object' && ('url' in image || 'stream' in image))
                    ? image
                    : null
            if (!media) {
                throw new Rift('INVALID_ARGUMENT', 'setChatWallpaper: image must be a Buffer, { url }, { stream }, or pre-uploaded media', {
                    operation: 'setChatWallpaper',
                    field: 'image'
                })
            }

            const { mediaKey, encFilePath, fileSha256, fileEncSha256 } = await encryptedStream(
                media,
                'chat-wallpaper-image',
                { logger, opts: config.options }
            )

            let directPath
            try {
                const uploaded = await waUploadToServer(encFilePath, {
                    mediaType: 'chat-wallpaper-image',
                    fileEncSha256B64: fileEncSha256.toString('base64'),
                    timeoutMs: options.mediaUploadTimeoutMs
                })
                directPath = uploaded.directPath
            } finally {
                await fs.unlink(encFilePath).catch(() => {})
            }

            if (!directPath) {
                throw new Rift('MEDIA_UPLOAD_FAILED', 'setChatWallpaper: upload returned no directPath', {
                    operation: 'setChatWallpaper'
                })
            }

            customImage = { directPath, mediaKey, fileEncSha256, fileSha256, dimLevel }
        }

        const id = await relayTheme(jid, { customImage }, options)
        ev.emit('chat-theme.update', {
            jid,
            kind: 'wallpaper',
            dimLevel: customImage.dimLevel,
            directPath: customImage.directPath,
            id
        })
        return id
    }

    /**
     * Apply the same theme/wallpaper/clear operation to many chats.
     * Neo-only helper — toxic has no batch path.
     *
     * @param {string[]} jids
     * @param {{ kind: 'preset'|'solid'|'wallpaper'|'clear', theme?: string, color?: object, image?: any, options?: object }} spec
     */
    const applyChatThemeBatch = async (jids, spec) => {
        if (!Array.isArray(jids) || jids.length === 0) {
            throw new Rift('INVALID_ARGUMENT', 'applyChatThemeBatch: jids must be a non-empty array', {
                operation: 'applyChatThemeBatch',
                field: 'jids'
            })
        }
        if (!spec || typeof spec !== 'object' || !spec.kind) {
            throw new Rift('INVALID_ARGUMENT', 'applyChatThemeBatch: spec.kind is required (preset|solid|wallpaper|clear)', {
                operation: 'applyChatThemeBatch',
                field: 'spec.kind'
            })
        }

        const delayMs =
            typeof spec.options?.delayMs === 'number' && spec.options.delayMs >= 0 ? spec.options.delayMs : 500
        const results = []

        for (let i = 0; i < jids.length; i++) {
            const jid = jids[i]
            try {
                let id
                switch (spec.kind) {
                    case 'preset':
                        id = await setChatTheme(jid, spec.theme, spec.options)
                        break
                    case 'solid':
                        id = await setChatThemeColor(jid, spec.color || {}, spec.options)
                        break
                    case 'wallpaper':
                        id = await setChatWallpaper(jid, spec.image, spec.options)
                        break
                    case 'clear':
                        id = await clearChatTheme(jid, spec.options)
                        break
                    default:
                        throw new Rift('INVALID_ARGUMENT', `applyChatThemeBatch: unknown kind "${spec.kind}"`, {
                            operation: 'applyChatThemeBatch',
                            field: 'spec.kind'
                        })
                }
                results.push({ jid, ok: true, id })
            } catch (error) {
                results.push({ jid, ok: false, error })
                logger?.warn?.({ err: error, jid }, 'applyChatThemeBatch: one chat failed')
            }
            if (i < jids.length - 1 && delayMs > 0) {
                await new Promise((r) => setTimeout(r, delayMs))
            }
        }
        return results
    }

    return {
        ...sock,
        setChatTheme,
        setChatThemeColor,
        clearChatTheme,
        setChatWallpaper,
        applyChatThemeBatch,
        /** Re-export preset list on the socket for convenience. */
        CHAT_THEMES
    }
}
