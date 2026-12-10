// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo LID / PN pairs.
 *
 * WhatsApp names a user by phone number (PN, `@s.whatsapp.net`) or by LID (`@lid`). Group
 * metadata and group notifications often carry both for the same user; these helpers collect
 * those pairs so the socket can store them in the LID mapping store (`signalRepository.lidMapping`)
 * and emit `lid-mapping.update`, as it already does for pairs learned from usync and messages.
 *
 *   collectLidPnPairs([{ lid: '1@lid', pn: '212600000000@s.whatsapp.net' }]) // [{ lid, pn }]
 */
import { isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidNormalizedUser } from '../WABinary/jid-utils.js';
import { getBinaryNodeChildren } from '../WABinary/generic-utils.js';

/** Valid, de-duplicated `{ lid, pn }` pairs (device parts removed); a pair given in either order is accepted. */
export const collectLidPnPairs = (candidates) => {
    const pairs = new Map();
    for (const candidate of candidates || []) {
        if (!candidate)
            continue;
        let { lid, pn } = candidate;
        const isPn = (jid) => isPnUser(jid) || isHostedPnUser(jid);
        const isLid = (jid) => isLidUser(jid) || isHostedLidUser(jid);
        if (isPn(lid) && isLid(pn))
            [lid, pn] = [pn, lid];
        const isNormalPair = isLidUser(lid) && isPnUser(pn);
        const isHostedPair = isHostedLidUser(lid) && isHostedPnUser(pn);
        if (!isNormalPair && !isHostedPair)
            continue;
        lid = jidNormalizedUser(lid);
        pn = jidNormalizedUser(pn);
        pairs.set(`${lid}|${pn}`, { lid, pn });
    }
    return [...pairs.values()];
};

/** Pairs named by group metadata: the owner, the subject and description owners, and every participant. */
export const getGroupMetadataLidPnPairs = (metadata) => {
    if (!metadata)
        return [];
    const candidates = [
        { lid: metadata.owner, pn: metadata.ownerPn },
        { lid: metadata.subjectOwner, pn: metadata.subjectOwnerPn },
        { lid: metadata.descOwner, pn: metadata.descOwnerPn }
    ];
    for (const participant of metadata.participants || []) {
        candidates.push({ lid: participant.id, pn: participant.phoneNumber });
        candidates.push({ lid: participant.lid, pn: participant.id });
    }
    return collectLidPnPairs(candidates);
};

/**
 * Pairs named by a `w:gp2` group notification: the acting participant (`participant` and
 * `participant_pn`) and each affected `<participant>` (`jid` with `phone_number` or `lid`).
 */
export const getGroupNotificationLidPnPairs = (node) => {
    if (!node?.attrs)
        return [];
    const candidates = [{ lid: node.attrs.participant, pn: node.attrs.participant_pn }];
    for (const child of Array.isArray(node.content) ? node.content : []) {
        for (const { attrs } of getBinaryNodeChildren(child, 'participant')) {
            candidates.push({ lid: attrs.jid, pn: attrs.phone_number });
            candidates.push({ lid: attrs.lid, pn: attrs.jid });
        }
    }
    return collectLidPnPairs(candidates);
};
