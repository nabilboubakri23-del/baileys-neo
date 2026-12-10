// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Group Status + Channel Status — typed API surface.

import type { proto } from '#vendor/protococktail';
import type { AnyMessageContent, SocketConfig, WAMessage, WAMessageKey, WAMediaUpload } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
import type { makeIOSCompatSocket } from './ios-compat.js';

export declare const StatusSourceType: {
    readonly IMAGE: 0;
    readonly VIDEO: 1;
    readonly AUDIO: 3;
    readonly TEXT: 4;
};

export declare const StatusAttributionType: {
    readonly GROUP_STATUS: 1;
    readonly MUSIC: 2;
};

export declare const MediaKeyDomainE2EE: 1;

export type GroupStatusOptions = {
    backgroundColor?: number;
    font?: number;
    /** Override auto-detected status source type. */
    statusSourceType?: number;
    /** Delay between posts when using sendGroupStatusBatch (ms). Default 750. */
    delayMs?: number;
};

export type GroupMusicStatusMusic = {
    songId: string;
    title: string;
    author: string;
    artistAttribution?: string;
    isExplicit?: boolean;
    songStartTimeInMs?: number;
    derivedContentStartTimeInMs?: number;
    /** Playback overlap / clip length in ms. */
    durationMs?: number;
    overlapDurationInMs?: number;
    artworkDirectPath?: string;
    artworkUrl?: string;
    artworkSha256?: Uint8Array | Buffer | string;
    /** Alias of artworkSha256. */
    sha?: Uint8Array | Buffer | string;
    artworkEncSha256?: Uint8Array | Buffer | string;
    artworkMediaKey?: Uint8Array | Buffer | string;
    /** Alias of artworkMediaKey. */
    mediaKey?: Uint8Array | Buffer | string;
};

export type GroupMusicStatusContent = {
    video: WAMediaUpload;
    caption?: string;
    music: GroupMusicStatusMusic;
};

export type ChannelStatusOptions = {
    backgroundColor?: number;
    font?: number;
    /** Stanza type attribute (default "text"). */
    type?: string;
};

export type ChannelStatus = {
    id: string;
    channelJid: string;
    type: string;
    serverId?: string;
    messageTimestamp: number;
    offline?: boolean;
    text?: string;
    backgroundArgb?: number;
    font?: number;
    message?: proto.IMessage;
};

export type ChannelStatusSent = {
    id: string;
    channelJid: string;
    message: proto.IMessage;
};

export type GroupStatusBatchResult = { jid: string; ok: true; message: WAMessage; id: string } | { jid: string; ok: false; error: unknown };

export declare const decodeChannelStatus: (node: BinaryNode) => ChannelStatus | undefined;

export declare const makeGroupStatusSocket: (config: SocketConfig) => ReturnType<typeof makeIOSCompatSocket> & {
    sendGroupStatus: (jid: string, content: AnyMessageContent, options?: GroupStatusOptions) => Promise<WAMessage>;
    sendGroupMusicStatus: (jid: string, content: GroupMusicStatusContent, options?: GroupStatusOptions) => Promise<WAMessage>;
    deleteGroupStatus: (jid: string, key: Pick<WAMessageKey, 'id' | 'participant' | 'fromMe'>) => Promise<void>;
    sendGroupStatusBatch: (jids: string[], content: AnyMessageContent, options?: GroupStatusOptions) => Promise<GroupStatusBatchResult[]>;
    sendChannelStatus: (jid: string, content: AnyMessageContent, options?: ChannelStatusOptions) => Promise<ChannelStatusSent>;
    decodeChannelStatus: typeof decodeChannelStatus;
};

export type GroupStatusSocket = ReturnType<typeof makeGroupStatusSocket>;
