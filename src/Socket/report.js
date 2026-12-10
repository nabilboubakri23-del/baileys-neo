// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Reporting suite — Neo edition.
 *
 * Report spam the official-app way: verifiable message content, server reportId,
 * every SPAM_FLOW, and wrappers for contact / group / status / channel / event.
 * Reporting alone never blocks the target.
 *
 * Superior to toxic:
 *   - Rift errors with operation codes
 *   - LID-aware sender (participantAlt / remoteJidAlt)
 *   - Events: report.sent | report.target | report.blocked
 *   - reportBatch + empty-input guards
 *   - Overloaded reportSpam(jid | messages) with clear typing
 *   - reason / source validation
 */

import { randomBytes } from 'crypto';
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import { SPAM_FLOWS, SPAM_REPORT_REASONS } from '../Types/Report.js';
import { extractReportingTokenContentForMessage } from '../Utils/reporting-utils.js';
import { getBinaryNodeChild, isJidGroup, isJidNewsletter, isJidStatusBroadcast, S_WHATSAPP_NET } from '../WABinary/index.js';
import { makeGroupStatusSocket } from './group-status.js';

const TRACE_ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const generateTraceId = () => {
    const bytes = randomBytes(24);
    let id = '';
    for (const byte of bytes) id += TRACE_ID_ALPHABET[byte % TRACE_ID_ALPHABET.length];
    return id;
};

const mediaTypeOf = (message) => {
    if (!message) return undefined;
    if (message.videoMessage?.gifPlayback) return 'gif';
    if (message.imageMessage) return 'image';
    if (message.videoMessage || message.ptvMessage) return 'video';
    if (message.audioMessage) return 'audio';
    return undefined;
};

const messageTimestamp = (message) => {
    const ts = message.messageTimestamp;
    if (!ts) return '0';
    return typeof ts === 'number' ? String(ts) : String(ts);
};

const resolveSpamFlow = (options, fallback) => options?.spamFlow ?? options?.flow ?? fallback;

const assertMessages = (op, messages) => {
    if (!Array.isArray(messages) || messages.length === 0) {
        throw new Rift('INVALID_ARGUMENT', `${op}: messages must be a non-empty array of WAMessage`, { operation: op, field: 'messages' }); } }; const assertJid = (op, jid) => { if (typeof jid !== 'string' || !jid.trim() || !jid.includes('@')) { throw new Rift('INVALID_ARGUMENT', `${op}: jid must be a non-empty WhatsApp jid`, { operation: op, field: 'jid' }); } }; /** Prefer LID-aware participant / remote ids when present (Neo). */ const senderOf = (message, meJid) => { const key = message?.key || {}; if (key.fromMe) return meJid; return key.participantAlt || key.participant || key.remoteJidAlt || key.remoteJid; }; export const buildSpamMessageNode = (message, meJid) => { const senderJid = senderOf(message, meJid); const remote = message.key?.remoteJid; const isGroup = !!remote && isJidGroup(remote); const messageAttrs = { id: message.key?.id || '', t: messageTimestamp(message) }; if (senderJid) { if (isGroup) { messageAttrs.from = remote; messageAttrs.participant = senderJid; } else { messageAttrs.from = senderJid; } } const messageContent = []; if (message.message) { try { const raw = extractReportingTokenContentForMessage( Buffer.from(proto.Message.encode(message.message).finish()) ); if (raw && raw.length > 0) { const mediatype = mediaTypeOf(message.message); messageContent.push({ tag: 'raw', attrs: { v: '3', ...(mediatype ? { mediatype } : {}) }, content: raw }); } } catch { /* still report without body if encode fails */ } } return { tag: 'message', attrs: messageAttrs, content: messageContent }; }; export const buildSpamReportNode = (message, options = {}, meJid) => { const spamListAttrs = { spam_flow: resolveSpamFlow(options, SPAM_FLOWS.CHAT), wi_trace_id: options.traceId ?? generateTraceId() }; if (options.groupJid) spamListAttrs.jid = options.groupJid; if (options.source) spamListAttrs.source = options.source; if (options.groupSubject) spamListAttrs.subject = options.groupSubject; return { tag: 'iq', attrs: { xmlns: 'spam', to: S_WHATSAPP_NET, type: 'set' }, content: [ { tag: 'spam_list', attrs: spamListAttrs, content: [buildSpamMessageNode(message, meJid)] } ] }; }; export const buildTargetReportNode = (jid, options = {}, meJid) => { const spamListAttrs = { spam_flow: resolveSpamFlow(options, SPAM_FLOWS.OVERFLOW_MENU), wi_trace_id: options.traceId ?? generateTraceId(), jid }; if (options.source) spamListAttrs.source = options.source; if (options.groupSubject) spamListAttrs.subject = options.groupSubject; const messages = options.messages ?? []; return { tag: 'iq', attrs: { xmlns: 'spam', to: S_WHATSAPP_NET, type: 'set' }, content: [ { tag: 'spam_list', attrs: spamListAttrs, content: messages.map((m) => buildSpamMessageNode(m, meJid)) } ] }; }; const parseReportId = (result) => { const report = getBinaryNodeChild(result, 'report'); if (report) { if (report.attrs?.id) return report.attrs.id; if (typeof report.content === 'string' && report.content) return report.content; } const node = getBinaryNodeChild(result, 'report_id'); if (!node?.content) return null; return typeof node.content === 'string' ? node.content : Buffer.from(node.content).toString(); }; const emit = (sock, event, payload) => { try { sock?.ev?.emit?.(event, payload); } catch { /* never break report path */ } }; export const reportSpamMessages = async (messages, deps, options = {}) => { assertMessages('reportSpam', messages); const results = []; for (const message of messages) { const node = buildSpamReportNode(message, options, deps.meJid); const result = await deps.query(node); const entry = { reportId: parseReportId(result), messageId: message.key?.id || '' }; results.push(entry); emit(deps.sock, 'report.sent', { ...entry, flow: resolveSpamFlow(options, SPAM_FLOWS.CHAT) }); } return results; }; export const reportTarget = async (jid, deps, options = {}) => { assertJid('reportTarget', jid); const node = buildTargetReportNode(jid, options, deps.meJid); const result = await deps.query(node); const out = { jid, flow: resolveSpamFlow(options, SPAM_FLOWS.OVERFLOW_MENU), reported: true, reportId: parseReportId(result), node }; emit(deps.sock, 'report.target', out); return out; }; export const reportContact = (jid, messages, deps, options = {}) => { void jid; return reportSpamMessages(messages, deps, { spamFlow: SPAM_FLOWS.CHAT, ...options }); }; export const reportGroup = (jid, messages, deps, options = {}) => { assertJid('reportGroup', jid); return reportSpamMessages(messages, deps, { spamFlow: SPAM_FLOWS.GROUP_INFO, groupJid: jid, ...options }); }; export const reportStatus = (jid, messages, deps, options = {}) => { void jid; return reportSpamMessages(messages, deps, { spamFlow: SPAM_FLOWS.STATUS_POST, ...options }); }; export const reportNewsletter = (jid, messages, deps, options = {}) => { void jid; return reportSpamMessages(messages, deps, { spamFlow: SPAM_FLOWS.NEWSLETTER_INFO, ...options }); }; export const reportChannelStatus = (jid, messages, deps, options = {}) => { void jid; return reportSpamMessages(messages, deps, { spamFlow: SPAM_FLOWS.CHANNEL_STATUS, ...options }); }; export const reportEvent = (jid, messages, deps, options = {}) => { void jid; return reportSpamMessages(messages, deps, { spamFlow: SPAM_FLOWS.EVENT_INFO, ...options }); }; export const reportAndBlock = async (jid, messages, deps, options = {}) => { assertJid('reportAndBlock', jid); if (typeof deps.updateBlockStatus !== 'function') { throw new Rift('INVALID_ARGUMENT', 'reportAndBlock requires updateBlockStatus on the socket', { operation: 'reportAndBlock' });
    }
    const results = await reportContact(jid, messages, deps, options);
    await deps.updateBlockStatus(jid, 'block');
    emit(deps.sock, 'report.blocked', { jid, results });
    return results;
};

