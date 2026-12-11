// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions: compile-only consumer check (`npm run test:types`).
// Nothing here runs; it proves the public types accept the documented usage.
import makeWASocket, {
    Rich,
    startPairing,
    isPairingActive,
    normalizePhoneNumber,
    type PairingResult,
    AIRich,
    getCarouselCardsWithoutMedia,
    getInteractiveBizType,
    BUILDER_VERSION,
    Button,
    ButtonV2,
    Carousel,
    createAdReply,
    createExternalAdReply,
    createMediaEngine,
    createMediaEngineFromSocket,
    createOutboundSendScheduler,
    createSocketHealthMonitor,
    formatInspection,
    buildAdvancedMessage,
    registerPlugin,
    definePlugin,
    parseAdvancedMessage,
    inspectMessage,
    createFlowReplyRouter,
    createAuthCipher,
    useMultiFileAuthState,
    generateAuthKey,
    AuthDecryptError,
    normalizeMessageAliases,
    isKeptInChat,
    parseFlowReply,
    parseKeepInChat,
    parsePaymentMessage,
    type FlowReply,
    type ParsedPaymentMessage,
    DisconnectReason,
    extractVideoThumb,
    getImageProcessingLibraryName,
    IMAGE_PROCESSING_LIBRARIES,
    makeInMemoryStore,
    makeStickerPack,
    prepareStickerPackMessage,
    isWebP,
    isAnimatedWebP,
    proto,
    runFFmpeg,
    setImageProcessingLibrary,
    toNativeFlowButtons,
    useSingleFileAuthState,
    useSqliteAuthState,
    type AnyMessageContent,
    type InteractiveButton,
    type MediaEngineEvent,
    type SocketHealthSnapshot,
    type OutboundSendScheduler,
    type OutboundSchedulerEvent,
    type MessageInspection,
    type AdvancedMessageSpec,
    type BaileysPlugin,
    type PluginInfo,
    type WAMessage,
    type WASocket
} from '../../src/index.js'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
const assertType = <T extends true>(_: T) => _

