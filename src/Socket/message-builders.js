// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import crypto from 'crypto';
import { proto } from '#vendor/protococktail';
import {
    delay,
    generateMessageID,
    generateMessageIDV2,
    generateWAMessage,
    generateWAMessageContent,
    generateWAMessageFromContent,
    prepareWAMessageMedia
} from '../Utils/index.js';
import { getUrlInfo } from '../Utils/link-preview.js';
import { toNativeFlowButtons } from '../Utils/native-flow-buttons.js';
import { getCarouselCardsWithoutMedia } from '../Utils/interactive-biz.js';
import { buildAiRichMessage } from '../Rich/rich-response.js';
import {
    isJidGroup,
    isLidUser,
    isPnUser,
    jidNormalizedUser,
    STORIES_JID
} from '../WABinary/index.js';

/** contextInfo for button messages from `contextInfo`, `mentions` and `externalAdReply`. */
const buildInteractiveContextInfo = ({ contextInfo, mentions, externalAdReply }) => {
    const result = { ...(contextInfo || {}) };
    if (Array.isArray(mentions) && mentions.length) {
        result.mentionedJid = [...new Set([...(result.mentionedJid || []), ...mentions])];
    }
    if (externalAdReply) {
        result.externalAdReply = { ...(result.externalAdReply || {}), ...externalAdReply };
    }
    return Object.keys(result).length ? result : undefined;
};

export class MessageBuilders {
    constructor(waUploadToServer, relayMessageFn, config, sock, sendPreparedMessageFn) {
        this.relayMessage = relayMessageFn;
        this.sendPreparedMessage = sendPreparedMessageFn;
        this.waUploadToServer = waUploadToServer;
        this.config = config;
        this.sock = sock;
    }

    /**
     * Baileys-Neo (NABIL): relay a built WAMessage through the socket's single send step
     * (sendPreparedMessage) and resolve to it; plain relayMessage when constructed without one.
     */
    async relay(jid, msg, options = {}) {
        if (this.sendPreparedMessage) return this.sendPreparedMessage(jid, msg, options);
        await this.relayMessage(jid, msg.message, { ...options, messageId: msg.key.id });
        return msg;
    }

    detectType(content) {
        if (content.requestPaymentMessage) return 'PAYMENT';
        if (content.productMessage) return 'PRODUCT';
        if (content.interactiveButtons) return 'INTERACTIVE_BUTTONS';
        if (content.interactiveMessage?.carouselMessage) return 'CAROUSEL';
        if (content.interactiveMessage) return 'INTERACTIVE';
        // Baileys-Neo album helper takes an array; upstream's { album: { expectedImageCount } } passes through
        if (Array.isArray(content.albumMessage) || Array.isArray(content.album)) return 'ALBUM';
        if (content.eventMessage) return 'EVENT';
        if (content.pollResultMessage) return 'POLL_RESULT';
        if (content.groupStatusMessage) return 'GROUP_STORY';
        // Baileys-Neo (NABIL): AI rich responses built by Rich.ai
        if (content.aiRich) return 'AI_RICH';
        return null;
    }

    /** Baileys-Neo (NABIL): `Rich.ai` content, built with the quoted message and sent as one step. */
    async handleAiRich(content, jid, quoted) {
        const { message, messageId } = buildAiRichMessage(content.aiRich, quoted);
        return this.sendPreparedMessage(jid, message, { messageId });
    }

    async handlePayment(content, quoted) {
        const data = content.requestPaymentMessage;
        let notes = {};
        if (data.sticker?.stickerMessage) {
            notes = {
                stickerMessage: {
                    ...data.sticker.stickerMessage,
                    contextInfo: {
                        stanzaId: quoted?.key?.id,
                        participant: quoted?.key?.participant || content.sender,
                        quotedMessage: quoted?.message
                    }
                }
            };
        } else if (data.note) {
            notes = {
                extendedTextMessage: {
                    text: data.note,
                    contextInfo: {
                        stanzaId: quoted?.key?.id,
                        participant: quoted?.key?.participant || content.sender,
                        quotedMessage: quoted?.message
                    }
                }
            };
        }
        // Baileys-Neo: short names (amount, currency, from, expiry, note) or the proto names
        if (!Object.keys(notes).length && data.noteMessage) {
            notes = data.noteMessage;
        }
        return {
            requestPaymentMessage: proto.Message.RequestPaymentMessage.fromObject({
                expiryTimestamp: data.expiry ?? data.expiryTimestamp ?? 0,
                amount1000: data.amount ?? data.amount1000 ?? 0,
                currencyCodeIso4217: data.currency ?? data.currencyCodeIso4217 ?? 'IDR',
                requestFrom: data.from ?? data.requestFrom ?? '0@s.whatsapp.net',
                noteMessage: notes,
                background: data.background ?? {
                    id: 'DEFAULT',
                    placeholderArgb: 0xfff0f0f0
                }
            })
        };
    }

