// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { Rift } from '../Rift/index.js';
import { buildRichContextInfoCore, buildRichResponseEnvelope, tableRowsFromMetadata } from './rich-message-core.js';
import { buildRich } from './rich-builder.js';
import { tokenizeCodeCore, CodeHighlightType, JS_KEYWORDS, PYTHON_KEYWORDS, GO_KEYWORDS, LUA_KEYWORDS, BASH_KEYWORDS, LANGUAGE_KEYWORDS } from './code-tokenizer.js';
import { randomBytes } from 'crypto';


// Baileys-Neo (NABIL): argument checks, so a wrong call fails with a 400 naming the argument
// instead of a TypeError inside a generator
const fail = (fn, message) => {
    throw new Rift('INVALID_ARGUMENT', `${fn}: ${message}`, { operation: fn });
};
const assertText = (fn, name, value) => {
    if (typeof value !== 'string') fail(fn, `${name} must be a string`);
};
const assertArray = (fn, name, value) => {
    if (!Array.isArray(value) || value.length === 0) fail(fn, `${name} must be a non-empty array`);
};
const assertFunction = (fn, name, value) => {
    if (typeof value !== 'function') fail(fn, `${name} must be a function`);
};
const assertExpressions = (fn, options) => {
    if (!options || typeof options !== 'object') fail(fn, 'options with expressions are required');
    assertArray(fn, 'options.expressions', options.expressions);
    options.expressions.forEach((expr, i) => {
        if (typeof expr?.latexExpression !== 'string' || !expr.latexExpression) fail(fn, `expressions[${i}].latexExpression must be a non-empty string`);
    });
};
const assertLinks = (fn, links) => {
    assertArray(fn, 'links', links);
    links.forEach((link, i) => {
        const url = typeof link === 'string' ? link : link?.url;
        if (typeof url !== 'string' || !url) fail(fn, `links[${i}] must be a URL or { url, displayName? }`);
    });
};

const RichSubMessageType = { UNKNOWN: 0, GRID_IMAGE: 1, TEXT: 2, INLINE_IMAGE: 3, TABLE: 4, CODE: 5, DYNAMIC: 6, MAP: 7, LATEX: 8, CONTENT_ITEMS: 9 };

// Baileys-Neo (NABIL): the two public tokenizers are profiles of Utils/code-tokenizer.js
const tokenizeCode = (codeStr, language = 'javascript') => tokenizeCodeCore(codeStr, language, 'legacy');
const tokenizeCodeV2 = (code, language = 'javascript') => tokenizeCodeCore(code, language, 'v2');

const buildRichContextInfo = (quoted) => buildRichContextInfoCore(quoted, { profile: 'legacy' });

const buildBotForwardedMessage = (submessages, contextInfo, unifiedResponse) => {
    return buildRichResponseEnvelope({ submessages, contextInfo, unifiedResponse });
};

const generateTableContent = (title, headers, rows, quoted, options = {}) => {
    assertText('generateTableContent', 'title', title);
    assertArray('generateTableContent', 'headers', headers);
    if (!Array.isArray(rows) || rows.some(row => !Array.isArray(row))) fail('generateTableContent', 'rows must be an array of arrays');
    const { footer, headerText } = options;
    const tableRows = [{ items: headers.map(String), isHeading: true }, ...rows.map(row => ({ items: row.map(String) }))];
    const submessages = [];
    if (headerText) submessages.push({ messageType: 2, messageText: headerText });
    submessages.push({ messageType: 4, tableMetadata: { title, rows: tableRows } });
    if (footer) submessages.push({ messageType: 2, messageText: footer });
    return buildRich({ profile: 'v1', quoted, submessages });
};

const generateListContent = (title, items, quoted, options = {}) => {
    assertText('generateListContent', 'title', title);
    assertArray('generateListContent', 'items', items);
    const { footer, headerText } = options;
    const tableRows = items.map(item => ({ items: Array.isArray(item) ? item.map(String) : [String(item)] }));
    const submessages = [];
    if (headerText) submessages.push({ messageType: 2, messageText: headerText });
    submessages.push({ messageType: 4, tableMetadata: { title, rows: tableRows } });
    if (footer) submessages.push({ messageType: 2, messageText: footer });
    return buildRich({ profile: 'v1', quoted, submessages });
};