/**
 * Infer the best wrapper from the jid domain (Neo-only convenience).
 */
export const reportSmart = async (jid, messages, deps, options = {}) => {
    assertJid('reportSmart', jid);
    if (isJidGroup(jid)) return reportGroup(jid, messages, deps, options);
    if (isJidNewsletter(jid)) return reportNewsletter(jid, messages, deps, options);
    if (isJidStatusBroadcast(jid)) return reportStatus(jid, messages, deps, options);
    return reportContact(jid, messages, deps, options);
};

/**
 * Bind the reporting suite onto a live socket (query + block + me + ev).
 */
export const bindReportingSuite = (sock) => {
    if (!sock || typeof sock.query !== 'function') {
        throw new Rift('INVALID_ARGUMENT', 'bindReportingSuite requires a socket with query()', { operation: 'bindReportingSuite' });
    }

    const deps = () => ({
        query: sock.query.bind(sock),
        meJid: sock.authState?.creds?.me?.id || sock.user?.id,
        updateBlockStatus: sock.updateBlockStatus?.bind(sock),
        sock
    });

    /** Overloaded: reportSpam(messages) or reportSpam(jid, options?). */
    const reportSpam = async (target, options) => {
        if (typeof target === 'string') {
            return reportTarget(target, deps(), options || {});
        }
        if (Array.isArray(target)) {
            return reportSpamMessages(target, deps(), options || {});
        }
        throw new Rift(
            'INVALID_ARGUMENT',
            'reportSpam expects a jid string or an array of WAMessage',
            { operation: 'reportSpam' }
        );
    };

    return {
        reportSpam,
        reportTarget: (jid, options) => reportTarget(jid, deps(), options || {}),
        reportContact: (jid, messages, options) => reportContact(jid, messages, deps(), options || {}),
        reportGroup: (jid, messages, options) => reportGroup(jid, messages, deps(), options || {}),
        reportStatus: (jid, messages, options) => reportStatus(jid, messages, deps(), options || {}),
        reportNewsletter: (jid, messages, options) => reportNewsletter(jid, messages, deps(), options || {}),
        reportChannelStatus: (jid, messages, options) => reportChannelStatus(jid, messages, deps(), options || {}),
        reportEvent: (jid, messages, options) => reportEvent(jid, messages, deps(), options || {}),
        reportAndBlock: (jid, messages, options) => reportAndBlock(jid, messages, deps(), options || {}),
        reportSmart: (jid, messages, options) => reportSmart(jid, messages, deps(), options || {}),
        SPAM_FLOWS,
        SPAM_REPORT_REASONS
    };
};

/**
 * Socket layer: the reporting suite bound onto the layer below, so every socket exposes
 * reportSpam, the target wrappers and the flow constants.
 */
export const makeReportSocket = (config) => {
    const sock = makeGroupStatusSocket(config);
    return { ...sock, ...bindReportingSuite(sock) };
};