    // Baileys-Neo (NABIL): these builders take no `quoted` argument. sendPreparedMessage injects the
    // quoted contextInfo into the content they return, so a quoted parameter was never read.
    async handleProduct(content, _jid) {
        const {
            title, description, thumbnail, productId, retailerId, url,
            body = '', footer = '', buttons = [],
            priceAmount1000 = null, currencyCode = 'IDR'
        } = content.productMessage;
        let productImage;
        if (Buffer.isBuffer(thumbnail)) {
            const { imageMessage } = await generateWAMessageContent(
                { image: thumbnail },
                { upload: this.waUploadToServer }
            );
            productImage = imageMessage;
        } else if (typeof thumbnail === 'object' && thumbnail.url) {
            const { imageMessage } = await generateWAMessageContent(
                { image: { url: thumbnail.url } },
                { upload: this.waUploadToServer }
            );
            productImage = imageMessage;
        }
        return {
            viewOnceMessage: {
                message: {
                    interactiveMessage: {
                        body: { text: body },
                        footer: { text: footer },
                        header: {
                            title,
                            hasMediaAttachment: true,
                            productMessage: {
                                product: {
                                    productImage,
                                    productId,
                                    title,
                                    description,
                                    currencyCode,
                                    priceAmount1000,
                                    retailerId,
                                    url,
                                    productImageCount: 1
                                },
                                businessOwnerJid: '0@s.whatsapp.net'
                            }
                        },
                        nativeFlowMessage: { buttons }
                    }
                }
            }
        };
    }

    async handleInteractive(content, jid) {
        const {
            title, footer, thumbnail, image, video, document,
            mimetype, fileName, jpegThumbnail,
            externalAdReply,
            buttons = [], nativeFlowMessage, header, body
        } = content.interactiveMessage;
        // Baileys-Neo: accept the proto shape too ({ header: {...}, body: { text }, footer: { text } })
        // and a top-level contextInfo, as the README examples show.
        const contextInfo = content.interactiveMessage.contextInfo || content.contextInfo;
        const bodyText = title ?? (typeof body === 'string' ? body : body?.text) ?? '';
        const footerText = typeof footer === 'string' ? footer : footer?.text || '';
        const headerFields = header && typeof header === 'object' ? header : { title: header || '' };

        let media = null;
        let _mediaType = null;

        if (thumbnail) {
            media = await prepareWAMessageMedia(
                { image: { url: thumbnail } },
                { upload: this.waUploadToServer, jid }
            );
            _mediaType = 'image';
        } else if (image) {
            const src = typeof image === 'object' && image.url
                ? { image: { url: image.url } }
                : { image };
            media = await prepareWAMessageMedia(src, { upload: this.waUploadToServer, jid });
            _mediaType = 'image';
        } else if (video) {
            const src = typeof video === 'object' && video.url
                ? { video: { url: video.url } }
                : { video };
            media = await prepareWAMessageMedia(src, { upload: this.waUploadToServer, jid });
            _mediaType = 'video';
        } else if (document) {
            const docPayload = { document };
            if (jpegThumbnail) {
                docPayload.jpegThumbnail = typeof jpegThumbnail === 'object' && jpegThumbnail.url
                    ? { url: jpegThumbnail.url }
                    : jpegThumbnail;
            }
            media = await prepareWAMessageMedia(docPayload, { upload: this.waUploadToServer, jid });
            if (fileName) media.documentMessage.fileName = fileName;
            if (mimetype) media.documentMessage.mimetype = mimetype;
            _mediaType = 'document';
        }

        const interactiveMessage = {
            body: { text: bodyText },
            footer: { text: footerText }
        };

        // Baileys-Neo: raw (string or object params) or shorthand buttons, with icons
        const flowButtons = buttons?.length ? buttons : nativeFlowMessage?.buttons;
        if (flowButtons?.length || nativeFlowMessage) {
            interactiveMessage.nativeFlowMessage = {
                ...(nativeFlowMessage || {}),
                buttons: toNativeFlowButtons(flowButtons || [])
            };
        }

        interactiveMessage.header = {
            title: '',
            ...headerFields,
            ...(media || {}),
            hasMediaAttachment: media ? true : !!headerFields.hasMediaAttachment
        };

        const finalContextInfo = {};
        if (contextInfo) {
            Object.assign(finalContextInfo, {
                mentionedJid: contextInfo.mentionedJid || [],
                forwardingScore: contextInfo.forwardingScore || 0,
                isForwarded: contextInfo.isForwarded || false,
                ...contextInfo
            });
        }
        if (externalAdReply) {
            finalContextInfo.externalAdReply = {
                title: externalAdReply.title || '',
                body: externalAdReply.body || '',
                mediaType: externalAdReply.mediaType ?? proto.Message.ExternalAdReplyInfo.MediaType.IMAGE,
                thumbnailUrl: externalAdReply.thumbnailUrl || '',
                mediaUrl: externalAdReply.mediaUrl || '',
                sourceUrl: externalAdReply.sourceUrl || '',
                showAdAttribution: externalAdReply.showAdAttribution ?? true,
                renderLargerThumbnail: externalAdReply.renderLargerThumbnail || false,
                ...externalAdReply
            };
        }
        if (Object.keys(finalContextInfo).length > 0) {
            interactiveMessage.contextInfo = finalContextInfo;
        }

        return { interactiveMessage };
    }

