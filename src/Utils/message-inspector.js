// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Advanced Message Inspector.
 *
 * `inspectMessage(msg)` takes any received (or generated) message and returns a plain,
 * JSON-safe report of how it is built:
 *   - type and category of the real content, and every wrapper around it, with its path
 *   - sender identity: chat kind, sender, device, LID / PN pair and addressing mode
 *   - context info: quote, mentions, forwarding, ad reply, AI bot info, disappearing timer
 *   - interactive payloads: interactive, buttons, list, template, carousel and their replies
 *   - native flow buttons and responses, with their JSON params parsed
 *   - AI unified responses: decoded sections and primitive types
 *   - media metadata: mimetype, size, duration, dimensions, hashes, upload paths
 *   - protocol messages (revoke, edit, ...) with the edited content inspected too
 *
 * `formatInspection(report)` renders the report as readable text, e.g. for a `.protocol` command.
 */
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import { isJidBroadcast, isJidBot, isJidGroup, isJidMetaAI, isJidNewsletter, isJidStatusBroadcast, isLidUser, isPnUser, isHostedLidUser, isHostedPnUser, jidDecode } from '../WABinary/index.js';
import { getDevice } from './messages.js';

/** Wrappers that hold another message in `.message`, outermost first when nested. */
export const MESSAGE_WRAPPERS = Object.freeze([
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
    'editedMessage',
    'deviceSentMessage',
    'botForwardedMessage',
    'botInvokeMessage',
    'botTaskMessage',
    'botGroupParticipantMessage',
    'associatedChildMessage',
    'groupStatusMessage',
    'groupStatusMessageV2',
    'groupStatusMentionMessage',
    'groupMentionedMessage',
    'statusMentionMessage',
    'statusAddYours',
    'limitSharingMessage',
    'newsletterScheduledMessage',
    'questionMessage',
    'questionReplyMessage',
    'pollCreationMessageV4',
    'pollCreationOptionImageMessage',
    'audioStickerMessage',
    'lottieStickerMessage',
    'spoilerMessage'
]);

const MEDIA_TYPES = new Set(['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage', 'ptvMessage']);
const INTERACTIVE_TYPES = new Set(['interactiveMessage', 'buttonsMessage', 'listMessage', 'templateMessage', 'carouselMessage']);
const RESPONSE_TYPES = new Set(['interactiveResponseMessage', 'buttonsResponseMessage', 'listResponseMessage', 'templateButtonReplyMessage']);
const IGNORED_KEYS = new Set(['messageContextInfo', 'senderKeyDistributionMessage']);

const CATEGORY_BY_TYPE = {
    conversation: 'text',
    extendedTextMessage: 'text',
    reactionMessage: 'reaction',
    protocolMessage: 'protocol',
    pollCreationMessage: 'poll',
    pollCreationMessageV2: 'poll',
    pollCreationMessageV3: 'poll',
    pollUpdateMessage: 'poll',
    pollResultSnapshotMessage: 'poll',
    richResponseMessage: 'ai-rich',
    locationMessage: 'location',
    liveLocationMessage: 'location',
    contactMessage: 'contact',
    contactsArrayMessage: 'contact',
    eventMessage: 'event',
    albumMessage: 'album',
    stickerPackMessage: 'sticker-pack',
    productMessage: 'commerce',
    orderMessage: 'commerce',
    requestPaymentMessage: 'payment',
    sendPaymentMessage: 'payment',
    paymentInviteMessage: 'payment',
    invoiceMessage: 'payment',
    keepInChatMessage: 'protocol',
    pinInChatMessage: 'protocol',
    newsletterAdminInviteMessage: 'newsletter',
    groupInviteMessage: 'group-invite',
    callLogMesssage: 'call',
    call: 'call'
};

// ---------- value helpers ----------