const generateCodeBlockContent = (code, quoted, options = {}) => {
    assertText('generateCodeBlockContent', 'code', code);
    const { title, footer, language = 'javascript' } = options;
    const submessages = [];
    if (title) submessages.push({ messageType: 2, messageText: title });
    submessages.push({ messageType: 5, codeMetadata: { codeLanguage: language, codeBlocks: tokenizeCode(code, language) } });
    if (footer) submessages.push({ messageType: 2, messageText: footer });
    return buildRich({ profile: 'v1', quoted, submessages });
};

/** The most an HTML page may weigh. A bigger message is refused by WhatsApp's server anyway. */
const HTML_MAX_BYTES = 512 * 1024;

/**
 * A rich response whose section is an HTML page: the shape WhatsApp renders inside the bubble.
 *
 * - `title` (or `options.headerText`) is a text submessage above the page.
 * - The page travels in the `GenAIaeacdsnwHtmlPrimitive` section, which is where the client reads it.
 * - `options.footer` is a metadata line under the page (`GenAIMetadataTextPrimitive`, the section
 *   `AIRich#addTip` writes), and a text submessage for clients that only read submessages.
 * - `options.trustedSources` lists the https origins the page may load from (fonts, images).
 *
 * The message carries the same `messageContextInfo` as `AIRich`, the shape these pages were first
 * sent with, so moving a page from `AIRich` to `Rich.ai.html` changes nothing on the phone.
 */
const generateHtmlContent = (html, title, quoted, options = {}) => {
    assertText('generateHtmlContent', 'html', html);
    if (!html.trim()) fail('generateHtmlContent', 'html must not be empty');
    const bytes = Buffer.byteLength(html, 'utf8');
    if (bytes > HTML_MAX_BYTES) fail('generateHtmlContent', `html is ${bytes} bytes; the limit is ${HTML_MAX_BYTES}`);
    const { footer, headerText, trustedSources = [] } = options;
    const heading = typeof headerText === 'string' && headerText ? headerText : title;
    if (heading !== undefined && heading !== null && heading !== '' && typeof heading !== 'string') {
        fail('generateHtmlContent', 'title must be a string');
    }
    if (footer !== undefined && footer !== null && typeof footer !== 'string') fail('generateHtmlContent', 'footer must be a string');
    if (!Array.isArray(trustedSources) || trustedSources.some(source => typeof source !== 'string' || !/^https:\/\/[^\s/]+/.test(source))) {
        fail('generateHtmlContent', 'trustedSources must be an array of https origins');
    }
    const submessages = [];
    if (heading) submessages.push({ messageType: RichSubMessageType.TEXT, messageText: heading });
    if (footer) submessages.push({ messageType: RichSubMessageType.TEXT, messageText: footer });
    const sections = [{
        view_model: {
            primitive: { __typename: 'GenAIaeacdsnwHtmlPrimitive', payload: html, trusted_sources: [...new Set(trustedSources)] },
            __typename: 'GenAISingleLayoutViewModel'
        }
    }];
    if (footer) sections.push({ view_model: { primitive: { text: footer, __typename: 'GenAIMetadataTextPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    return buildRich({
        profile: 'v1',
        quoted,
        submessages,
        sections,
        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2, botMetadata: { richResponseSourcesMetadata: { sources: [] } } }
    });
};

const generateRichMessageContent = (submessages, quoted) => {
    assertArray('generateRichMessageContent', 'submessages', submessages);
    return buildRich({ profile: 'v1', quoted, submessages });
};

const generateLatexContent = (quoted, options) => {
    assertExpressions('generateLatexContent', options);
    const { text, expressions, headerText, footer } = options;
    const submessages = [];
    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText });
    }
    const latexExpressions = expressions.map((expr) => {
        const entry = {
            latexExpression: expr.latexExpression,
            url: expr.url,
            width: expr.width,
            height: expr.height,
        };
        if (expr.fontHeight !== undefined) entry.fontHeight = expr.fontHeight;
        if (expr.imageTopPadding !== undefined) entry.imageTopPadding = expr.imageTopPadding;
        if (expr.imageLeadingPadding !== undefined) entry.imageLeadingPadding = expr.imageLeadingPadding;
        if (expr.imageBottomPadding !== undefined) entry.imageBottomPadding = expr.imageBottomPadding;
        if (expr.imageTrailingPadding !== undefined) entry.imageTrailingPadding = expr.imageTrailingPadding;
        return entry;
    });
    submessages.push({
        messageType: 8,
        latexMetadata: {
            text: text || '',
            expressions: latexExpressions,
        },
    });
    if (footer) {
        submessages.push({ messageType: 2, messageText: footer });
    }
    return buildRich({ profile: 'v1', quoted, submessages });
};

