// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * HD associations + Image polls — Neo high-level helpers.
 *
 * Toxic requires two manual sendMessage calls (SD then HD with association,
 * or poll then N MEDIA_POLL images). Neo exposes one-shot helpers that:
 *   - compute option image hashes correctly
 *   - wait for parent ack before linking HD / poll images
 *   - emit association.* / image-poll.* events
 *   - use Rift for every validation error
 *   - support LID-safe keys
 */
import { createHash, randomBytes } from 'crypto';
import { Rift } from '../Rift/index.js';
import { sha256 } from './crypto.js';

const isObject = (v) => v !== null && typeof v === 'object';

/**
 * WhatsApp matches a poll option image against optionImageHashes using:
 *   sha256(hex(sha256(optionName)) + base64(fileSha256))
 * This helper produces the digest the protocol expects once you have the
 * image's raw file SHA-256 (32 bytes).
 */
export const hashPollOptionImage = (optionName, imageFileSha256) => {
	if (typeof optionName !== 'string' || !optionName.length) {
		throw new Rift('INVALID_ARGUMENT', 'optionName must be a non-empty string', {
			operation: 'hashPollOptionImage',
			field: 'optionName'
		});
	}
	const fileSha =
		Buffer.isBuffer(imageFileSha256)
			? imageFileSha256
			: imageFileSha256 instanceof Uint8Array
				? Buffer.from(imageFileSha256)
				: null;
	if (!fileSha || fileSha.length !== 32) {
		throw new Rift('INVALID_ARGUMENT', 'imageFileSha256 must be a 32-byte digest', {
			operation: 'hashPollOptionImage',
			field: 'imageFileSha256'
		});
	}
	const nameHashHex = sha256(Buffer.from(optionName, 'utf8')).toString('hex');
	return sha256(Buffer.from(nameHashHex + fileSha.toString('base64'), 'utf8'));
};

/**
 * Build a ready-to-send poll content object for an image poll.
 * Callers still send option images via association: { type: 'MEDIA_POLL', parent }.
 */
export const buildImagePollContent = (spec) => {
	if (!isObject(spec) || typeof spec.name !== 'string' || !spec.name.trim()) {
		throw new Rift('INVALID_ARGUMENT', 'buildImagePollContent: name is required', {
			operation: 'buildImagePollContent',
			field: 'name'
		});
	}
	if (!Array.isArray(spec.options) || spec.options.length < 2) {
		throw new Rift('INVALID_ARGUMENT', 'buildImagePollContent: at least 2 options required', {
			operation: 'buildImagePollContent',
			field: 'options'
		});
	}
	const values = [];
	const optionImageHashes = [];
	for (let i = 0; i < spec.options.length; i++) {
		const opt = spec.options[i];
		if (!isObject(opt) || typeof opt.text !== 'string' || !opt.text.trim()) {
			throw new Rift('INVALID_ARGUMENT', `option[${i}].text must be a non-empty string`, {
				operation: 'buildImagePollContent',
				field: `options[${i}].text`
			});
		}
		values.push(opt.text);
		optionImageHashes.push(hashPollOptionImage(opt.text, opt.imageSha256));
	}
	const selectable =
		typeof spec.selectableCount === 'number' ? spec.selectableCount : 1;
	if (selectable < 0 || selectable > values.length) {
		throw new Rift(
			'INVALID_ARGUMENT',
			`selectableCount must be between 0 and ${values.length}`,
			{ operation: 'buildImagePollContent', field: 'selectableCount' }
		);
	}
	return {
		poll: {
			name: spec.name.trim(),
			values,
			selectableCount: selectable,
			contentType: 'IMAGE',
			optionImageHashes,
			toAnnouncementGroup: !!spec.toAnnouncementGroup,
			messageSecret: spec.messageSecret || randomBytes(32)
		}
	};
};

/**
 * One-shot: send a standard image/video, then its HD twin linked with the
 * official HD association. Waits for the parent server ack the same way
 * sendMessage does for association children.
 */