    async handleInteractiveButtons(content, _jid) {
        const {
            text, caption, title, subtitle, footer,
            interactiveButtons, hasMediaAttachment,
            image, video, document, mimetype, jpegThumbnail,
            location, product, businessOwnerJid
        } = content;

        const bodyText = text || caption || '';
        // Baileys-Neo: raw or shorthand buttons, with custom icons
        const buttons = toNativeFlowButtons(interactiveButtons);

        let headerContent = {};
        let mediaAttached = typeof hasMediaAttachment === 'boolean' ? hasMediaAttachment : false;

        if (image) {
            const src = typeof image === 'object' && image.url
                ? { image: { url: image.url } }
                : { image };
            const uploaded = await prepareWAMessageMedia(src, { upload: this.waUploadToServer });
            headerContent = { ...uploaded };
            mediaAttached = typeof hasMediaAttachment === 'boolean' ? hasMediaAttachment : true;
        } else if (video) {
            const src = typeof video === 'object' && video.url
                ? { video: { url: video.url } }
                : { video };
            const uploaded = await prepareWAMessageMedia(src, { upload: this.waUploadToServer });
            headerContent = { ...uploaded };
            mediaAttached = typeof hasMediaAttachment === 'boolean' ? hasMediaAttachment : true;
        } else if (document) {
            const docPayload = typeof document === 'object' && document.url
                ? { document: { url: document.url } }
                : { document };
            if (mimetype) docPayload.mimetype = mimetype;
            const uploaded = await prepareWAMessageMedia(docPayload, { upload: this.waUploadToServer });
            if (jpegThumbnail) {
                uploaded.documentMessage.jpegThumbnail = typeof jpegThumbnail === 'string'
                    ? Buffer.from(jpegThumbnail, 'base64')
                    : jpegThumbnail;
            }
            headerContent = { ...uploaded };
            mediaAttached = typeof hasMediaAttachment === 'boolean' ? hasMediaAttachment : true;
        } else if (location) {
            headerContent = {
                locationMessage: {
                    degreesLatitude: location.degressLatitude || location.degreesLatitude || 0,
                    degreesLongitude: location.degressLongitude || location.degreesLongitude || 0,
                    name: location.name || ''
                }
            };
            mediaAttached = typeof hasMediaAttachment === 'boolean' ? hasMediaAttachment : true;
        } else if (product) {
            let productImage;
            if (product.productImage) {
                const imgSrc = typeof product.productImage === 'object' && product.productImage.url
                    ? { image: { url: product.productImage.url } }
                    : { image: product.productImage };
                const uploaded = await prepareWAMessageMedia(imgSrc, { upload: this.waUploadToServer });
                productImage = uploaded.imageMessage;
            }
            headerContent = {
                productMessage: {
                    product: {
                        productImage,
                        productId: product.productId,
                        title: product.title,
                        description: product.description,
                        currencyCode: product.currencyCode || 'IDR',
                        priceAmount1000: product.priceAmount1000,
                        retailerId: product.retailerId,
                        url: product.url,
                        productImageCount: product.productImageCount || 1
                    },
                    businessOwnerJid: businessOwnerJid || '0@s.whatsapp.net'
                }
            };
            mediaAttached = typeof hasMediaAttachment === 'boolean' ? hasMediaAttachment : true;
        }

        const interactiveMessage = {
            body: { text: bodyText },
            footer: { text: footer || '' },
            header: {
                title: title || '',
                subtitle: subtitle || '',
                hasMediaAttachment: mediaAttached,
                ...headerContent
            },
            nativeFlowMessage: { buttons }
        };

        // Baileys-Neo: mentions, contextInfo and ad reply on button messages
        const contextInfo = buildInteractiveContextInfo(content);
        if (contextInfo) {
            interactiveMessage.contextInfo = contextInfo;
        }

        return {
            viewOnceMessage: {
                message: {
                    messageContextInfo: {
                        deviceListMetadata: {},
                        deviceListMetadataVersion: 2,
                        messageSecret: crypto.randomBytes(32)
                    },
                    interactiveMessage
                }
            }
        };
    }