const isBytes = value => value instanceof Uint8Array;
const isLong = value => !!value && typeof value === 'object' && typeof value.toNumber === 'function' && 'low' in value && 'high' in value;
const toNumber = value => (isLong(value) ? value.toNumber() : typeof value === 'number' ? value : typeof value === 'string' && value !== '' && !isNaN(value) ? Number(value) : undefined);
const toHex = (bytes, max = 32) => (isBytes(bytes) && bytes.length ? Buffer.from(bytes).subarray(0, max).toString('hex') : undefined);
const toBase64 = bytes => (isBytes(bytes) && bytes.length ? Buffer.from(bytes).toString('base64') : undefined);
const nonEmpty = value => (typeof value === 'string' ? value !== '' : value !== undefined && value !== null);

/** Drop empty fields so a report only shows what the message actually carries. */
const clean = object => {
    const out = {};
    for (const [key, value] of Object.entries(object)) {
        if (value === undefined || value === null || value === '') continue;
        if (Array.isArray(value) && value.length === 0) continue;
        if (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) continue;
        out[key] = value;
    }
    return Object.keys(out).length ? out : undefined;
};

/** Own, set fields of a protobuf object (decoded messages carry empty repeated arrays). */
const setKeys = object => (object && typeof object === 'object'
    ? Object.keys(object).filter(key => {
        const value = object[key];
        if (value === undefined || value === null) return false;
        if (Array.isArray(value)) return value.length > 0;
        return true;
    })
    : []);

const parseJson = text => {
    if (typeof text !== 'string' || text === '') return undefined;
    try {
        return JSON.parse(text);
    }
    catch {
        return { invalidJson: text.length > 200 ? `${text.slice(0, 200)}…` : text };
    }
};

const enumName = (enumObject, value) => (value === undefined || value === null ? undefined : enumObject?.[value] ?? value);

/** Make any value JSON-safe: Longs become numbers, bytes become a short description. */
const toPlain = (value, depth = 0) => {
    if (depth > 8) return '[depth limit]';
    if (isLong(value)) return value.toNumber();
    if (isBytes(value)) return `<${value.length} bytes>`;
    if (Array.isArray(value)) return value.map(item => toPlain(item, depth + 1));
    if (value && typeof value === 'object') {
        const out = {};
        for (const key of setKeys(value)) out[key] = toPlain(value[key], depth + 1);
        return out;
    }
    return value;
};

// ---------- structure ----------

/** Content keys end in Message, MessageV2, MessageV3, ... (e.g. pollCreationMessageV3). */
const CONTENT_KEY = /Message(V\d+)?$/;
const contentTypeOf = node => setKeys(node).find(key => !IGNORED_KEYS.has(key) && (key === 'conversation' || key === 'call' || CONTENT_KEY.test(key)));

/** Peel every wrapper and return the inner content with the path that led to it. */
export const unwrapMessage = message => {
    const wrappers = [];
    let node = message;
    let path = 'message';
    for (let depth = 0; depth < 10 && node && typeof node === 'object'; depth++) {
        const wrapper = MESSAGE_WRAPPERS.find(name => node[name]?.message);
        if (!wrapper) break;
        path += `.${wrapper}.message`;
        wrappers.push({ name: wrapper, path });
        node = node[wrapper].message;
    }
    // AI rich responses arrive inside botForwardedMessage as richResponseMessage
    return { content: node, wrappers, path };
};

const categorize = (type, content) => {
    if (!type) return 'unknown';
    if (MEDIA_TYPES.has(type)) return 'media';
    if (INTERACTIVE_TYPES.has(type)) return 'interactive';
    if (RESPONSE_TYPES.has(type)) return 'interactive-response';
    if (type === 'extendedTextMessage' && content?.[type]?.matchedText) return 'text-link';
    return CATEGORY_BY_TYPE[type] ?? 'other';
};

// ---------- sender identity ----------

