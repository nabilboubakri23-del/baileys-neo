// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rich: AI rich responses (tables, lists, code, links, LaTeX, mixed responses).
 *
 * `Rich.ai.*` returns `{ aiRich: { <kind>: fields } }`, plain `sendMessage` content. The socket
 * builds the response with `buildAiRichMessage` when it sends, so the quoted message is known,
 * and relays it through its single send step.
 *
 *   await sock.sendMessage(jid, Rich.ai.table('Plans', ['Plan', 'Price'], [['Pro', '9']]))
 */
import { generateCodeBlockContent, generateCodeBlockContentV2, generateHtmlContent, generateLatexContent, generateLinkContent, generateLinkContentV2, generateListContent, generateRichMessageContent, generateTableContent, generateTableContentV2 } from '../Utils/rich-messages.js';
import { fail, isPlainObject, requireArray, requireString } from './shared.js';

/** Each kind and the generator that builds it, given the fields and the quoted message. */
const GENERATORS = {
    table: ({ title, headers, rows, options }, quoted) => generateTableContent(title, headers, rows, quoted, options),
    tableV2: ({ table, options }, quoted) => generateTableContentV2(table, quoted, options),
    list: ({ title, items, options }, quoted) => generateListContent(title, items, quoted, options),
    code: ({ code, options }, quoted) => generateCodeBlockContent(code, quoted, options),
    codeV2: ({ code, options }, quoted) => generateCodeBlockContentV2(code, quoted, options),
    link: ({ text, links, options }, quoted) => generateLinkContent(text, links, quoted, options),
    linkV2: ({ text, links, options }, quoted) => generateLinkContentV2(text, links, quoted, options),
    latex: ({ options }, quoted) => generateLatexContent(quoted, options),
    html: ({ html, title, options }, quoted) => generateHtmlContent(html, title, quoted, options),
    response: ({ submessages }, quoted) => generateRichMessageContent(submessages, quoted)
};

/** The AI rich response kinds. */
export const AI_RICH_KINDS = Object.freeze(Object.keys(GENERATORS));

/** Optional options of an AI builder: absent is `{}`, anything but an object is a 400. */
const optionsOf = (kind, options) => {
    if (options === undefined || options === null) return {};
    if (!isPlainObject(options)) fail(`Rich.ai.${kind}: options must be an object`);
    return options;
};

/**
 * Runs a generator and reports every failure as a 400 Rift naming the Rich builder, so a bad
 * field never surfaces as a TypeError from deep inside the rich-message core.
 */
const generate = (kind, fields, quoted) => {
    try {
        return GENERATORS[kind](fields, quoted);
    }
    catch (error) {
        const reason = String(error?.message ?? error).replace(/^generate\w+: /, '');
        return fail(`Rich.ai.${kind}: ${reason}`);
    }
};

/** Builds `{ message, messageId }` for `aiRich` content; 400 for an unknown kind or more than one. */
export const buildAiRichMessage = (aiRich, quoted) => {
    if (!isPlainObject(aiRich)) fail('aiRich: expected { <kind>: fields }');
    const kinds = Object.keys(aiRich);
    if (kinds.length !== 1 || !GENERATORS[kinds[0]]) fail(`aiRich: expected exactly one of ${AI_RICH_KINDS.join(', ')}, got ${kinds.join(', ') || 'none'}`);
    const [kind] = kinds;
    if (!isPlainObject(aiRich[kind])) fail(`aiRich.${kind}: fields must be an object`);
    return generate(kind, aiRich[kind], quoted);
};

/**
 * Baileys-Neo (NABIL): AI content is checked when it is built, by the same generator that sends
 * it, so `Rich.ai.*` fails at the call that made the mistake instead of later inside sendMessage.
 */
const content = (kind, fields) => {
    generate(kind, fields, undefined);
    return { aiRich: { [kind]: fields } };
};

/** `Rich.ai`: AI rich response content. */
export const ai = Object.freeze({
    /** A table; `rows` are arrays with one cell per header. */
    table: (title, headers, rows, options) => {
        const spec = { type: 'table', title, headers, rows };
        requireString(spec, 'title');
        requireArray(spec, 'headers', 1, 20);
        requireArray(spec, 'rows', 1, 200);
        rows.forEach((row, index) => {
            if (!Array.isArray(row)) fail(`table: row ${index} must be an array`);
            if (row.length !== headers.length) fail(`table: row ${index} has ${row.length} cells, headers have ${headers.length}`);
        });
        return content('table', { title, headers: headers.map(String), rows, options: optionsOf('table', options) });
    },
    /** A table from the V2 shape (`generateTableContentV2`). */
    tableV2: (table, options) => content('tableV2', { table, options: optionsOf('tableV2', options) }),
    /** A titled list of items. */
    list: (title, items, options) => {
        requireString({ type: 'list', title }, 'title');
        requireArray({ type: 'list', items }, 'items', 1, 200);
        return content('list', { title, items, options: optionsOf('list', options) });
    },
    /** A code block (`options.language`, default javascript; `title`, `footer`). */
    code: (code, options) => {
        requireString({ type: 'code', code }, 'code');
        return content('code', { code, options: optionsOf('code', options) });
    },
    /** A code block in the V2 layout. */
    codeV2: (code, options) => content('codeV2', { code, options: optionsOf('codeV2', options) }),
    /** Text with link cards (`[{ title, url }]`). */
    link: (text, links, options) => content('link', { text, links, options: optionsOf('link', options) }),
    /** Text with link cards in the V2 layout. */
    linkV2: (text, links, options) => content('linkV2', { text, links, options: optionsOf('linkV2', options) }),
    /** A LaTeX block (`generateLatexContent` options). */
    latex: (options) => content('latex', { options: optionsOf('latex', options) }),
    /**
     * An HTML page inside the bubble: `title` is the heading above it, `footer` the line below it,
     * `trustedSources` the https origins it may load from. At most 512 KiB. The page runs on the
     * phone; nothing here executes it.
     */
    html: (html, options) => {
        requireString({ type: 'html', html }, 'html');
        const fields = optionsOf('html', options);
        return content('html', { html, title: fields.title, options: fields });
    },
    /** A response made of submessages (`generateRichMessageContent`). */
    response: (submessages) => {
        requireArray({ type: 'response', submessages }, 'submessages', 1, 100);
        return content('response', { submessages });
    }
});

/** Spec builders for `sendAdvancedMessage` (`table`, `code`), producing the same content as `Rich.ai`. */
export const AI_SPECS = {
    html: spec => ai.html(spec.html, { title: spec.title, footer: spec.footer, headerText: spec.headerText, trustedSources: spec.trustedSources }),
    table: spec => ai.table(spec.title, spec.headers, spec.rows, { footer: spec.footer, headerText: spec.headerText }),
    code: spec => {
        requireString(spec, 'code');
        return ai.code(spec.code, { title: spec.title, footer: spec.footer, language: spec.language || 'javascript' });
    }
};