export async function main(): Promise<void> {
    // ---- auth states ----
    const sqlite = await useSqliteAuthState('./session.db', { sessionId: 'bot-1', migrateFrom: './auth' })
    const sessions: string[] = sqlite.listSessions()
    sqlite.saveCreds()
    await useSqliteAuthState({ dbPath: './other.db' })

    const single = await useSingleFileAuthState('./session.json', { flushDelayMs: 1000 })
    await single.flush()

    // ---- store ----
    const store = makeInMemoryStore({ maxMessagesPerChat: 200, storeHistory: false })

    const sock: WASocket = makeWASocket({
        auth: sqlite.state,
        getMessage: store.getMessage
    })
    const jid = '212600000000@s.whatsapp.net'
    const identity = await sock.resolveIdentity(jid)
    const identityPhone: string | undefined = identity.phoneNumber
    const identityLid: string | undefined = identity.lid
    const identityMention: string | undefined = identity.mention
    const identityUsername: string | undefined = identity.username
    const identityResolved: boolean = identity.resolved
    const identityContact: boolean | undefined = identity.isContact
    const usernameResult = await sock.findUserByUsername('neo_user')
    const usernameRows = await sock.fetchContactUsernames(jid)
    const resolvedUsername = await sock.resolveIdentity('@neo_user')
    const usernameJid: string | undefined = usernameResult?.jid
    const usernameValue: string | null | undefined = usernameRows[0]?.username
    const usernameSource: 'username' | 'input' | 'contact' | 'mention' | 'quoted' | 'message-author' = resolvedUsername.source
    await sock.findUserId(identity)
    void [identityPhone, identityLid, identityMention, identityUsername, identityResolved, usernameJid, usernameValue, usernameSource, identityContact]
    sock.ev.on('creds.update', sqlite.saveCreds)
    sock.ev.on('connection.update', ({ lastDisconnect }) => {
        const code = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode
        if (code === DisconnectReason.loggedOut) sqlite.clear()
    })
    store.bind(sock.ev)

    const recent: WAMessage[] = await store.loadMessages(jid, 20)
    const older = await store.loadMessages(jid, 20, { before: recent[0]?.key })
    const content: proto.IMessage | undefined = await store.getMessage({ remoteJid: jid, id: 'ABC' })
    const { chats, contacts, groups, messages } = store.stats()
    const total: number = chats + contacts + groups + messages + older.length + sessions.length
    store.writeToFile('./store.json')

    // ---- sendMessage with Baileys-Neo options ----
    const sent: WAMessage | undefined = await sock.sendMessage(jid, { text: 'The ending is...', spoiler: true })
    await sock.sendMessage('1203630@g.us', { image: { url: './poster.jpg' }, caption: 'Tonight', groupStatus: true })
    await sock.sendMessage(jid, { image: { url: './secret.jpg' }, viewOnceV2: true })
    await sock.sendMessage(jid, { sticker: { url: './sticker.webp' }, isLottie: true })
    await sock.sendMessage(jid, { text: 'Answer from NEO AI', ai: true, secureMetaServiceLabel: true }, { quoted: sent })

    const buttons: InteractiveButton[] = [
        { text: 'Menu', id: '.menu', icon: 'document' },
        { text: 'Website', url: 'https://example.com', icon: 'promotion' },
        { text: 'Copy code', copy: 'NEO-2026' },
        { text: 'Call', call: '+212600000000' },
        { text: 'Commands', sections: [{ title: 'Main', rows: [{ title: 'Ping', id: '.ping' }] }], icon: 'review' },
        { name: 'quick_reply', buttonParamsJson: { display_text: 'Raw', id: '.raw' } }
    ]
    toNativeFlowButtons(buttons)
    await sock.sendMessage(jid, { text: 'Pick one', footer: 'by NABIL', interactiveButtons: buttons, interactiveAsTemplate: true, templateId: 'menu' })

    await sock.sendMessage(jid, {
        interactiveMessage: {
            title: 'Welcome!',
            footer: 'Powered by Baileys-Neo',
            header: 'Choose an option',
            image: { url: 'https://example.com/banner.jpg' },
            buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Menu', id: '.menu' }) }]
        }
    })
    await sock.sendMessage(jid, {
        interactiveMessage: {
            body: { text: 'Our products' },
            carouselMessage: {
                cards: [{ body: { text: 'A' }, header: { title: 'A', imageMessage: 'https://example.com/a.jpg' } }]
            }
        }
    })
    await sock.sendMessage(jid, { albumMessage: [{ image: { url: './1.jpg' }, caption: '1' }, { video: { url: './v.mp4' } }] })
    await sock.sendMessage(jid, { eventMessage: { name: 'Meetup', startTime: Date.now() + 86_400_000 } })
    await sock.sendMessage(jid, { pollResultMessage: { name: 'Lang?', pollVotes: [{ optionName: 'JS', optionVoteCount: 42 }] } })
    await sock.sendMessage(jid, { requestPaymentMessage: { amount: 50_000, currency: 'MAD', note: 'Order #123' } })
    await sock.sendMessage(jid, {
        text: 'Promo',
        contextInfo: { externalAdReply: createExternalAdReply({ title: '50% off', sourceUrl: 'https://example.com' }) }
    })
    const generic: AnyMessageContent = { text: 'typed as AnyMessageContent', viewOnceV2Extension: false }
    await sock.sendMessage(jid, generic)

    // group status resolves to the message id; an array of chats posts a status that mentions them
    const storyId: string = await sock.sendMessage('1203630@g.us', { groupStatusMessage: { text: 'Group status update!' } })
    const status: WAMessage = await sock.sendMessage([jid, '1203630@g.us'], { text: 'New update!' }, { delayMs: 1500 })
    await sock.sendStatusMentions({ text: 'Hello Status!', backgroundColor: '#FF5733', font: 1 }, [jid], { delayMs: 0 })
    await sock.messageBuilders.sendStatusWhatsApp({ image: { url: './photo.jpg' }, caption: 'My story' }, [jid])

    // AI rich responses
    const table = await sock.sendTable(jid, 'Prices', ['Item', 'Price'], [['Tea', 5]], sent, { footer: 'MAD' })
    await sock.sendCodeBlock(jid, 'console.log("hi")', undefined, { language: 'javascript' })
    await sock.sendLink(jid, 'Docs', ['https://example.com', { url: 'https://neo.dev', displayName: 'NEO' }])
    const captured = sock.captureUnifiedResponse(table.message)
    if (captured) await sock.sendUnifiedResponse(jid, sent, captured)
    await sock.newsletterFetchAllSubscribe()

    // ---- builders ----
    const builderVersion: '4.5' = BUILDER_VERSION
    const card = await new Button(sock)
        .setTitle('Welcome')
        .setSubtitle('Choose an option')
        .setBody('Pick one below')
        .setFooter('Baileys-Neo')
        .setImage('https://example.com/banner.jpg')
        .addReply('Menu', '.menu', { icon: 'document' })
        .addUrl('Website', 'https://example.com')
        .addCopy('Copy Code', 'NEO2026')
        .toCard()
    const menu: WAMessage = await new Button(sock)
        .setBody('Bot Menu')
        .addSelection('Menu')
        .makeSection('Games')
        .makeRow('', 'Quiz', 'Trivia game', '.quiz')
        .send(jid)
    await new ButtonV2(sock).setBody('Agree?').addButton('Yes', '.yes').addButton('No', '.no').send(jid, { quoted: menu })
    const carousel = new Carousel(sock).setBody('Our Products').addCard([card, card])
    const carouselMsg: WAMessage = carousel.build(jid)
    await carousel.send(carouselMsg.key.remoteJid ?? jid)
    const richId: string = await new AIRich(sock)
        .addText('Hello [link](https://example.com)')
        .addCode('console.log("hi")', 'javascript')
        .addTable([['Name', 'Value'], ['A', '1']])
        .addSuggest(['Follow up A', 'Follow up B'])
        .addSection(AIRich.newLayout('Single', { text: 'tip', __typename: 'GenAIMetadataTextPrimitive' }))
        .setFooter('Powered by Baileys-Neo')
        .send(jid, { quoted: sent })

    // ---- media helpers ----
    setImageProcessingLibrary('@napi-rs/image')
    setImageProcessingLibrary(null)
    const library = await getImageProcessingLibraryName()
    const known: readonly string[] = IMAGE_PROCESSING_LIBRARIES
    const controller = new AbortController()
    const mp3: Buffer = await runFFmpeg(['-i', 'pipe:0', '-vn', '-f', 'mp3', 'pipe:1'], {
        input: Buffer.alloc(0),
        timeoutMs: 60_000,
        signal: controller.signal
    })
    const thumb: Buffer = await extractVideoThumb('./clip.mp4', '1.5', { width: 320 })

    // ---- ads and sticker packs ----
    const ad = createAdReply({ advertiserName: 'NEO', caption: 'Try it' })
    const pack = makeStickerPack({ name: 'NEO pack', stickers: [Buffer.alloc(1), { sticker: { url: './s.webp' }, emojis: ['🔥'] }] })

    assertType<Equal<typeof storyId, string>>(true)
    console.log(total, content, status, richId, builderVersion, library, known, mp3, thumb, ad.advertiserName, pack.stickerPack.cover)
}