const chatKind = jid => {
    if (!jid) return undefined;
    if (isJidStatusBroadcast(jid)) return 'status';
    if (isJidGroup(jid)) return 'group';
    if (isJidNewsletter(jid)) return 'newsletter';
    if (isJidBroadcast(jid)) return 'broadcast';
    if (isJidMetaAI(jid) || isJidBot(jid)) return 'bot';
    if (isLidUser(jid) || isHostedLidUser(jid)) return 'user-lid';
    if (isPnUser(jid) || isHostedPnUser(jid)) return 'user-pn';
    return 'other';
};

const splitIdentity = (...jids) => {
    const result = {};
    for (const jid of jids) {
        if (!jid) continue;
        if ((isLidUser(jid) || isHostedLidUser(jid)) && !result.lid) result.lid = jid;
        else if ((isPnUser(jid) || isHostedPnUser(jid)) && !result.pn) result.pn = jid;
    }
    return result;
};

const inspectSender = msg => {
    const key = msg?.key;
    if (!key) return undefined;
    const isGroupLike = isJidGroup(key.remoteJid) || isJidStatusBroadcast(key.remoteJid) || isJidBroadcast(key.remoteJid);
    const sender = isGroupLike ? key.participant : key.remoteJid;
    const senderAlt = isGroupLike ? key.participantAlt : key.remoteJidAlt;
    const decoded = jidDecode(sender);
    const { lid, pn } = splitIdentity(sender, senderAlt, msg.participant);
    return clean({
        chat: key.remoteJid,
        chatType: chatKind(key.remoteJid),
        fromMe: !!key.fromMe,
        sender: key.fromMe ? 'me' : sender,
        senderType: chatKind(sender),
        senderAlt,
        lid,
        pn,
        addressingMode: key.addressingMode ?? (lid && !pn ? 'lid' : pn && !lid ? 'pn' : undefined),
        user: decoded?.user,
        deviceId: decoded?.device,
        device: key.id ? getDevice(key.id) : undefined,
        pushName: msg.pushName,
        verifiedBizName: msg.verifiedBizName,
        isBot: !!sender && (isJidMetaAI(sender) || isJidBot(sender)) ? true : undefined
    });
};

// ---------- context info ----------

const findContextInfo = (content, type) => {
    const inner = type ? content?.[type] : undefined;
    if (inner?.contextInfo) return inner.contextInfo;
    // interactive replies and some wrappers carry it one level down
    for (const nested of ['body', 'nativeFlowResponseMessage']) {
        if (inner?.[nested]?.contextInfo) return inner[nested].contextInfo;
    }
    return undefined;
};

const summarizeAdReply = ad => clean({
    title: ad?.title,
    body: ad?.body,
    sourceUrl: ad?.sourceUrl,
    mediaType: enumName(proto.ContextInfo?.ExternalAdReplyInfo?.MediaType, ad?.mediaType),
    showAdAttribution: ad?.showAdAttribution || undefined,
    renderLargerThumbnail: ad?.renderLargerThumbnail || undefined,
    hasThumbnail: isBytes(ad?.thumbnail) && ad.thumbnail.length ? true : nonEmpty(ad?.thumbnailUrl) ? true : undefined
});

