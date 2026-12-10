// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { WAMessage, WAMessageKey, WAMediaUpload } from '../Types/index.js';
import type { WASocket } from '../index.js';

export declare const hashPollOptionImage: (
	optionName: string,
	imageFileSha256: Buffer | Uint8Array
) => Buffer;

export type ImagePollOptionSpec = {
	text: string;
	imageSha256: Buffer | Uint8Array;
};

export type BuildImagePollSpec = {
	name: string;
	options: ImagePollOptionSpec[];
	selectableCount?: number;
	toAnnouncementGroup?: boolean;
	messageSecret?: Uint8Array;
};

export declare const buildImagePollContent: (spec: BuildImagePollSpec) => {
	poll: {
		name: string;
		values: string[];
		selectableCount: number;
		contentType: 'IMAGE';
		optionImageHashes: Buffer[];
		toAnnouncementGroup: boolean;
		messageSecret: Uint8Array;
	};
};

export type SendHDMediaContent = {
	image?: WAMediaUpload;
	video?: WAMediaUpload;
	caption?: string;
	/** Existing parent (standard copy). When omitted, Neo sends the standard copy first. */
	parent?: WAMessage | WAMessageKey;
	/** HD source; defaults to the same image/video as the standard copy. */
	hd?: WAMediaUpload;
};

export declare const sendHDMedia: (
	sock: WASocket,
	jid: string,
	content: SendHDMediaContent,
	options?: object
) => Promise<{ parent: WAMessage; hd: WAMessage }>;

export type SendImagePollOption = {
	text: string;
	image: WAMediaUpload;
	/** Required when image is not a Buffer (url/stream). 32-byte file SHA-256 of the raw image. */
	imageSha256?: Buffer | Uint8Array;
};

export type SendImagePollSpec = {
	name: string;
	options: SendImagePollOption[];
	selectableCount?: number;
	toAnnouncementGroup?: boolean;
	/** Delay between option-image sends (ms). Default 200. */
	delayMs?: number;
};

export declare const sendImagePoll: (
	sock: WASocket,
	jid: string,
	spec: SendImagePollSpec,
	options?: object
) => Promise<{ poll: WAMessage; options: WAMessage[] }>;