// @ts-expect-error: an unknown image library name is rejected
setImageProcessingLibrary('imagemagick')
// @ts-expect-error: the in-memory store rejects a non-numeric message limit
makeInMemoryStore({ maxMessagesPerChat: '10' })

// Library fixes (v2.6.1): proto-shaped interactive, payment proto names, sticker packs
async function libraryFixes(sock: ReturnType<typeof makeWASocket>, jid: string) {
    await sock.sendMessage(jid, {
        interactiveMessage: {
            header: { title: 'Promo', hasMediaAttachment: false },
            body: { text: 'Click below' },
            nativeFlowMessage: { buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'View', id: '.view' }) }] }
        }
    })
    await sock.sendMessage(jid, { requestPaymentMessage: { amount1000: 50000, currencyCodeIso4217: 'USD', requestFrom: jid } })
    await sock.sendMessage(jid, makeStickerPack({ name: 'NEO', stickers: [Buffer.alloc(1)] }))
    const { stickerPackMessage } = await prepareStickerPackMessage({ name: 'x', publisher: '', description: '', stickers: [], cover: Buffer.alloc(1) }, { upload: async () => ({ mediaUrl: '', directPath: '' }) })
    const animated: boolean = isAnimatedWebP(Buffer.alloc(1)) && isWebP(Buffer.alloc(1))
    return [stickerPackMessage, animated]
}
void libraryFixes

