// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
export interface IdentityResolverDependencies {
    signalRepository: {
        lidMapping: {
            getLIDForPN(jid: string): Promise<string | null | undefined>;
            getPNForLID(jid: string): Promise<string | null | undefined>;
        };
    };
    jidDecode: (jid: string) => { user: string; server: string } | undefined;
    jidNormalizedUser: (jid: string) => string;
    isPnUser: (jid: string) => boolean;
    isHostedPnUser: (jid: string) => boolean;
    isLidUser: (jid: string) => boolean;
    isHostedLidUser: (jid: string) => boolean;
    findUserByUsername?: (username: string) => Promise<{ jid: string; contact: boolean } | null>;
    Rift: new (...args: unknown[]) => Error;
}
export interface ResolvedIdentity {
    id: string;
    jid: string;
    phoneNumber?: string;
    lid?: string;
    username?: string;
    isContact?: boolean;
    mention?: string;
    mentionJid?: string;
    name?: string;
    notify?: string;
    verifiedName?: string;
    imgUrl?: string | null;
    status?: string;
    source: 'input' | 'contact' | 'mention' | 'quoted' | 'message-author' | 'username';
    resolved: boolean;
}
export declare const makeIdentityResolver: (dependencies: IdentityResolverDependencies) => (input?: unknown, context?: unknown) => Promise<ResolvedIdentity>;