export const inspectContextInfo = contextInfo => {
    if (!contextInfo) return undefined;
    const quotedType = contextInfo.quotedMessage ? contentTypeOf(unwrapMessage(contextInfo.quotedMessage).content) : undefined;
    return clean({
        quoted: clean({
            id: contextInfo.stanzaId,
            participant: contextInfo.participant,
            remoteJid: contextInfo.remoteJid,
            type: quotedType
        }),
        mentions: contextInfo.mentionedJid?.length ? [...contextInfo.mentionedJid] : undefined,
        groupMentions: contextInfo.groupMentions?.length ? contextInfo.groupMentions.map(g => clean({ jid: g.groupJid, subject: g.groupSubject })) : undefined,
        forwarded: contextInfo.isForwarded ? clean({ score: contextInfo.forwardingScore, origin: contextInfo.forwardOrigin }) : undefined,
        expiration: toNumber(contextInfo.expiration) || undefined,
        ephemeralSettingTimestamp: toNumber(contextInfo.ephemeralSettingTimestamp) || undefined,
        externalAdReply: summarizeAdReply(contextInfo.externalAdReply),
        forwardedNewsletter: clean({
            jid: contextInfo.forwardedNewsletterMessageInfo?.newsletterJid,
            name: contextInfo.forwardedNewsletterMessageInfo?.newsletterName,
            serverMessageId: contextInfo.forwardedNewsletterMessageInfo?.serverMessageId
        }),
        aiBot: clean({
            botJid: contextInfo.forwardedAiBotMessageInfo?.botJid,
            botName: contextInfo.forwardedAiBotMessageInfo?.botName
        }),
        businessOwner: contextInfo.businessMessageForwardInfo?.businessOwnerJid,
        isSpoiler: contextInfo.isSpoiler || undefined,
        fields: setKeys(contextInfo)
    });
};

const inspectMessageContextInfo = info => {
    if (!info) return undefined;
    return clean({
        hasMessageSecret: isBytes(info.messageSecret) && info.messageSecret.length ? true : undefined,
        association: info.messageAssociation ? clean({
            type: enumName(proto.MessageAssociation?.AssociationType, info.messageAssociation.associationType),
            parentId: info.messageAssociation.parentMessageKey?.id
        }) : undefined,
        botMetadata: info.botMetadata ? setKeys(info.botMetadata) : undefined,
        deviceListMetadataVersion: info.deviceListMetadataVersion || undefined,
        limitSharing: info.limitSharingV2 ? true : undefined,
        fields: setKeys(info)
    });
};

// ---------- interactive and native flow ----------

const inspectNativeFlowButtons = nativeFlow => {
    if (!nativeFlow) return undefined;
    return clean({
        version: nativeFlow.messageVersion || undefined,
        messageParams: parseJson(nativeFlow.messageParamsJson),
        buttons: (nativeFlow.buttons || []).map(button => clean({
            name: button.name,
            params: parseJson(button.buttonParamsJson)
        }))
    });
};

const headerMediaType = header => ['imageMessage', 'videoMessage', 'documentMessage', 'locationMessage', 'productMessage'].find(key => header?.[key]);

const inspectInteractiveMessage = interactive => clean({
    kind: interactive.carouselMessage ? 'carousel' : interactive.nativeFlowMessage ? 'native-flow' : interactive.shopStorefrontMessage ? 'shop' : interactive.collectionMessage ? 'collection' : 'interactive',
    header: clean({
        title: interactive.header?.title,
        subtitle: interactive.header?.subtitle,
        hasMediaAttachment: interactive.header?.hasMediaAttachment || undefined,
        mediaType: headerMediaType(interactive.header)
    }),
    body: interactive.body?.text,
    footer: interactive.footer?.text,
    cards: interactive.carouselMessage?.cards?.length
        ? interactive.carouselMessage.cards.map(card => inspectInteractiveMessage(card))
        : undefined
});