// Unified Media Engine (v2.7.0)
async function unifiedMedia(sock: ReturnType<typeof makeWASocket>, jid: string, received: WAMessage) {
    const media = createMediaEngineFromSocket(sock, {
        concurrency: 3,
        limits: { video: 64 * 1024 * 1024 },
        onEvent: (event: MediaEngineEvent) => void event.durationMs
    })
    const image: proto.Message = await media.prepare({ type: 'image', source: { url: './photo.jpg' }, caption: 'hi' }, { jid })
    const album = await media.prepareAlbum([{ image: { url: './a.jpg' } }, { video: { url: './b.mp4' } }])
    const imageCount: number = album.albumMessage.expectedImageCount
    const buffer: Buffer = await media.download(received)
    const stream = await media.download(received, { as: 'stream' })
    const channelCopy: proto.Message = await media.rehost(received, { jid: '1203@newsletter', overrides: { caption: 'x' } })
    await media.sendAlbum(jid, [{ image: Buffer.alloc(1) }, { image: Buffer.alloc(1) }])
    const plain = createMediaEngine({ upload: sock.waUploadToServer })
    // @ts-expect-error: limits only accept known media types
    createMediaEngine({ upload: sock.waUploadToServer, limits: { gif: 1 } })
    return [image, imageCount, buffer, stream, channelCopy, plain]
}
void unifiedMedia

// Socket Health Monitor (v2.8.0)
function socketHealth(sock: ReturnType<typeof makeWASocket>) {
    const health = createSocketHealthMonitor(sock, { pingIntervalMs: 15_000, transportStallMs: 60_000, eventStallMs: 10 * 60_000 })
    health
        .on('status', ({ status, previous }) => void `${previous} -> ${status}`)
        .on('issue', issue => void issue.severity)
        .on('latency', ({ latencyMs, avgMs }) => void [latencyMs, avgMs])
        .on('disconnect', ({ reason, connectedForMs }) => void [reason, connectedForMs])
    const snapshot: SocketHealthSnapshot = health.snapshot()
    const healthy: boolean = health.isHealthy() && snapshot.status === 'healthy'
    const latency: Promise<number> = health.ping()
    // @ts-expect-error: unknown monitor events are rejected
    health.on('flapping', () => {})
    // @ts-expect-error: options are typed
    createSocketHealthMonitor(sock, { pingIntervalMs: '15s' })
    health.stop()
    return [healthy, latency]
}
void socketHealth

// Outbound Message Scheduler (unreleased)
function outboundScheduler(sock: ReturnType<typeof makeWASocket>, jid: string, content: AnyMessageContent) {
    const scheduler: OutboundSendScheduler = createOutboundSendScheduler(sock, {
        maxConcurrent: 3,
        minIntervalMs: 25,
        maxQueueSize: 300,
        onEvent: (event: OutboundSchedulerEvent) => void event.queueSize
    })
    const sent: Promise<WAMessage | undefined> = scheduler.send(jid, content)
    scheduler.configure({ maxConcurrent: 4 })
    scheduler.pause().resume()
    const snapshot = scheduler.snapshot()
    return [sent, snapshot, scheduler.drain(), scheduler.close({ drain: true })]
}
void outboundScheduler