const generateLatexImageContent = async (quoted, options, uploadFn, renderLatexToPng) => {
    assertExpressions('generateLatexImageContent', options);
    assertFunction('generateLatexImageContent', 'uploadFn', uploadFn);
    assertFunction('generateLatexImageContent', 'renderLatexToPng', renderLatexToPng);
    const { text, expressions, headerText, footer } = options;
    const submessages = [];
    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText });
    }
    const latexExpressions = await Promise.all(
        expressions.map(async (expr) => {
            const { buffer, width, height } = await renderLatexToPng(expr.latexExpression);
            const uploadResult = await uploadFn(buffer, 'image');
            const imageUrl = uploadResult.url || uploadResult.directPath;
            return {
                latexExpression: expr.latexExpression,
                url: imageUrl,
                width,
                height,
            };
        }),
    );
    submessages.push({
        messageType: 8,
        latexMetadata: {
            text: text || '',
            expressions: latexExpressions,
        },
    });
    if (footer) {
        submessages.push({ messageType: 2, messageText: footer });
    }
    return buildRich({ profile: 'v1', quoted, submessages });
};

const generateLatexInlineImageContent = async (quoted, options, uploadFn, renderLatexToPng) => {
    assertExpressions('generateLatexInlineImageContent', options);
    assertFunction('generateLatexInlineImageContent', 'uploadFn', uploadFn);
    assertFunction('generateLatexInlineImageContent', 'renderLatexToPng', renderLatexToPng);
    const { text, expressions, headerText, footer } = options;
    const submessages = [];
    if (headerText) {
        submessages.push({ messageType: 2, messageText: headerText });
    }
    if (text) {
        submessages.push({ messageType: 2, messageText: text });
    }
    for (const expr of expressions) {
        const { buffer, width, height } = await renderLatexToPng(expr.latexExpression);
        const uploadResult = await uploadFn(buffer, 'image');
        const imageUrl = uploadResult.url || uploadResult.directPath;
        submessages.push({
            messageType: 3,
            imageMetadata: {
                imageUrl: {
                    imagePreviewUrl: imageUrl,
                    imageHighResUrl: imageUrl,
                },
                imageText: expr.latexExpression,
                alignment: 2,
            },
        });
    }
    if (footer) {
        submessages.push({ messageType: 2, messageText: footer });
    }
    return buildRich({ profile: 'v1', quoted, submessages });
};

const toTableMetadataV2 = (arr) => {
    if (!Array.isArray(arr) || arr.length === 0) throw new Rift('INVALID_ARGUMENT', 'Table must be a non-empty array of rows', { operation: 'generateTableContentV2', field: 'table' });
    const [title, headerStr, ...rest] = arr;
    const splitCols = (str) => typeof str !== 'string' ? [] : str.includes('|') ? str.split('|').map(s => s.trim()) : str.split(',').map(s => s.trim());
    const splitRows = (str) => typeof str !== 'string' ? [] : str.split(';;').map(row => splitCols(row));
    const header = splitCols(headerStr);
    const parsedRows = rest.flatMap(splitRows);
    const maxLen = Math.max(header.length, ...parsedRows.map(r => r.length));
    const unified_rows = [
        { is_header: true, cells: [...header, ...Array(maxLen - header.length).fill('')] },
        ...parsedRows.map(cells => ({ is_header: false, cells: [...cells, ...Array(maxLen - cells.length).fill('')] }))
    ];
    const rows = tableRowsFromMetadata(unified_rows);
    return { title, rows, unified_rows };
};

