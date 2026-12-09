// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { Boom } from '@hapi/boom';
import { proto } from 'protococktail';
import { generateMessageIDV2 } from './generics.js';
import { buildRichContextInfoCore, buildRichResponseEnvelope, tableRowsFromMetadata } from './rich-message-core.js';
import { tokenizeCodeCore, CodeHighlightType, JS_KEYWORDS, PYTHON_KEYWORDS, GO_KEYWORDS, LUA_KEYWORDS, BASH_KEYWORDS, LANGUAGE_KEYWORDS } from './code-tokenizer.js';
import { randomBytes, randomUUID } from 'crypto';


// Baileys-Neo (NABIL): argument checks, so a wrong call fails with a 400 naming the argument
// instead of a TypeError inside a generator
const fail = (fn, message) => {
    throw new Boom(`${fn}: ${message}`, { statusCode: 400 });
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
    const ctxInfo = buildRichContextInfo(quoted);
    return { message: buildBotForwardedMessage(submessages, ctxInfo), messageId: generateMessageIDV2() };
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
    const ctxInfo = buildRichContextInfo(quoted);
    return { message: buildBotForwardedMessage(submessages, ctxInfo), messageId: generateMessageIDV2() };
};

const generateCodeBlockContent = (code, quoted, options = {}) => {
    assertText('generateCodeBlockContent', 'code', code);
    const { title, footer, language = 'javascript' } = options;
    const submessages = [];
    if (title) submessages.push({ messageType: 2, messageText: title });
    submessages.push({ messageType: 5, codeMetadata: { codeLanguage: language, codeBlocks: tokenizeCode(code, language) } });
    if (footer) submessages.push({ messageType: 2, messageText: footer });
    const ctxInfo = buildRichContextInfo(quoted);
    return { message: buildBotForwardedMessage(submessages, ctxInfo), messageId: generateMessageIDV2() };
};

const generateRichMessageContent = (submessages, quoted) => {
    assertArray('generateRichMessageContent', 'submessages', submessages);
    const ctxInfo = buildRichContextInfo(quoted);
    return { message: buildBotForwardedMessage(submessages, ctxInfo), messageId: generateMessageIDV2() };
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
    const ctxInfo = buildRichContextInfo(quoted);
    return {
        message: buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageIDV2(),
    };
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
    const ctxInfo = buildRichContextInfo(quoted);
    return {
        message: buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageIDV2(),
    };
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
    const ctxInfo = buildRichContextInfo(quoted);
    return {
        message: buildBotForwardedMessage(submessages, ctxInfo),
        messageId: generateMessageIDV2(),
    };
};

const toTableMetadataV2 = (arr) => {
    if (!Array.isArray(arr) || arr.length === 0) throw new Boom('Input must be a non-empty array', { statusCode: 400 });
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
    const base64Data = Buffer.from(JSON.stringify({ response_id: randomUUID(), sections })).toString('base64');
    const ctxInfo = buildRichContextInfoCore(quoted, { profile: 'v2', includeBotMessageSharingInfo: true });
    const content = buildRichResponseEnvelope({
        messageContextInfo: { threadId: [], deviceListMetadata: { senderKeyIndexes: [], recipientKeyIndexes: [], recipientKeyHash: '', recipientTimestamp: Math.floor(Date.now() / 1000) }, deviceListMetadataVersion: 2, messageSecret: randomBytes(32) },
        submessages: [],
        unifiedResponse: { data: base64Data },
        contextInfo: ctxInfo
    });
    return { message: content, messageId: generateMessageIDV2() };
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
    const base64Data = Buffer.from(JSON.stringify({ response_id: randomUUID(), sections })).toString('base64');
    const ctxInfo = buildRichContextInfoCore(quoted, {
        profile: 'v2',
        includeBotMessageSharingInfo: true,
        extra: { mentionedJid: [], groupMentions: [], statusAttributions: [] }
    });
    const content = buildRichResponseEnvelope({
        messageContextInfo: { threadId: [], deviceListMetadata: { senderKeyIndexes: [], recipientKeyIndexes: [], recipientKeyHash: '', recipientTimestamp: Math.floor(Date.now() / 1000) }, deviceListMetadataVersion: 2, messageSecret: randomBytes(32) },
        submessages: [],
        unifiedResponse: { data: base64Data },
        contextInfo: ctxInfo
    });
    return { message: content, messageId: generateMessageIDV2() };
};

