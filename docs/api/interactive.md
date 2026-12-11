# Interactive Messages

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Buttons, lists, carousels, flow replies, payments and invoices, AI rich responses (tables, code, links, LaTeX) and the chainable builders. The APIs on this page are covered by `test/interactive-api.test.mjs`, `test/commerce-replies.test.mjs`, `test/interactive-biz.test.mjs`, `test/message-compat.test.mjs` and `test/media-image.test.mjs`. Errors are Rift errors; every generator and builder checks its arguments and throws 400 naming the argument. Codes are listed in [Errors](errors.md).

How each message type looks on a phone, and which ones WhatsApp displays, is recorded payload by payload in [COMPATIBILITY.md](../../COMPATIBILITY.md).

- [Native flow buttons](#native-flow-buttons): `toNativeFlowButton`, `toNativeFlowButtons`, `NATIVE_FLOW_BUTTON_MAP`, `getInteractiveBizType`, `getCarouselCardsWithoutMedia`
- [Flow replies](#flow-replies): `parseFlowReply`, `isFlowReply`, `getFlowReplyId`, `buildFlowReply`, `createFlowReplyRouter`, `FLOW_REPLY_KINDS`
- [Payments and invoices](#payments-and-invoices): `buildPaymentInviteMessage`, `buildInvoiceMessage`, `parsePaymentMessage`, `getPaymentSupport`, `getInvoiceAttachment`, `resolveInvoiceAttachmentType`, `PAYMENT_SERVICES`, `PaymentServiceType`, `PaymentInviteType`, `InvoiceAttachmentType`
- [AI rich responses](#ai-rich-responses): the `send…` methods, the `generate…Content` functions, `tokenizeCode`, `tokenizeCodeV2`, `toTableMetadataV2`, `buildRichContextInfo`, `buildBotForwardedMessage`, `captureUnifiedResponse`, `decodeUnifiedResponse`, `CodeHighlightType`, `RichSubMessageType`
- [Builders](#builders): `Button`, `ButtonV2`, `Carousel`, `AIRich`, `BaseBuilder`, `extractIE`, `BUILDER_VERSION`, `messageBuilders`

## Native flow buttons

Interactive messages are built with [`Rich`](rich.md) (`Rich.buttons`, `Rich.list`, `Rich.carousel`) and sent with `sendMessage`; see the README under [Advanced Messages](../../README.md#advanced-messages). These helpers are what they use.

| API | Meaning |
| --- | --- |
| `toNativeFlowButton(button)` | `{ name, buttonParamsJson }` from a raw button or a shorthand: `{ text, id }` quick reply, `{ text, copy }`, `{ text, url, useWebview? }`, `{ text, call }`, `{ text, sections }` list; `icon` is sent upper-case. Throws 400 for a shorthand without text, an unknown shape, or a raw `buttonParamsJson` that is not JSON |
| `toNativeFlowButtons(buttons)` | The same for an array (400 for anything else) |
| `NATIVE_FLOW_BUTTON_MAP` | Button names that open an order or payment flow, and the node type each needs |
| `getInteractiveBizType(message)` | The `<biz>` node type an outgoing message needs (`'buttons'`, `'list'`, `'interactive'`, `'order_details'` …), or `null`. Clients ignore interactive messages without it; `sendMessage` adds it for you |
| `getCarouselCardsWithoutMedia(cards)` | Indexes of carousel cards without an image or video header; such cards arrive as an empty bubble on Android |

## Flow replies

A tap on a button or a list row comes back as a message. These read it in every shape (buttons, list, template, native flow). See the README under [Flow Reply Helpers](../../README.md#flow-reply-helpers).

| API | Meaning |
| --- | --- |
| `parseFlowReply(message)` | `{ kind, id, text, params, quoted }` of a reply (native flow replies add `name`, `version` and, for a submitted flow, `flow: { token, fields }`), or `undefined` |
| `isFlowReply(message)` | Whether a message is a reply |
| `getFlowReplyId(message)` | The tapped button or row id |
| `buildFlowReply({ kind, id, text, … })` | The content of a reply, for tests and simulations; throws 400 for an unknown kind or a missing id |
| `createFlowReplyRouter()` | A router: `.on(id or pattern, handler)`, `.onFlow(token, handler)`, `.onKind(kind, handler)`, `.otherwise(handler)`, and `.handle(message)`, which resolves `true` when a handler ran. Throws 400 for a handler that is not a function |
| `FLOW_REPLY_KINDS` | `['buttons', 'list', 'template', 'native_flow']` |

## Payments and invoices

WhatsApp shows these only where its payments service runs (UPI in India, PIX in Brazil); other clients show "unsupported message". See the README under [Payment Invitation](../../README.md#payment-invitation) and [Invoice](../../README.md#invoice).

Payment requests, payments, declines and cancels have their own page: [Payments](payments.md).

| API | Meaning |
| --- | --- |
| `buildPaymentInviteMessage({ service, inviteType?, expiry?, expiryTimestamp? })` | `{ paymentInviteMessage }`. `service` by name or value (default UPI); `expiry` in seconds from now. 400 for an unknown service or a non-positive expiry |
| `buildInvoiceMessage({ note, token }, media?, attachmentType?)` | `{ invoiceMessage }` around an uploaded image or PDF; 400 when there is no note, token or attachment |
| `parsePaymentMessage(message)` | A received invite (`{ type: 'payment-invite', service, … }`) or invoice (`{ type: 'invoice', note, token, attachment }`), or `undefined` |
| `getPaymentSupport(service)` | `{ name, type, regions, currency, status }` |
| `getInvoiceAttachment(invoice)` | `{ mediaType, media }` ready for `downloadContentFromMessage`, or `undefined` |
| `resolveInvoiceAttachmentType(type, mimetype)` | The attachment kind from `'image'`, `'pdf'`, a value, or the mimetype |
| `PAYMENT_SERVICES` | UPI, PIX, FBPAY and NOVI with their regions, currency and status |
| `PaymentServiceType`, `PaymentInviteType`, `InvoiceAttachmentType` | The protobuf enums |

## AI rich responses

Messages in the shape of a Meta AI answer: tables, lists, highlighted code, links with sources, LaTeX. Each `send…` method builds the content, sends it through `sendPreparedMessage` and returns the sent `WAMessage`, which still carries `messageId` (deprecated, the same as `key.id`) for code written against the earlier `{ message, messageId }` result; the matching `generate…Content` function returns `{ message, messageId }` without sending. `quoted` is an optional message to reply to. See the README under [AI Rich Response Messages](../../README.md#ai-rich-response-messages).

| Send method | Generator | Content |
| --- | --- | --- |
| `sendTable(jid, title, headers, rows, quoted?, { headerText?, footer? })` | `generateTableContent` | A table; cells are turned into strings |
| `sendTableV2(jid, table, quoted?, { title?, text?, footer? })` | `generateTableContentV2` | A table as a unified response; `table` is `[title, 'A\|B', '1\|2;;3\|4']` (see `toTableMetadataV2`) |
| `sendList(jid, title, items, quoted?, options?)` | `generateListContent` | A one-column table of items |
| `sendCodeBlock(jid, code, quoted?, { title?, footer?, language? })` | `generateCodeBlockContent` | Highlighted code |
| `sendCodeBlockV2(jid, code, quoted?, { title?, text?, footer?, language? })` | `generateCodeBlockContentV2` | Highlighted code as a unified response |
| `sendLink(jid, text, links, quoted?, { footer?, citations?, proofs? })` | `generateLinkContent` | Text with inline links and optional sources |
| `sendLinkV2(jid, text, links, quoted?, { footer?, searchEngine? })` | `generateLinkContentV2` | Text with search citations and a sources list |
| `sendLatex(jid, quoted, { text?, expressions, headerText?, footer? })` | `generateLatexContent` | LaTeX with already hosted images (`{ latexExpression, url, width, height }`) |
| `sendHtml` | `generateHtmlContent(html, title?, quoted?, { headerText?, footer? })` | An HTML page in the bubble: `title` above it, `footer` below it, the page in the `GenAIaeacdsnwHtmlPrimitive` section |
| `sendLatexImage(jid, quoted, options, renderLatexToPng, uploadFn)` | `generateLatexImageContent(quoted, options, uploadFn, renderLatexToPng)` | Renders each expression to PNG, uploads it, sends LaTeX |
| `sendLatexInlineImage(jid, quoted, options, renderLatexToPng, uploadFn)` | `generateLatexInlineImageContent(quoted, options, uploadFn, renderLatexToPng)` | The same, as inline images |
| `sendRichMessage(jid, submessages, quoted?)` | `generateRichMessageContent` | Your own submessages |
| `sendUnifiedResponse(jid, quoted, captured)` | `generateUnifiedResponseContent` | Resends a response taken with `captureUnifiedResponse` |

`links` are URLs or `{ url, displayName?, sourceDisplayName?, sourceSubtitle? }`. `renderLatexToPng(expression)` returns `{ buffer, width, height }`; `uploadFn(buffer, 'image')` returns `{ url }` or `{ directPath }`. Note the different argument order of the send methods and the generators for LaTeX images.

| Helper | Meaning |
| --- | --- |
| `tokenizeCode(code, language?)`, `tokenizeCodeV2(code, language?)` | Highlight tokens for JavaScript, TypeScript, Python, Go, Lua and Bash (others are read as JavaScript) |
| `toTableMetadataV2(table)` | `{ title, rows, unified_rows }` from `[title, header, ...rows]`; columns split on `\|` or `,`, rows on `;;` |
| `buildRichContextInfo(quoted?)`, `buildBotForwardedMessage(submessages, contextInfo, unifiedResponse?)` | The building blocks of the generators |
| `captureUnifiedResponse(message)` | `{ unifiedResponse, submessages, contextInfo }` of a received rich response, or `null` |
| `decodeUnifiedResponse(data)` | The sections of a unified response, decoded; `{ decodeError }` for data that is not one |
| `CodeHighlightType`, `RichSubMessageType` | The highlight and submessage type values |

## Builders

Chainable builders for the same messages; see the README under [Message Builders](../../README.md#message-builders-chainable-api).

| API | Meaning |
| --- | --- |
| `BaseBuilder` | Shared setters (`setTitle`, `setSubtitle`, `setBody`, `setFooter`, `setContextInfo`, `addPayload`) and `BaseBuilder.resize(buffer, width, height)` |
| `Button` | Native flow message: media header, replies, URLs, copy codes, calls, lists, reminders, locations; `toCard()` for carousels |
| `ButtonV2` | Classic buttons message with a thumbnail; `send` needs at least one button |
| `Carousel` | Cards with an image or video header each; `send` needs at least one card |
| `AIRich` | AI rich response: text with links and citations, code, tables, sources, images, videos, products, tips, suggestions |
| `extractIE(text, options?)` | Markdown links `[text](url)`, citations `[](url)` and LaTeX `[expr]<url>` turned into inline entities |
| `BUILDER_VERSION` | The builders' version |
| `messageBuilders` | The builders bound to this socket (`sock.messageBuilders`) |

Every builder needs a socket (400 otherwise) and returns its message from `build` and `send`.