    async handleCarousel(content, _jid) {
        const { interactiveMessage } = content;
        const { body, footer, header, carouselMessage, contextInfo } = interactiveMessage;

        // Baileys-Neo (NABIL): warn on cards without media; the live check showed such carousels as an empty bubble
        const cardsWithoutMedia = getCarouselCardsWithoutMedia(carouselMessage.cards);
        if (cardsWithoutMedia.length) {
            this.config?.logger?.warn?.({ cards: cardsWithoutMedia }, 'carousel cards without an image or video header may not be displayed (WhatsApp Android shows an empty bubble)');
        }
        const processedCards = [];
        for (const card of carouselMessage.cards) {
            const cardMsg = {
                body: card.body || { text: '' },
                footer: card.footer || { text: '' },
                header: { title: card.header?.title || '', subtitle: card.header?.subtitle || '', hasMediaAttachment: false }
            };

            if (card.nativeFlowMessage) {
                cardMsg.nativeFlowMessage = card.nativeFlowMessage;
            }

            if (card.header?.imageMessage || card.header?.videoMessage || card.header?.documentMessage) {
                let headerContent = {};
                let mediaAttached = true;

                if (card.header.imageMessage) {
                    const url = card.header.imageMessage.url || card.header.imageMessage;
                    const src = typeof url === 'string' ? { image: { url } } : { image: url };
                    const uploaded = await prepareWAMessageMedia(src, { upload: this.waUploadToServer });
                    headerContent = { ...uploaded };
                } else if (card.header.videoMessage) {
                    const url = card.header.videoMessage.url || card.header.videoMessage;
                    const src = typeof url === 'string' ? { video: { url } } : { video: url };
                    const uploaded = await prepareWAMessageMedia(src, { upload: this.waUploadToServer });
                    headerContent = { ...uploaded };
                } else if (card.header.documentMessage) {
                    const url = card.header.documentMessage.url || card.header.documentMessage;
                    const src = typeof url === 'string' ? { document: { url } } : { document: url };
                    const uploaded = await prepareWAMessageMedia(src, { upload: this.waUploadToServer });
                    headerContent = { ...uploaded };
                }

                cardMsg.header = {
                    title: card.header?.title || '',
                    subtitle: card.header?.subtitle || '',
                    hasMediaAttachment: mediaAttached,
                    ...headerContent
                };
            }

            processedCards.push(cardMsg);
        }

        const interactiveMsg = {
            body: body || { text: '' },
            footer: footer || { text: '' },
            header: header || { title: '', hasMediaAttachment: false },
            carouselMessage: {
                cards: processedCards,
                messageVersion: carouselMessage.messageVersion || 1,
                carouselCardType: carouselMessage.carouselCardType ?? 1
            }
        };

        if (contextInfo) {
            interactiveMsg.contextInfo = contextInfo;
        }

        return {
            viewOnceMessage: {
                message: {
                    messageContextInfo: {
                        deviceListMetadata: {},
                        deviceListMetadataVersion: 2,
                        messageSecret: crypto.randomBytes(32)
                    },
                    interactiveMessage: interactiveMsg
                }
            }
        };
    }