// Advanced Message Inspector (v2.9.0)
function messageInspector(sock: ReturnType<typeof makeWASocket>) {
    sock.ev.on('messages.upsert', async ({ messages }) => {
        for (const msg of messages) {
            const report: MessageInspection = inspectMessage(msg, { raw: true })
            const lid: string | undefined = report.sender?.lid
            const buttonNames = report.nativeFlow && 'buttons' in report.nativeFlow ? report.nativeFlow.buttons?.map(b => b.name) : []
            const size: number | undefined = report.media?.fileLength
            const sections: number | undefined = report.unifiedResponse?.unified?.sectionCount
            if (report.category === 'interactive-response') void report.response?.selectedId
            await sock.sendMessage(msg.key.remoteJid!, { text: formatInspection(report) })
            void [lid, buttonNames, size, sections]
        }
    })
    // @ts-expect-error: options are typed
    inspectMessage({ conversation: 'x' }, { raw: 'yes' })
}
void messageInspector

// Message Compatibility Layer (v2.10.0)
async function messageCompat(sock: ReturnType<typeof makeWASocket>, quoted: WAMessage) {
    const sent = await sock.sendAdvancedMessage('1@s.whatsapp.net', {
        type: 'interactive',
        title: 'NEO BOT',
        body: 'Choose an option',
        buttons: [{ text: 'Menu', id: '.menu' }, { text: 'Site', url: 'https://example.com' }]
    }, { quoted })
    void sent?.key.id
    const list: AdvancedMessageSpec = { type: 'list', body: 'Pick', buttonText: 'Open', sections: [{ title: 'Main', rows: [{ id: '.ping', title: 'Ping' }] }] }
    await sock.sendAdvancedMessage('1@s.whatsapp.net', list)
    await sock.sendAdvancedMessage('1@s.whatsapp.net', { type: 'poll', name: 'Lunch?', options: ['Tacos', 'Sushi'] })
    await sock.sendAdvancedMessage('1@s.whatsapp.net', { type: 'table', title: 'Scores', headers: ['Name'], rows: [['NEO']] })
    sock.messageCompat.registerType('greeting', (spec, { fail }) => (spec.name ? { text: `Welcome ${spec.name}` } : fail('name required')))
    await sock.sendAdvancedMessage('1@s.whatsapp.net', { type: 'greeting', name: 'Nabil' })
    // @ts-expect-error: poll options must be an array of strings
    await sock.sendAdvancedMessage('1@s.whatsapp.net', { type: 'poll', name: 'Q', options: 'a' })
    // @ts-expect-error: unknown types are rejected unless declared in AdvancedCustomTypes
    await sock.sendAdvancedMessage('1@s.whatsapp.net', { type: 'hologram' })
    const plan = buildAdvancedMessage({ type: 'carousel', cards: [{ title: 'A', buttons: [{ text: 'Go', id: 'a' }] }] })
    if (plan.kind === 'content') void plan.content
    const parsed = parseAdvancedMessage(quoted)
    if (parsed.type === 'reply') void parsed.id
    if (parsed.type === 'interactive') void parsed.buttons
}
void messageCompat

declare module '../../src/Utils/message-compat.js' {
    interface AdvancedCustomTypes {
        greeting: { name: string }
    }
}

// Plugin Architecture (v2.11.0)
registerPlugin({
    name: 'neo-extension',
    initialize(sock, ctx) {
        ctx.on('messages.upsert', ({ messages }) => { void messages[0]?.key })
        ctx.setInterval(() => ctx.logger.info('tick'), 60_000)
        ctx.expose({ hello: () => 'world' })
        void sock.sendMessage
    },
    onDisconnect(ctx, { error }) { void error?.message }
})
const counter: BaileysPlugin = definePlugin({
    name: '@neo/counter',
    dependencies: ['neo-extension'],
    initialize(_sock, ctx) {
        const base = ctx.use<{ hello: () => string }>('neo-extension')
        ctx.expose({ greet: () => base.hello() })
    }
})
async function plugins(sock: ReturnType<typeof makeWASocket>) {
    const infos: PluginInfo[] = await sock.plugins.ready
    void infos[0]?.status
    const info = await sock.plugins.use(counter)
    if (info.status === 'failed') void info.failure
    sock.plugins.api<{ greet: () => string }>('@neo/counter')?.greet()
    await sock.plugins.remove('@neo/counter')
    // @ts-expect-error: initialize is required
    registerPlugin({ name: 'empty' })
}
void plugins
void makeWASocket({ auth: {} as any, plugins: [counter], globalPlugins: false })