export const sendHDMedia = async (sock, jid, content, options = {}) => {
	if (!sock?.sendMessage) {
		throw new Rift('INVALID_ARGUMENT', 'sendHDMedia requires a live socket', {
			operation: 'sendHDMedia'
		});
	}
	if (!jid || typeof jid !== 'string') {
		throw new Rift('INVALID_ARGUMENT', 'jid is required', {
			operation: 'sendHDMedia',
			field: 'jid'
		});
	}
	if (!isObject(content)) {
		throw new Rift('INVALID_ARGUMENT', 'content is required', {
			operation: 'sendHDMedia',
			field: 'content'
		});
	}

	const hasImage = content.image != null;
	const hasVideo = content.video != null;
	if (hasImage === hasVideo) {
		throw new Rift(
			'INVALID_ARGUMENT',
			'sendHDMedia: provide exactly one of image or video for the standard copy',
			{ operation: 'sendHDMedia', field: 'content' }
		);
	}

	const mediaKey = hasImage ? 'image' : 'video';
	const standardPayload = {
		[mediaKey]: content[mediaKey],
		...(content.caption != null ? { caption: content.caption } : {})
	};

	const parent =
		content.parent && (content.parent.key || content.parent.id)
			? content.parent.key
				? content.parent
				: { key: content.parent }
			: await sock.sendMessage(jid, standardPayload, options);

	const parentKey = parent.key || parent;
	if (!parentKey?.id) {
		throw new Rift('INVALID_ARGUMENT', 'parent message key is missing an id', {
			operation: 'sendHDMedia',
			field: 'parent'
		});
	}

	const hdSource = content.hd != null ? content.hd : content[mediaKey];
	const hdPayload = {
		[mediaKey]: hdSource,
		association: { type: 'HD', parent: parentKey }
	};

	const hdMsg = await sock.sendMessage(jid, hdPayload, options);

	try {
		sock.ev?.emit?.('association.hd.sent', {
			jid,
			parentKey,
			hdKey: hdMsg.key,
			mediaType: mediaKey
		});
	} catch {
		/* never break the send path */
	}

	return { parent: parent.key ? parent : { key: parentKey }, hd: hdMsg };
};

/**
 * One-shot image poll: builds hashes, sends the poll, then attaches each
 * option image with MEDIA_POLL association (after parent ack).
 */
export const sendImagePoll = async (sock, jid, spec, options = {}) => {
	if (!sock?.sendMessage) {
		throw new Rift('INVALID_ARGUMENT', 'sendImagePoll requires a live socket', {
			operation: 'sendImagePoll'
		});
	}
	if (!jid || typeof jid !== 'string') {
		throw new Rift('INVALID_ARGUMENT', 'jid is required', {
			operation: 'sendImagePoll',
			field: 'jid'
		});
	}
	if (!isObject(spec) || !Array.isArray(spec.options) || spec.options.length < 2) {
		throw new Rift('INVALID_ARGUMENT', 'at least 2 options with text + image are required', {
			operation: 'sendImagePoll',
			field: 'options'
		});
	}

	const prepared = [];
	for (let i = 0; i < spec.options.length; i++) {
		const opt = spec.options[i];
		if (!isObject(opt) || typeof opt.text !== 'string' || !opt.text.trim()) {
			throw new Rift('INVALID_ARGUMENT', `options[${i}].text is required`, {
				operation: 'sendImagePoll',
				field: `options[${i}].text`
			});
		}
		if (opt.image == null) {
			throw new Rift('INVALID_ARGUMENT', `options[${i}].image is required`, {
				operation: 'sendImagePoll',
				field: `options[${i}].image`
			});
		}
		let imageSha256 = opt.imageSha256;
		if (!imageSha256) {
			if (Buffer.isBuffer(opt.image)) {
				imageSha256 = createHash('sha256').update(opt.image).digest();
			} else if (opt.image instanceof Uint8Array) {
				imageSha256 = createHash('sha256').update(Buffer.from(opt.image)).digest();
			} else {
				throw new Rift(
					'INVALID_ARGUMENT',
					`options[${i}].imageSha256 is required when image is not a Buffer (e.g. url/stream). Compute file SHA-256 of the raw image bytes.`,
					{ operation: 'sendImagePoll', field: `options[${i}].imageSha256` }
				);
			}
		}
		prepared.push({ text: opt.text.trim(), image: opt.image, imageSha256 });
	}

	const pollContent = buildImagePollContent({
		name: spec.name,
		options: prepared.map((p) => ({ text: p.text, imageSha256: p.imageSha256 })),
		selectableCount: spec.selectableCount,
		toAnnouncementGroup: spec.toAnnouncementGroup
	});

	const pollMsg = await sock.sendMessage(jid, pollContent, options);
	const parentKey = pollMsg.key;
	const delayMs =
		typeof spec.delayMs === 'number' && spec.delayMs >= 0 ? spec.delayMs : 200;
	const optionMessages = [];

	for (let i = 0; i < prepared.length; i++) {
		const p = prepared[i];
		const child = await sock.sendMessage(
			jid,
			{
				image: p.image,
				caption: p.text,
				association: { type: 'MEDIA_POLL', parent: parentKey }
			},
			options
		);
		optionMessages.push(child);
		try {
			sock.ev?.emit?.('image-poll.option.sent', {
				jid,
				pollKey: parentKey,
				optionIndex: i,
				optionText: p.text,
				key: child.key
			});
		} catch {
			/* ignore */
		}
		if (i < prepared.length - 1 && delayMs > 0) {
			await new Promise((r) => setTimeout(r, delayMs));
		}
	}

	try {
		sock.ev?.emit?.('image-poll.sent', {
			jid,
			pollKey: parentKey,
			optionCount: optionMessages.length
		});
	} catch {
		/* ignore */
	}

	return { poll: pollMsg, options: optionMessages };
};
