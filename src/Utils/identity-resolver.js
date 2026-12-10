// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Resolve WhatsApp user identities from message targets, contacts and known LID/PN mappings.
 * This module deliberately does not infer a phone number from a LID or invent unavailable
 * profile fields. It is a socket-scoped resolver because mappings belong to the auth state.
 */

/**
 * @param {{
 *   signalRepository: { lidMapping: { getLIDForPN(jid: string): Promise<string | null>, getPNForLID(jid: string): Promise<string | null> } },
 *   jidDecode: (jid: string) => { user: string, server: string } | undefined,
 *   jidNormalizedUser: (jid: string) => string,
 *   isPnUser: (jid: string) => boolean,
 *   isHostedPnUser: (jid: string) => boolean,
 *   isLidUser: (jid: string) => boolean,
 *   isHostedLidUser: (jid: string) => boolean,
 *   findUserByUsername?: (username: string) => Promise<{ jid: string; contact: boolean } | null>,
 *   Rift: new (...args: any[]) => Error
 * }} dependencies
 */
export const makeIdentityResolver = ({ signalRepository, jidDecode, jidNormalizedUser, isPnUser, isHostedPnUser, isLidUser, isHostedLidUser, findUserByUsername, Rift }) => {
    return async (input, context) => {
        const isMessage = (value) => Boolean(value && typeof value === 'object' && value.key);
        const source = isMessage(input) ? input : context;
        const contact = input && typeof input === 'object' && !isMessage(input) ? input : undefined;
        const key = source?.key;
        const cleanUsername = (value) => typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() || undefined : undefined;
        const readContextInfo = (root) => {
            const visited = new WeakSet();
            const visit = (value, depth = 0) => {
                if (!value || typeof value !== 'object' || depth > 12 || visited.has(value)) return undefined;
                visited.add(value);
                if (value.contextInfo && typeof value.contextInfo === 'object') return value.contextInfo;
                for (const child of Object.values(value)) {
                    const found = visit(child, depth + 1);
                    if (found) return found;
                }
                return undefined;
            };
            return visit(root);
        };
        const contextInfo = readContextInfo(source?.message);
        const mentions = Array.isArray(contextInfo?.mentionedJid) ? contextInfo.mentionedJid : [];
        const rawInput = typeof input === 'string' ? input.trim() : undefined;
        let target = rawInput;
        let sourceKind = contact ? 'contact' : rawInput ? 'input' : undefined;
        let username = cleanUsername(contact?.username);
        let isContact;

        if (contact) {
            target = contact.id || contact.jid || contact.lid || contact.phoneNumber;
        }

        if (!target || target.startsWith('@')) {
            const token = cleanUsername(target);
            let matched;
            if (token) {
                const digits = token.replace(/\D/g, '');
                const numericToken = /^[+\d\s().-]+$/.test(token) && digits.length > 0;
                if (numericToken) {
                    matched = mentions.find((jid) => {
                        const decoded = typeof jid === 'string' ? jidDecode(jid) : undefined;
                        return decoded?.user === digits;
                    });
                    if (!matched) {
                        for (const jid of mentions) {
                            if (!jid || (!isLidUser(jid) && !isHostedLidUser(jid))) continue;
                            const pn = await signalRepository.lidMapping.getPNForLID(jid);
                            if (pn && jidDecode(pn)?.user === digits) {
                                matched = jid;
                                break;
                            }
                        }
                    }
                }
                if (!matched && cleanUsername(key?.participantUsername) === token) {
                    matched = key.participant || key.participantAlt;
                    username = token;
                    sourceKind = 'username';
                }
                if (!matched && cleanUsername(key?.remoteJidUsername) === token) {
                    matched = key.remoteJid || key.remoteJidAlt;
                    username = token;
                    sourceKind = 'username';
                }
                // A single mention can identify a custom textual @username, but must
                // never override an explicit numeric target that did not match it.
                if (!matched && !numericToken && mentions.length === 1) matched = mentions[0];
                if (!matched && !numericToken && mentions.length !== 1 && findUserByUsername) {
                    const result = await findUserByUsername(token);
                    if (result?.jid) {
                        matched = result.jid;
                        sourceKind = 'username';
                        username = token;
                        isContact = result.contact;
                    }
                }
                if (!matched && numericToken) {
                    target = digits + '@s.whatsapp.net';
                    sourceKind = 'input';
                }
            }
            if (matched) {
                target = matched;
                if (sourceKind !== 'username') sourceKind = 'mention';
            } else if (!target && contextInfo?.quotedMessage) {
                target = contextInfo.participant || contextInfo.participantAlt || contextInfo.remoteJid || contextInfo.remoteJidAlt;
                sourceKind = 'quoted';
                username ||= cleanUsername(contextInfo.participantUsername || contextInfo.remoteJidUsername);
            } else if (!target && mentions.length === 1) {
                target = mentions[0];
                sourceKind = 'mention';
            } else if (!target && key) {
                target = key.participant || key.participantAlt || key.remoteJid || key.remoteJidAlt;
                sourceKind = 'message-author';
                username ||= cleanUsername(key.participantUsername || key.remoteJidUsername);
            }
        }

        if (typeof target !== 'string' || !target.trim()) {
            throw new Rift('INVALID_ARGUMENT', 'resolveIdentity needs a phone number, user JID, mention, contact, or message', { operation: 'resolveIdentity', field: 'id' });
        }

        const normalizeCandidate = (value) => {
            if (typeof value !== 'string' || !value.trim()) return undefined;
            const candidate = value.trim();
            if (!candidate.includes('@')) {
                const digits = candidate.replace(/^\+/, '').replace(/[\s().-]/g, '');
                return /^[1-9]\d{6,14}$/.test(digits) ? `${digits}@s.whatsapp.net` : undefined;
            }
            return jidDecode(candidate) ? jidNormalizedUser(candidate) : undefined;
        };

        const normalizedTarget = normalizeCandidate(target);
        if (!normalizedTarget) {
            throw new Rift('INVALID_JID', `resolveIdentity could not resolve a WhatsApp user from ${target}`, { operation: 'resolveIdentity', field: 'id' });
        }

        const authorJids = [key?.participantAlt, key?.participant, key?.remoteJidAlt, key?.remoteJid]
            .map(normalizeCandidate).filter(Boolean);
        const usernameMatchesMessageAuthor = sourceKind === 'username' && authorJids.includes(normalizedTarget);
        const candidates = [normalizedTarget];
        if (contact) {
            candidates.push(contact.lid, contact.phoneNumber, contact.jid, contact.id);
        } else if (sourceKind === 'quoted') {
            // Never combine a quoted sender's LID with the command sender's PN.
            // Only the quoted context's own primary/alternate identifiers are aliases.
            candidates.push(contextInfo?.participantAlt, contextInfo?.participant, contextInfo?.remoteJidAlt, contextInfo?.remoteJid);
        } else if (sourceKind === 'message-author' || usernameMatchesMessageAuthor) {
            // A username matched to this message's own author can safely reuse its alternate JID.
            candidates.push(key?.participantAlt, key?.participant, key?.remoteJidAlt, key?.remoteJid);
        }
        let phoneNumber;
        let lid;
        for (const candidate of candidates) {
            const jid = normalizeCandidate(candidate);
            if (!jid) continue;
            if (isPnUser(jid) || isHostedPnUser(jid)) phoneNumber ||= jid;
            else if (isLidUser(jid) || isHostedLidUser(jid)) lid ||= jid;
            if (phoneNumber && lid) break;
        }

        if (phoneNumber && !lid) {
            const mapped = await signalRepository.lidMapping.getLIDForPN(phoneNumber);
            if (mapped) lid = jidNormalizedUser(mapped);
        } else if (lid && !phoneNumber) {
            const mapped = await signalRepository.lidMapping.getPNForLID(lid);
            if (mapped) phoneNumber = jidNormalizedUser(mapped);
        }

        const decoded = jidDecode(normalizedTarget);
        if (!decoded || (!isPnUser(normalizedTarget) && !isHostedPnUser(normalizedTarget) && !isLidUser(normalizedTarget) && !isHostedLidUser(normalizedTarget))) {
            throw new Rift('INVALID_JID', `resolveIdentity needs a phone number or LID user jid, got ${target}`, { operation: 'resolveIdentity', field: 'id' });
        }
        const phoneDigits = phoneNumber ? jidDecode(phoneNumber)?.user : undefined;
        const isMessageAuthor = sourceKind === 'message-author' || authorJids.includes(normalizedTarget);
        return {
            id: normalizedTarget,
            jid: normalizedTarget,
            phoneNumber,
            lid,
            username,
            isContact,
            mention: phoneDigits ? `@${phoneDigits}` : undefined,
            mentionJid: phoneNumber || lid,
            name: contact?.name || (isMessageAuthor ? source?.pushName : undefined),
            notify: contact?.notify,
            verifiedName: contact?.verifiedName,
            imgUrl: contact?.imgUrl,
            status: contact?.status,
            source: sourceKind || 'input',
            resolved: Boolean(phoneNumber || lid)
        };
    };
};