// Keep in Chat, Payment Invitation, Invoice and Flow Reply Helpers (NABIL)
async function commerceAndReplies(sock: ReturnType<typeof makeWASocket>, msg: WAMessage) {
    await sock.sendMessage('x@s.whatsapp.net', { keepInChat: msg.key })
    await sock.sendMessage('x@s.whatsapp.net', { keepInChat: msg.key, undo: true })
    await sock.sendMessage('x@s.whatsapp.net', { paymentInvite: { service: 'UPI', expiry: 86400 } })
    await sock.sendMessage('x@s.whatsapp.net', { invoice: { note: 'Order #1', token: 'INV-1', attachment: Buffer.from(''), attachmentType: 'pdf' } })
    await sock.sendMessage('x@s.whatsapp.net', { flowReply: { name: 'quick_reply', id: '.menu', text: 'Menu' } })
    const reply: FlowReply | undefined = parseFlowReply(msg)
    void reply?.flow?.fields
    const kept: boolean = isKeptInChat(msg)
    const payment: ParsedPaymentMessage | undefined = parsePaymentMessage(msg.message)
    void kept; void payment; void parseKeepInChat(msg.message)?.kept
    await createFlowReplyRouter().on(/^buy:/, r => r.id).onFlow('signup', r => r.flow).handle(msg)
    // @ts-expect-error: unknown payment service
    await sock.sendMessage('x@s.whatsapp.net', { paymentInvite: { service: 'PAYPAL' } })
}
void commerceAndReplies

// Encrypted auth states, plugin permissions and fork aliases (NABIL)
async function securityAndAliases(sock: ReturnType<typeof makeWASocket>, msg: WAMessage) {
    const key: string = generateAuthKey()
    await useMultiFileAuthState('./s', { encryptionKey: key, requireEncryption: true })
    const cipher = createAuthCipher(Buffer.alloc(32))
    void cipher.decrypt(cipher.encrypt('{}', 'ctx'), 'ctx')
    try { void 0 } catch (e) { if (e instanceof AuthDecryptError) void e.context }
    void makeWASocket({ auth: {} as any, pluginPolicy: { allow: ['a'], permissions: ['transport'] } })
    registerPlugin({ name: 'raw', permissions: ['transport'], initialize(_s, ctx) { void ctx.permissions } })
    await sock.sendMessage('x@s.whatsapp.net', { keep: msg.key, type: 2 })
    await sock.sendMessage('x@s.whatsapp.net', { paymentInviteServiceType: 3 })
    await sock.sendMessage('x@s.whatsapp.net', { text: 'hi', ephemeral: true })
    const ids: { phoneNumber?: string; lid?: string } = await sock.findUserId('1@lid')
    void ids; void normalizeMessageAliases({ text: 'x' })
    // @ts-expect-error: unknown plugin permission
    registerPlugin({ name: 'bad', permissions: ['root'], initialize() {} })
}
void securityAndAliases

// interactive biz node type (carousels included)
const bizType: string | null = getInteractiveBizType({ interactiveMessage: { carouselMessage: { cards: [] } } });
void bizType;
const missingMedia: number[] = getCarouselCardsWithoutMedia([{ header: { imageMessage: {} } }]);
void missingMedia;