const inspectInteractive = (type, content) => {
    const node = content?.[type];
    if (!node) return undefined;
    switch (type) {
        case 'interactiveMessage':
            return inspectInteractiveMessage(node);
        case 'buttonsMessage':
            return clean({
                kind: 'buttons',
                header: enumName(proto.Message.ButtonsMessage?.HeaderType, node.headerType),
                body: node.contentText,
                footer: node.footerText,
                buttons: (node.buttons || []).map(button => clean({
                    id: button.buttonId,
                    text: button.buttonText?.displayText,
                    type: enumName(proto.Message.ButtonsMessage?.Button?.Type, button.type),
                    nativeFlow: button.nativeFlowInfo ? clean({ name: button.nativeFlowInfo.name, params: parseJson(button.nativeFlowInfo.paramsJson) }) : undefined
                }))
            });
        case 'listMessage':
            return clean({
                kind: 'list',
                title: node.title,
                body: node.description,
                footer: node.footerText,
                buttonText: node.buttonText,
                listType: enumName(proto.Message.ListMessage?.ListType, node.listType),
                sections: (node.sections || []).map(section => clean({
                    title: section.title,
                    rows: (section.rows || []).map(row => clean({ id: row.rowId, title: row.title, description: row.description }))
                }))
            });
        case 'templateMessage': {
            const template = node.hydratedTemplate || node.hydratedFourRowTemplate || node.fourRowTemplate;
            return clean({
                kind: 'template',
                body: template?.hydratedContentText ?? template?.content?.namespace,
                footer: template?.hydratedFooterText,
                buttons: (template?.hydratedButtons || []).map(button => clean({
                    quickReply: button.quickReplyButton ? clean({ id: button.quickReplyButton.id, text: button.quickReplyButton.displayText }) : undefined,
                    url: button.urlButton ? clean({ url: button.urlButton.url, text: button.urlButton.displayText }) : undefined,
                    call: button.callButton ? clean({ phone: button.callButton.phoneNumber, text: button.callButton.displayText }) : undefined
                }))
            });
        }
        default:
            return clean({ kind: type });
    }
};

const inspectResponse = (type, content) => {
    const node = content?.[type];
    if (!node) return undefined;
    switch (type) {
        case 'interactiveResponseMessage':
            return clean({
                kind: 'native-flow-response',
                body: node.body?.text,
                name: node.nativeFlowResponseMessage?.name,
                version: node.nativeFlowResponseMessage?.version || undefined,
                params: parseJson(node.nativeFlowResponseMessage?.paramsJson)
            });
        case 'buttonsResponseMessage':
            return clean({ kind: 'buttons-response', selectedId: node.selectedButtonId, selectedText: node.selectedDisplayText });
        case 'listResponseMessage':
            return clean({ kind: 'list-response', selectedId: node.singleSelectReply?.selectedRowId, title: node.title, description: node.description });
        case 'templateButtonReplyMessage':
            return clean({ kind: 'template-response', selectedId: node.selectedId, selectedText: node.selectedDisplayText, index: node.selectedIndex });
        default:
            return undefined;
    }
};

const nativeFlowOf = (type, content) => {
    const node = content?.[type];
    if (type === 'interactiveMessage') {
        if (node?.nativeFlowMessage) return inspectNativeFlowButtons(node.nativeFlowMessage);
        const cards = node?.carouselMessage?.cards?.filter(card => card.nativeFlowMessage);
        if (cards?.length) return clean({ cards: cards.map(card => inspectNativeFlowButtons(card.nativeFlowMessage)) });
    }
    if (type === 'interactiveResponseMessage') return inspectResponse(type, content);
    return undefined;
};

// ---------- AI unified response ----------

const describePrimitive = primitive => {
    if (!primitive || typeof primitive !== 'object') return undefined;
    const text = primitive.text ?? primitive.code ?? primitive.latex;
    return clean({
        type: primitive.__typename,
        text: typeof text === 'string' ? (text.length > 120 ? `${text.slice(0, 120)}…` : text) : undefined,
        rows: Array.isArray(primitive.rows) ? primitive.rows.length : undefined,
        items: Array.isArray(primitive.items) ? primitive.items.length : undefined
    });
};

/** Decode the base64 JSON carried by `richResponseMessage.unifiedResponse.data`. */
export const decodeUnifiedResponse = data => {
    if (!data) return undefined;
    let json;
    try {
        const text = typeof data === 'string' ? Buffer.from(data, 'base64').toString('utf8') : Buffer.from(data).toString('utf8');
        json = JSON.parse(text);
    }
    catch (error) {
        return { decodeError: error.message };
    }
    const sections = Array.isArray(json.sections) ? json.sections : [];
    return clean({
        responseId: json.response_id,
        sections: sections.map(section => {
            const viewModel = section?.view_model ?? section;
            const primitives = viewModel?.primitive ? [viewModel.primitive] : Array.isArray(viewModel?.primitives) ? viewModel.primitives : [];
            return clean({
                layout: viewModel?.__typename,
                primitives: primitives.map(describePrimitive).filter(Boolean)
            }) ?? {};
        }),
        sectionCount: sections.length,
        topLevelKeys: Object.keys(json)
    });
};

