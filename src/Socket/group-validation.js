/**
 * Baileys-Neo group and community argument checks.
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 *
 * Each check throws a 400 Rift that names the method and the argument, so a wrong call fails
 * before a stanza is sent instead of coming back as an unexplained server error.
 */
import { Rift } from '../Rift/index.js';
import { getBinaryNodeChild, getBinaryNodeChildren, isHostedLidUser, isHostedPnUser, isJidGroup, isLidUser, isPnUser, jidDecode } from '../WABinary/index.js';
export const PARTICIPANT_ACTIONS = ['add', 'remove', 'promote', 'demote'];
export const REQUEST_ACTIONS = ['approve', 'reject'];
export const GROUP_SETTINGS = ['announcement', 'not_announcement', 'locked', 'unlocked'];
export const MEMBER_ADD_MODES = ['admin_add', 'all_member_add'];
export const JOIN_APPROVAL_MODES = ['on', 'off'];
const fail = (method, message) => {
    throw new Rift('INVALID_ARGUMENT', `${method}: ${message}`, { operation: method });
};
const failJid = (method, message, field) => {
    throw new Rift('INVALID_JID', `${method}: ${message}`, { operation: method, field });
};
/** A group jid (`...@g.us`). */
export const assertGroupJid = (method, jid, name = 'jid') => {
    if (typeof jid !== 'string' || !isJidGroup(jid) || !jidDecode(jid)?.user) {
        failJid(method, `${name} must be a group jid (…@g.us), got ${String(jid)}`, name);
    }
};
/** A non-empty list of user jids (phone number or LID). */
export const assertParticipants = (method, participants) => {
    if (!Array.isArray(participants) || participants.length === 0) {
        fail(method, 'participants must be a non-empty array of user jids');
    }
    const invalid = participants.filter(jid => typeof jid !== 'string' || !(isPnUser(jid) || isLidUser(jid)));
    if (invalid.length) {
        failJid(method, `not a user jid: ${invalid.map(String).join(', ')}`, 'participants');
    }
};
/** A participant list that may be empty (group creation). */
export const assertOptionalParticipants = (method, participants) => {
    if (participants === undefined || (Array.isArray(participants) && participants.length === 0)) {
        return;
    }
    assertParticipants(method, participants);
};
/** One of `allowed`. */
export const assertOneOf = (method, name, value, allowed) => {
    if (!allowed.includes(value)) {
        fail(method, `${name} must be one of ${allowed.map(v => `'${v}'`).join(', ')}, got ${String(value)}`);
    }
};
/** A non-empty text. */
export const assertText = (method, name, value) => {
    if (typeof value !== 'string' || !value.trim()) {
        fail(method, `${name} must be a non-empty string`);
    }
};
/** A disappearing-message timer in seconds: 0 turns it off. */
export const assertExpiration = (method, value) => {
    if (!Number.isInteger(value) || value < 0) {
        fail(method, `expiration must be a whole number of seconds (0 turns it off), got ${String(value)}`);
    }
};
/**
 * The invite code alone. Accepts the code or a link such as https://chat.whatsapp.com/CODE.
 */
export const normalizeInviteCode = (method, code) => {
    if (typeof code !== 'string') {
        fail(method, 'code must be an invite code or link');
    }
    const trimmed = code.trim();
    const fromLink = trimmed.match(/^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]+)\/?(?:[?#].*)?$/);
    const result = fromLink ? fromLink[1] : trimmed;
    if (!/^[A-Za-z0-9]+$/.test(result)) {
        fail(method, `not an invite code or link: ${code}`);
    }
    return result;
};
/** An invite message received in a chat (`groupInviteMessage`). */
export const assertInviteMessage = (method, inviteMessage) => {
    if (!inviteMessage || typeof inviteMessage !== 'object') {
        fail(method, 'inviteMessage must be the received groupInviteMessage');
    }
    assertGroupJid(method, inviteMessage.groupJid, 'inviteMessage.groupJid');
    if (!inviteMessage.inviteCode) {
        fail(method, 'inviteMessage has no invite code; it may have expired');
    }
};
/**
 * One participant of a group or community node, with its phone number and LID when the server
 * sends both forms.
 */
export const parseGroupParticipant = ({ attrs }) => ({
    id: attrs.jid,
    phoneNumber: (isLidUser(attrs.jid) || isHostedLidUser(attrs.jid)) && (isPnUser(attrs.phone_number) || isHostedPnUser(attrs.phone_number)) ? attrs.phone_number : undefined,
    lid: (isPnUser(attrs.jid) || isHostedPnUser(attrs.jid)) && (isLidUser(attrs.lid) || isHostedLidUser(attrs.lid)) ? attrs.lid : undefined,
    username: attrs.participant_username || attrs.username || undefined,
    admin: (attrs.type || null)
});
/**
 * The result of a participant change: one entry per participant, `status` '200' or the
 * server's error code.
 */
export const parseParticipantResults = (result, parentTag, actionTag) => {
    const parent = parentTag ? getBinaryNodeChild(result, parentTag) : result;
    const node = getBinaryNodeChild(parent, actionTag);
    return getBinaryNodeChildren(node, 'participant');
};