// Baileys-Neo errors are Rift errors: a stable code, retry advice, colored output
import { Rift } from '../../src/index.js';
import type { RiftCode, RiftJSON } from '../../src/index.js';
const decryptError: Rift = new AuthDecryptError('wrong key');
const decryptStatus: number = decryptError.statusCode;
const decryptBlock: string = decryptError.format({ colors: false, stack: true });
const dropped = Rift.disconnect(440, 'Stream Errored (conflict)');
void decryptStatus; void decryptBlock; void dropped;
// @ts-expect-error Boom's output is gone
void decryptError.output;
const decryptCode: RiftCode | string = decryptError.code;
void decryptCode;
const closed = Rift.from(new Error('x'), { jid: '1@s.whatsapp.net', sessionId: 'bot-1', disconnect: true });
const closedJson: RiftJSON = closed.toJSON();
const shouldRetry: boolean = closed.retryable && Rift.shouldReconnect(closed) && closed.is('CONNECTION_CLOSED', 'LOGGED_OUT');
void closedJson; void shouldRetry;
const loggedOut = new Rift('LOGGED_OUT', { jid: '1@s.whatsapp.net' });
const reason: string | undefined = loggedOut.disconnectReason;
void reason;
// v3: families, server codes, operation and field, safe HTTP answers, wrap, assert, fromJSON
import type { RiftResponse, RiftServerData } from '../../src/index.js';
const notFound: Rift<RiftServerData> = Rift.server({ attrs: { code: '404', text: 'item-not-found' } }, { operation: 'groupMetadata' });
const serverCode: number | undefined = notFound.data?.serverCode;
const where: [string | undefined, string | undefined, 'library' | undefined] = [notFound.operation, notFound.field, notFound.handledBy];
const response: RiftResponse = notFound.toResponse({ expose: false });
const retryHeader: string | undefined = response.headers['Retry-After'];
const wrapped: Rift = Rift.wrap(new Error('x'), 'MEDIA_UPLOAD_FAILED', { override: true });
const revived: Rift = Rift.fromJSON(wrapped.toJSON());
const family: boolean = Rift.isRift(revived, 'SERVER_ERROR') && notFound.is('SERVER_ERROR');
function needsText(value: unknown): string {
    Rift.assert(typeof value === 'string', 'INVALID_ARGUMENT', 'needsText: "value" must be a string');
    return value;
}
void serverCode; void where; void retryHeader; void family; void needsText;

// Baileys-Neo (NABIL): Phase 3.3, precise types: no `any` in the results, and each socket layer
// builds on the one below it
import type { BinaryNode } from '../../src/index.js';
import type { makeSocket } from '../../src/Socket/socket.js';
import type { makeChatsSocket } from '../../src/Socket/chats.js';
import type { makeCommunitiesSocket } from '../../src/Socket/communities.js';
async function preciseTypes(sock: WASocket, msg: WAMessage) {
    const reply = await sock.query({ tag: 'iq', attrs: {} })
    assertType<Equal<typeof reply, BinaryNode>>(true)
    const loose = await sock.query<{ attrs: Record<string, string> }>({ tag: 'iq', attrs: {} })
    void loose.attrs
    assertType<Equal<Awaited<ReturnType<WASocket['groupAcceptInviteV4']>>, string>>(true)
    assertType<Equal<Awaited<ReturnType<WASocket['onWhatsApp']>>, { jid: string; exists: boolean }[]>>(true)
    assertType<Equal<Awaited<ReturnType<WASocket['issuePrivacyTokens']>>, BinaryNode>>(true)
    assertType<Equal<WAMessage['messageStubParameters'], string[] | null | undefined>>(true)
    const table = await sock.sendTable('x@s.whatsapp.net', 'T', ['a'], [['1']])
    const tableId: string = table.messageId
    const sent: WAMessage = table
    void tableId; void sent; void msg
    const prepared: WAMessage = await sock.sendPreparedMessage('x@s.whatsapp.net', { conversation: 'hi' })
    void prepared
    // every layer has the members of the layer below it, with the same types
    assertType<ReturnType<typeof makeSocket> extends Pick<ReturnType<typeof makeChatsSocket>, keyof ReturnType<typeof makeSocket>> ? true : false>(true)
    const communities = {} as ReturnType<typeof makeCommunitiesSocket>
    const base: Omit<ReturnType<typeof makeSocket>, 'user'> = communities
    void base
}
void preciseTypes