const inspectRich = content => {
    const rich = content?.richResponseMessage;
    if (!rich) return undefined;
    return clean({
        messageType: rich.messageType || undefined,
        submessages: (rich.submessages || []).map(sub => clean({
            type: enumName(proto.AIRichResponseSubMessageType, sub.messageType),
            fields: setKeys(sub).filter(key => key !== 'messageType')
        })),
        unified: rich.unifiedResponse?.data ? decodeUnifiedResponse(rich.unifiedResponse.data) : undefined
    });
};

// ---------- media ----------

export const inspectMedia = (type, content) => {
    if (!MEDIA_TYPES.has(type)) return undefined;
    const media = content[type];
    let host;
    try {
        host = media.url ? new URL(media.url).host : undefined;
    }
    catch {
        host = undefined;
    }
    return clean({
        type: type.replace('Message', ''),
        mimetype: media.mimetype,
        fileLength: toNumber(media.fileLength),
        fileName: media.fileName,
        caption: media.caption,
        seconds: media.seconds || undefined,
        width: media.width || undefined,
        height: media.height || undefined,
        pageCount: media.pageCount || undefined,
        ptt: media.ptt || undefined,
        gifPlayback: media.gifPlayback || undefined,
        isAnimated: media.isAnimated || undefined,
        isAvatar: media.isAvatar || undefined,
        isLottie: media.isLottie || undefined,
        viewOnce: media.viewOnce || undefined,
        hasThumbnail: (isBytes(media.jpegThumbnail) && media.jpegThumbnail.length) || media.thumbnailDirectPath ? true : undefined,
        hasWaveform: isBytes(media.waveform) && media.waveform.length ? true : undefined,
        directPath: media.directPath,
        host,
        mediaKeyTimestamp: toNumber(media.mediaKeyTimestamp) || undefined,
        fileSha256: toBase64(media.fileSha256),
        fileEncSha256: toBase64(media.fileEncSha256),
        hasMediaKey: isBytes(media.mediaKey) && media.mediaKey.length ? true : undefined
    });
};

// ---------- text and protocol ----------

const textOf = (type, content) => {
    const node = content?.[type];
    if (type === 'conversation') return content.conversation;
    return node?.text ?? node?.caption ?? node?.contentText ?? node?.body?.text ?? node?.description ?? node?.name ?? undefined;
};

const inspectProtocol = (content, options) => {
    const node = content?.protocolMessage;
    if (!node) return undefined;
    return clean({
        type: enumName(proto.Message.ProtocolMessage?.Type, node.type),
        targetId: node.key?.id,
        targetChat: node.key?.remoteJid,
        ephemeralExpiration: node.ephemeralExpiration || undefined,
        edited: node.editedMessage && options.depth < 2 ? summarizeNested(node.editedMessage, options) : undefined
    });
};

const summarizeNested = (message, options) => {
    const nested = inspectMessage({ message }, { ...options, depth: options.depth + 1, raw: false });
    return clean({ type: nested.type, category: nested.category, text: nested.text, wrappers: nested.wrappers.map(w => w.name) });
};

// ---------- public API ----------

/**
 * Inspect a received or generated message.
 *
 * @param {object} msg  a WAMessage ({ key, message, ... }) or a bare proto.IMessage
 * @param {object} [options]
 * @param {boolean} [options.raw=false]  include the JSON-safe raw content in the report
 */