    async handleAlbum(content, jid, quoted) {
        const array = content.albumMessage || content.album;
        const ctxInfo = content.contextInfo || {};

        const album = await generateWAMessageFromContent(jid, {
            messageContextInfo: {
                messageSecret: crypto.randomBytes(32)
            },
            albumMessage: {
                expectedImageCount: array.filter(a => 'image' in a).length,
                expectedVideoCount: array.filter(a => 'video' in a).length
            }
        }, {
            userJid: jidNormalizedUser(this.sock.authState?.creds?.me?.id || ''),
            quoted,
            upload: this.waUploadToServer
        });

        await this.relay(jid, album);

        for (let item of array) {
            if (ctxInfo && Object.keys(ctxInfo).length > 0 && !item.contextInfo) {
                item = { ...item, contextInfo: ctxInfo };
            }
            const img = await generateWAMessage(jid, item, {
                upload: this.waUploadToServer,
                userJid: jidNormalizedUser(this.sock.authState?.creds?.me?.id || '')
            });
            img.message.messageContextInfo = {
                messageSecret: crypto.randomBytes(32),
                messageAssociation: {
                    associationType: 1,
                    parentMessageKey: album.key
                }
            };
            await this.relay(jid, img);
        }

        return album;
    }

    async handleEvent(content, jid, quoted) {
        const eventData = content.eventMessage;
        const msg = await generateWAMessageFromContent(jid, {
            viewOnceMessage: {
                message: {
                    messageContextInfo: {
                        deviceListMetadata: {},
                        deviceListMetadataVersion: 2,
                        messageSecret: crypto.randomBytes(32)
                    },
                    eventMessage: {
                        isCanceled: eventData.isCanceled || false,
                        name: eventData.name,
                        description: eventData.description,
                        location: eventData.location || {
                            degreesLatitude: 0,
                            degreesLongitude: 0,
                            name: 'Location'
                        },
                        joinLink: eventData.joinLink || '',
                        startTime: typeof eventData.startTime === 'string'
                            ? parseInt(eventData.startTime)
                            : eventData.startTime || Date.now(),
                        endTime: typeof eventData.endTime === 'string'
                            ? parseInt(eventData.endTime)
                            : eventData.endTime || Date.now() + 3600000,
                        extraGuestsAllowed: eventData.extraGuestsAllowed !== false
                    }
                }
            }
        }, {
            quoted,
            userJid: jidNormalizedUser(this.sock.authState?.creds?.me?.id || '')
        });
        await this.relay(jid, msg);
        return msg;
    }

    async handlePollResult(content, jid, quoted) {
        const pollData = content.pollResultMessage;
        const msg = await generateWAMessageFromContent(jid, {
            pollResultSnapshotMessage: {
                name: pollData.name,
                pollVotes: pollData.pollVotes.map(vote => ({
                    optionName: vote.optionName,
                    optionVoteCount: typeof vote.optionVoteCount === 'number'
                        ? vote.optionVoteCount.toString()
                        : vote.optionVoteCount
                }))
            }
        }, {
            quoted,
            userJid: jidNormalizedUser(this.sock.authState?.creds?.me?.id || '')
        });
        await this.relay(jid, msg);
        return msg;
    }

    async handleGroupStory(content, jid, _quoted, options = {}) {
        const storyData = content.groupStatusMessage;
        let waMsgContent;

        if (storyData.message) {
            waMsgContent = storyData;
        } else {
            waMsgContent = await generateWAMessageContent(storyData, { upload: this.waUploadToServer });
        }

        const innerMsg = waMsgContent.message || waMsgContent;
        const msgKey = Object.keys(innerMsg).find(k => innerMsg[k] && typeof innerMsg[k] === 'object');
        if (msgKey) {
            innerMsg[msgKey].contextInfo = innerMsg[msgKey].contextInfo || {};
            innerMsg[msgKey].contextInfo.isGroupStatus = true;
            if (!innerMsg[msgKey].contextInfo.statusSourceType) {
                if (innerMsg.imageMessage) innerMsg[msgKey].contextInfo.statusSourceType = 0;
                else if (innerMsg.videoMessage) innerMsg[msgKey].contextInfo.statusSourceType = 1;
                else if (innerMsg.audioMessage) innerMsg[msgKey].contextInfo.statusSourceType = 3;
                else if (innerMsg.extendedTextMessage) innerMsg[msgKey].contextInfo.statusSourceType = 4;
            }
        }

        const finalMsg = { groupStatusMessageV2: { message: innerMsg } };
        // Baileys-Neo (NABIL): relayed through the single send step; still resolves to the message
        // id in 3.x (a WAMessage, as every other form of sendMessage, in v4)
        const msg = generateWAMessageFromContent(jid, finalMsg, {
            messageId: generateMessageID(),
            userJid: jidNormalizedUser(this.sock.authState?.creds?.me?.id || '')
        });
        return (await this.relay(jid, msg)).key.id;
    }