const generateLinkContent = (text, links, quoted, options = {}) => {
    assertText('generateLinkContent', 'text', text);
    assertLinks('generateLinkContent', links);
    const { footer, botJid = '867051314767696@bot', forwardingScore = 3, citations = [], proofs = [] } = options;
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
    const base64Data = Buffer.from(JSON.stringify({ response_id: randomUUID(), sections })).toString('base64');
    const ctxInfo = buildRichContextInfoCore(quoted, {
        profile: 'legacy',
        includeBotMessageSharingInfo: true,
        extra: {
            forwardingScore,
            forwardedAiBotMessageInfo: { botJid },
            botMessageSharingInfo: { forwardScore: forwardingScore }
        }
    });
    const messageContextInfo = { messageSecret: randomBytes(32) };
    if (citations.length > 0 || proofs.length > 0) {
        const botMetadata = {};
        if (citations.length > 0) botMetadata.richResponseSourcesMetadata = { sources: citations.map((c, i) => ({ provider: 1, thumbnailCdnUrl: '', sourceProviderUrl: typeof links[i] === 'string' ? links[i] : links[i]?.url || '', sourceQuery: c.sourceQuery || '', faviconCdnUrl: c.faviconCdnUrl || '', citationNumber: c.citationNumber ?? i + 1, sourceTitle: c.sourceTitle || '' })) };
        if (proofs.length > 0) botMetadata.verificationMetadata = { proofs: proofs.map(p => ({ version: p.version || 1, useCase: p.useCase || 1, signature: p.signature || '', certificateChain: p.certificateChain || [] })) };
        messageContextInfo.botMetadata = botMetadata;
    }
    const content = buildRichResponseEnvelope({ messageContextInfo, submessages, unifiedResponse: { data: base64Data }, contextInfo: ctxInfo });
    return { message: content, messageId: generateMessageIDV2() };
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
    const base64Data = Buffer.from(JSON.stringify({ response_id: randomUUID(), sections })).toString('base64');
    // Baileys-Neo (NABIL): stanzaId too, without it the quote does not point at its message
    const ctxInfo = buildRichContextInfoCore(quoted, {
        includeForwardMetadata: false,
        extra: { isForwarded: true, forwardOrigin: 4 }
    });
    const content = buildRichResponseEnvelope({ messageContextInfo: { threadId: [], messageSecret: randomBytes(32) }, submessages, unifiedResponse: { data: base64Data }, contextInfo: ctxInfo });
    return { message: content, messageId: generateMessageIDV2() };
};

const generateUnifiedResponseContent = (quoted, captured) => {
    if (!captured?.unifiedResponse?.data) fail('generateUnifiedResponseContent', 'captured must come from captureUnifiedResponse (it returned null: the message was not a unified response)');
    const ctxInfo = buildRichContextInfo(quoted);
    return { message: buildBotForwardedMessage(captured.submessages, ctxInfo, captured.unifiedResponse), messageId: generateMessageIDV2() };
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
    generateRichMessageContent, generateUnifiedResponseContent, captureUnifiedResponse,
    generateLatexContent, generateLatexImageContent, generateLatexInlineImageContent,
    toTableMetadataV2,
    CodeHighlightType, RichSubMessageType,
    JS_KEYWORDS, PYTHON_KEYWORDS, GO_KEYWORDS, LUA_KEYWORDS, BASH_KEYWORDS, LANGUAGE_KEYWORDS
};