export const inspectMessage = (msg, options = {}) => {
    if (!msg || typeof msg !== 'object') throw new Rift('INVALID_ARGUMENT', 'inspectMessage expects a message object', { operation: 'inspectMessage', field: 'message' });
    const opts = { raw: false, depth: 0, ...options };
    const isFull = 'key' in msg || 'message' in msg;
    const root = isFull ? msg.message : msg;
    const { content, wrappers, path } = unwrapMessage(root || {});
    const type = contentTypeOf(content);
    const report = {
        id: msg.key?.id,
        timestamp: toNumber(msg.messageTimestamp),
        type,
        category: categorize(type, content),
        path: type ? `${path}.${type}` : path,
        wrappers,
        text: textOf(type, content),
        sender: isFull ? inspectSender(msg) : undefined,
        contextInfo: inspectContextInfo(findContextInfo(content, type) ?? content?.richResponseMessage?.contextInfo),
        messageContextInfo: inspectMessageContextInfo(root?.messageContextInfo ?? content?.messageContextInfo),
        interactive: INTERACTIVE_TYPES.has(type) ? inspectInteractive(type, content) : undefined,
        response: RESPONSE_TYPES.has(type) ? inspectResponse(type, content) : undefined,
        nativeFlow: nativeFlowOf(type, content),
        unifiedResponse: inspectRich(content),
        media: inspectMedia(type, content),
        protocol: type === 'protocolMessage' ? inspectProtocol(content, opts) : undefined,
        otherKeys: setKeys(content).filter(key => key !== type && !IGNORED_KEYS.has(key)),
        raw: opts.raw ? toPlain(root) : undefined
    };
    for (const key of Object.keys(report)) {
        const value = report[key];
        if (value === undefined || (Array.isArray(value) && value.length === 0 && key !== 'wrappers')) delete report[key];
    }
    return report;
};

const SECTION_ORDER = [
    ['sender', 'Sender'],
    ['contextInfo', 'Context Info'],
    ['messageContextInfo', 'Message Context Info'],
    ['interactive', 'Interactive'],
    ['response', 'Response'],
    ['nativeFlow', 'Native Flow'],
    ['unifiedResponse', 'Unified Response'],
    ['media', 'Media'],
    ['protocol', 'Protocol']
];

const formatValue = (value, indent) => {
    const pad = '  '.repeat(indent);
    if (Array.isArray(value)) {
        if (value.every(item => typeof item !== 'object' || item === null)) return ` ${value.join(', ')}`;
        return value.map((item, index) => `\n${pad}- [${index}]${formatValue(item, indent + 1)}`).join('');
    }
    if (value && typeof value === 'object') {
        return Object.entries(value).map(([key, inner]) => `\n${pad}${key}:${formatValue(inner, indent + 1)}`).join('');
    }
    return ` ${typeof value === 'string' && value.length > 300 ? `${value.slice(0, 300)}…` : value}`;
};

/** Render an inspection report as readable plain text (no markdown), e.g. for a bot reply. */
export const formatInspection = report => {
    if (!report || typeof report !== 'object') throw new Rift('INVALID_ARGUMENT', 'formatInspection expects a report from inspectMessage', { operation: 'formatInspection', field: 'report' });
    const lines = ['Message Inspector'];
    lines.push(`Type: ${report.type ?? 'unknown'} (${report.category})`);
    if (report.id) lines.push(`ID: ${report.id}`);
    lines.push(`Path: ${report.path}`);
    lines.push(`Wrappers: ${report.wrappers.length ? report.wrappers.map(w => w.name).join(' > ') : 'none'}`);
    if (report.text) lines.push(`Text: ${report.text.length > 300 ? `${report.text.slice(0, 300)}…` : report.text}`);
    for (const [key, title] of SECTION_ORDER) {
        if (report[key]) lines.push('', `[${title}]${formatValue(report[key], 1)}`);
    }
    if (report.otherKeys?.length) lines.push('', `[Other Keys] ${report.otherKeys.join(', ')}`);
    return lines.join('\n');
};