    /**
     * Post a status and mention users and groups in it.
     * @param {object} content status content (text, image, video, audio)
     * @param {string[]} jids users (PN or LID) and groups to mention
     * @param {{ delayMs?: number }} [options] pause between mention notices (default 2000 ms)
     */
    async sendStatusWhatsApp(content, jids = [], options = {}) {
        const { delayMs = 2000 } = options;
        const userJid = jidNormalizedUser(this.sock.authState.creds.me.id);
        const allUsers = new Set();
        allUsers.add(userJid);

        for (const id of jids) {
            if (isJidGroup(id)) {
                try {
                    // Baileys-Neo: use the group metadata cache first
                    const metadata = (this.config.cachedGroupMetadata && await this.config.cachedGroupMetadata(id))
                        || await this.sock.groupMetadata(id);
                    metadata.participants.forEach(p => allUsers.add(jidNormalizedUser(p.id)));
                } catch (error) {
                    this.config.logger.error(`Error getting metadata for group ${id}: ${error}`);
                }
            } else if (isPnUser(id) || isLidUser(id)) {
                allUsers.add(jidNormalizedUser(id));
            }
        }

        const uniqueUsers = Array.from(allUsers);
        const getRandomHexColor = () => '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');

        const isMedia = content.image || content.video || content.audio;
        const isAudio = !!content.audio;

        const messageContent = { ...content };
        if (isMedia && !isAudio) {
            if (messageContent.text) {
                messageContent.caption = messageContent.text;
                delete messageContent.text;
            }
            delete messageContent.ptt;
            delete messageContent.font;
            delete messageContent.backgroundColor;
            delete messageContent.textColor;
        }
        if (isAudio) {
            delete messageContent.text;
            delete messageContent.caption;
            delete messageContent.font;
            delete messageContent.textColor;
        }

        const font = !isMedia ? content.font || Math.floor(Math.random() * 9) : undefined;
        const textColor = !isMedia ? content.textColor || getRandomHexColor() : undefined;
        const backgroundColor = !isMedia || isAudio ? content.backgroundColor || getRandomHexColor() : undefined;
        const ptt = isAudio ? (typeof content.ptt === 'boolean' ? content.ptt : true) : undefined;

        const msg = await generateWAMessage(STORIES_JID, messageContent, {
            logger: this.config.logger,
            userJid,
            getUrlInfo: (text) =>
                getUrlInfo(text, {
                    thumbnailWidth: this.config.linkPreviewImageThumbnailWidth,
                    fetchOpts: { timeout: 3000, ...(this.config.options || {}) },
                    logger: this.config.logger,
                    uploadImage: this.config.generateHighQualityLinkPreview
                        ? this.waUploadToServer
                        : undefined
                }),
            upload: this.waUploadToServer,
            mediaCache: this.config.mediaCache,
            options: this.config.options,
            font,
            textColor,
            backgroundColor,
            ptt
        });

        await this.relay(STORIES_JID, msg, {
            statusJidList: uniqueUsers,
            additionalNodes: [{
                tag: 'meta',
                attrs: {},
                content: [{
                    tag: 'mentioned_users',
                    attrs: {},
                    content: jids.map(jid => ({
                        tag: 'to',
                        attrs: { jid: jidNormalizedUser(jid) }
                    }))
                }]
            }]
        });

        for (const id of jids) {
            try {
                const normalizedId = jidNormalizedUser(id);
                // Baileys-Neo: LID users get a user mention, not a group mention
                const isPrivate = !isJidGroup(normalizedId);
                const type = isPrivate ? 'statusMentionMessage' : 'groupStatusMentionMessage';

                const protocolMessage = {
                    [type]: {
                        message: {
                            protocolMessage: {
                                key: msg.key,
                                type: 25
                            }
                        }
                    },
                    messageContextInfo: {
                        messageSecret: crypto.randomBytes(32)
                    }
                };

                const statusMsg = await generateWAMessageFromContent(normalizedId, protocolMessage, {
                    userJid: jidNormalizedUser(this.sock.authState?.creds?.me?.id || '')
                });

                await this.relay(normalizedId, statusMsg, {
                    additionalNodes: [{
                        tag: 'meta',
                        attrs: isPrivate
                            ? { is_status_mention: 'true' }
                            : { is_group_status_mention: 'true' }
                    }]
                });

                if (delayMs > 0) await delay(delayMs);
            } catch (error) {
                this.config.logger.error(`Error sending to ${id}: ${error}`);
            }
        }

        return msg;
    }
}