const generateTableContentV2 = (table, quoted, options = {}) => {
    const { title, footer, headerText, text } = options;
    const { unified_rows } = toTableMetadataV2(table);
    const sections = [];
    if (headerText || title) sections.push({ view_model: { primitive: { text: headerText || title, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    if (text) sections.push({ view_model: { primitive: { text, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    sections.push({ view_model: { primitive: { rows: unified_rows, __typename: 'GenATableUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    if (footer) sections.push({ view_model: { primitive: { text: footer, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    return buildRich({
        profile: 'v2',
        quoted,
        sections,
        messageContextInfo: { threadId: [], deviceListMetadata: { senderKeyIndexes: [], recipientKeyIndexes: [], recipientKeyHash: '', recipientTimestamp: Math.floor(Date.now() / 1000) }, deviceListMetadataVersion: 2, messageSecret: randomBytes(32) },
        submessages: []
    });
};

const generateCodeBlockContentV2 = (code, quoted, options = {}) => {
    assertText('generateCodeBlockContentV2', 'code', code);
    const { title, footer, language = 'javascript', text } = options;
    const { unified_codeBlock } = tokenizeCodeV2(code, language);
    const sections = [];
    // Baileys-Neo (NABIL): the title option was accepted but never shown
    if (title) sections.push({ view_model: { primitive: { text: title, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    if (text) sections.push({ view_model: { primitive: { text, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    sections.push({ view_model: { primitive: { language, code_blocks: unified_codeBlock, __typename: 'GenAICodeUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    if (footer) sections.push({ view_model: { primitive: { text: footer, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    return buildRich({
        profile: 'v2',
        quoted,
        sections,
        contextOptions: { extra: { mentionedJid: [], groupMentions: [], statusAttributions: [] } },
        messageContextInfo: { threadId: [], deviceListMetadata: { senderKeyIndexes: [], recipientKeyIndexes: [], recipientKeyHash: '', recipientTimestamp: Math.floor(Date.now() / 1000) }, deviceListMetadataVersion: 2, messageSecret: randomBytes(32) },
        submessages: []
    });
};

const generateLinkContent = (text, links, quoted, options = {}) => {
    assertText('generateLinkContent', 'text', text);
    assertLinks('generateLinkContent', links);
    const { footer, botJid = '867051314767696@bot', forwardingScore = 1, citations = [], proofs = [] } = options;
    const submessages = [];
    const fullText = footer ? `${text}${footer}` : text;
    submessages.push({ messageType: 2, messageText: fullText });
    const sections = [];
    const inlineEntities = links.map((link, i) => {
        const url = typeof link === 'string' ? link : link.url;
        const displayName = typeof link === 'object' && link.displayName ? link.displayName : citations[i]?.sourceTitle || `Link ${i + 1}`;
        return { key: `IE_${i}`, metadata: { display_name: displayName, is_trusted: false, url, __typename: 'GenAIInlineLinkItem' } };
    });
    sections.push({ view_model: { primitive: { text, inline_entities: inlineEntities, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    if (footer) sections.push({ view_model: { primitive: { text: footer, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    const contextOptions = {
        includeBotMessageSharingInfo: true,
        extra: {
            forwardingScore,
            forwardedAiBotMessageInfo: { botJid },
            botMessageSharingInfo: { forwardScore: forwardingScore }
        }
    };
    const messageContextInfo = { messageSecret: randomBytes(32) };
    if (citations.length > 0 || proofs.length > 0) {
        const botMetadata = {};
        if (citations.length > 0) botMetadata.richResponseSourcesMetadata = { sources: citations.map((c, i) => ({ provider: 1, thumbnailCdnUrl: '', sourceProviderUrl: typeof links[i] === 'string' ? links[i] : links[i]?.url || '', sourceQuery: c.sourceQuery || '', faviconCdnUrl: c.faviconCdnUrl || '', citationNumber: c.citationNumber ?? i + 1, sourceTitle: c.sourceTitle || '' })) };
        if (proofs.length > 0) botMetadata.verificationMetadata = { proofs: proofs.map(p => ({ version: p.version || 1, useCase: p.useCase || 1, signature: p.signature || '', certificateChain: p.certificateChain || [] })) };
        messageContextInfo.botMetadata = botMetadata;
    }
    return buildRich({ profile: 'v1', quoted, sections, submessages, messageContextInfo, contextOptions });
};

const generateLinkContentV2 = (text, links, quoted, options = {}) => {
    assertText('generateLinkContentV2', 'text', text);
    assertLinks('generateLinkContentV2', links);
    const { footer, searchEngine = 'MAME' } = options;
    const submessages = [];
    const fullText = footer ? `${text}${footer}` : text;
    submessages.push({ messageType: 2, messageText: fullText });
    const sections = [];
    const inlineEntities = links.map((link, i) => {
        const url = typeof link === 'string' ? link : link.url;
        const displayName = typeof link === 'object' && link.displayName ? link.displayName : `Link ${i + 1}`;
        const sourceDisplayName = typeof link === 'object' && link.sourceDisplayName ? link.sourceDisplayName : `Source ${i + 1}`;
        const sourceSubtitle = typeof link === 'object' && link.sourceSubtitle ? link.sourceSubtitle : '';
        return { key: `IE_${i}`, metadata: { reference_id: i + 1, reference_url: url, reference_title: displayName, reference_display_name: displayName, sources: [{ source_type: 'THIRD_PARTY', source_display_name: sourceDisplayName, source_subtitle: sourceSubtitle, source_url: url }], __typename: 'GenAISearchCitationItem' } };
    });
    sections.push({ view_model: { primitive: { text, inline_entities: inlineEntities, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    const searchSources = links.map((link, i) => {
        const url = typeof link === 'string' ? link : link.url;
        const sourceDisplayName = typeof link === 'object' && link.sourceDisplayName ? link.sourceDisplayName : `Source ${i + 1}`;
        const sourceSubtitle = typeof link === 'object' && link.sourceSubtitle ? link.sourceSubtitle : '';
        return { source_type: 'THIRD_PARTY', source_display_name: sourceDisplayName, source_subtitle: sourceSubtitle, source_url: url };
    });
    sections.push({ view_model: { primitive: { sources: searchSources, search_engine: searchEngine, __typename: 'GenAISearchResultPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    if (footer) sections.push({ view_model: { primitive: { text: footer, __typename: 'GenAIMarkdownTextUXPrimitive' }, __typename: 'GenAISingleLayoutViewModel' } });
    // Baileys-Neo (NABIL): stanzaId too, without it the quote does not point at its message
    return buildRich({
        profile: 'v2',
        quoted,
        sections,
        submessages,
        messageContextInfo: { threadId: [], messageSecret: randomBytes(32) },
        contextOptions: { extra: { isForwarded: true, forwardOrigin: 4 } }
    });
};

const generateUnifiedResponseContent = (quoted, captured) => {
    if (!captured?.unifiedResponse?.data) fail('generateUnifiedResponseContent', 'captured must come from captureUnifiedResponse (it returned null: the message was not a unified response)');
    return buildRich({ profile: 'v1', quoted, submessages: captured.submessages, unifiedResponse: captured.unifiedResponse });
};

const captureUnifiedResponse = (msg) => {
    const botFwd = msg?.botForwardedMessage?.message;
    if (!botFwd) return null;
    const rich = botFwd.richResponseMessage;
    if (!rich?.unifiedResponse?.data) return null;
    return { unifiedResponse: { data: rich.unifiedResponse.data }, submessages: rich.submessages || [], contextInfo: rich.contextInfo || {} };
};

export {
    tokenizeCode, tokenizeCodeV2, buildRichContextInfo, buildBotForwardedMessage,
    generateTableContent, generateTableContentV2, generateListContent,
    generateCodeBlockContent, generateCodeBlockContentV2,
    generateLinkContent, generateLinkContentV2,
    generateHtmlContent, generateRichMessageContent, generateUnifiedResponseContent, captureUnifiedResponse,
    generateLatexContent, generateLatexImageContent, generateLatexInlineImageContent,
    toTableMetadataV2,
    CodeHighlightType, RichSubMessageType,
    JS_KEYWORDS, PYTHON_KEYWORDS, GO_KEYWORDS, LUA_KEYWORDS, BASH_KEYWORDS, LANGUAGE_KEYWORDS
};