// Baileys-Neo (NABIL): Rich builds, sendMessage sends (Phase 3.8)
async function richTypes(sock: WASocket, jid: string, quoted: WAMessage) {
    await sock.sendMessage(jid, Rich.text('Salam', { mentions: [jid] }))
    await sock.sendMessage(jid, Rich.image(Buffer.from(''), { caption: 'Image', viewOnce: true }))
    await sock.sendMessage(jid, Rich.document('./file.pdf', { fileName: 'file.pdf', mimetype: 'application/pdf' }))
    await sock.sendMessage(jid, Rich.buttons('Choose', [{ id: 'yes', text: 'Yes' }, { text: 'Site', url: 'https://example.com' }], { footer: 'Neo' }))
    await sock.sendMessage(jid, Rich.list('Pick', 'Open', [{ title: 'S', rows: [{ id: '.a', title: 'A' }] }]))
    await sock.sendMessage(jid, Rich.carousel([{ title: 'Card', body: 'One', buttons: [{ text: 'Pick', id: '.pick' }] }]))
    await sock.sendMessage(jid, Rich.ai.table('Plans', ['Plan', 'Price'], [['Pro', '9']]), { quoted })
    await sock.sendMessage(jid, Rich.pin(quoted.key, { time: 604800 }))
    // @ts-expect-error the table rows are arrays
    Rich.ai.table('Plans', ['Plan'], 'rows')
}
void richTypes

// Baileys-Neo (NABIL): startPairing on a socket or a factory
async function pairingTypes(sock: WASocket, auth: Parameters<typeof makeWASocket>[0]['auth']) {
    const controller = new AbortController()
    const byCode: PairingResult = await startPairing(sock, { phoneNumber: '+212 600 000 000', signal: controller.signal, onCode: (code, info) => console.log(code, info.phoneNumber) })
    const open: boolean = byCode.open
    const jid: string | undefined = byCode.jid
    const byQr = await startPairing(() => makeWASocket({ auth, autoConnect: false }), { method: 'qr', onQr: async (qr, { count }) => console.log(qr, count), timeoutMs: 120_000 })
    await byQr.socket.sendMessage(byQr.jid ?? '', { text: 'paired' })
    const digits: string | undefined = normalizePhoneNumber('+212 600 000 000')
    const active: boolean = isPairingActive(sock) || isPairingActive('212600000000')
    // @ts-expect-error method is 'code' or 'qr'
    await startPairing(sock, { method: 'sms' })
    void open, jid, digits, active
}
void pairingTypes
// Baileys-Neo (NABIL): history-sync chunk queue
import { makeHistoryChunkQueue, isRetryableHistoryError } from '../../src/index.js';
import type { HistoryChunkEvent, HistoryChunkQueueStats } from '../../src/index.js';
async function historyChunkQueueTypes(sock: WASocket) {
    const queue = makeHistoryChunkQueue<{ chunkOrder: number }>({ download: async () => ({ chunkOrder: 0 }), concurrency: 2, onEvent: (event: HistoryChunkEvent) => void event.status })
    const ticket = await queue.enqueue({ id: 'X', notification: { syncType: 3, chunkOrder: 0 }, apply: (data: { chunkOrder: number }, meta) => void (data.chunkOrder + meta.attempt) })
    const result = await ticket.done
    const status: 'applied' | 'duplicate' = result.status
    const stats: HistoryChunkQueueStats | undefined = sock.historySyncQueue?.getStats()
    sock.ev.on('messaging-history.chunk', (event) => void (event.error?.code, event.pending))
    makeWASocket({ auth: undefined as never, historySyncQueue: { background: true, maxQueued: 4 } })
    makeWASocket({ auth: undefined as never, historySyncQueue: false })
    makeWASocket({ auth: undefined as never, historySyncQueue: { maxOrderWaitMs: 0 } })
    const orderTimeouts: number | undefined = stats?.orderTimeouts
    queue.stop('done', { finishInFlight: true })
    return [status, stats, orderTimeouts, isRetryableHistoryError(new Error('x'))]
}
void historyChunkQueueTypes
