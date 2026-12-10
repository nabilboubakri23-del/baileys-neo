// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// AI Groups — WhatsApp groups with an AI bot participant.

import { makeCommunitiesSocket } from './communities.js'
import type { GroupMetadata, GroupParticipant, ParticipantAction, SocketConfig } from '../Types/index.js'
import type { BinaryNode } from '../WABinary/index.js'

export declare const DEFAULT_AI_BOT_USER: string
export declare const isAiBotJid: (jid: string) => boolean

export type AIGroupCreateOptions = {
	ephemeralExpiration?: number
	memberAddMode?: string
	memberShareGroupHistoryMode?: string
	memberLinkMode?: string
	autoAddBot?: boolean
	botUser?: string
}

export type AIGroupMetadata = GroupMetadata & {
	isAIGroup: true
	hasAiBot?: boolean
	bot?: unknown
}

export declare const makeAIGroupsSocket: (config: SocketConfig) => ReturnType<typeof makeCommunitiesSocket> & {
	aiGroupMetadata: (jid: string) => Promise<AIGroupMetadata>
	aiGroupCreate: (
		subject: string,
		participants?: string[],
		options?: AIGroupCreateOptions
	) => Promise<AIGroupMetadata>
	aiGroupAddBot: (jid: string, botUser?: string) => Promise<{ status: string; jid: string | undefined }[]>
	aiGroupRemoveBot: (jid: string, botUser?: string) => Promise<{ status: string; jid: string | undefined; content: BinaryNode }[]>
	aiGroupLeave: (id: string) => Promise<void>
	aiGroupParticipantsUpdate: (
		jid: string,
		participants: string[],
		action: ParticipantAction
	) => Promise<{ status: string; jid: string | undefined; content: BinaryNode }[]>
	aiGroupUpdateSubject: (jid: string, subject: string) => Promise<void>
	aiGroupInviteCode: (jid: string) => Promise<string | undefined>
	aiGroupRevokeInvite: (jid: string) => Promise<string | undefined>
	aiGroupAcceptInvite: (code: string) => Promise<string | undefined>
	aiGroupSettingUpdate: (
		jid: string,
		setting: 'announcement' | 'not_announcement' | 'locked' | 'unlocked'
	) => Promise<void>
	aiGroupToggleEphemeral: (jid: string, ephemeralExpiration?: number) => Promise<void>
	aiGroupHasBot: (jid: string) => Promise<boolean>
	aiGroupListBots: (jid: string) => Promise<GroupParticipant[]>
}

export declare const extractAIGroupMetadata: (result: BinaryNode) => AIGroupMetadata
export type AIGroupsSocket = ReturnType<typeof makeAIGroupsSocket>
