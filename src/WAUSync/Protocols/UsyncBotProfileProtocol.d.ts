// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { USyncQueryProtocol } from '../../Types/USync.js';
import { type BinaryNode } from '../../WABinary/index.js';
import { USyncUser } from '../USyncUser.js';
export type BotProfileCommand = {
    name: string;
    description: string;
};
export type BotProfileInfo = {
    jid: string;
    name: string;
    attributes: string;
    description: string;
    category: string;
    isDefault: boolean;
    prompts: string[];
    personaId: string;
    commands: BotProfileCommand[];
    commandsDescription: string;
};
export declare class USyncBotProfileProtocol implements USyncQueryProtocol {
    name: string;
    getQueryElement(): BinaryNode;
    getUserElement(user: USyncUser): BinaryNode;
    /** `null` for a bot without a public profile (an empty `<bot/>`); the USync result then has no `bot` key. */
    parser(node: BinaryNode): BotProfileInfo | null;
}
