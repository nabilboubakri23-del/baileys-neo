// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Interop — third-party messaging bridges (BirdyChat, Haiket, …) + privacy controls.

import { makeAIGroupsSocket } from './aigroups.js';
import type { SocketConfig } from '../Types/index.js';

export declare const INTEGRATOR_BIRDYCHAT: 12;
export declare const INTEGRATOR_HAIKET: 13;
export declare const INTEROP_BATCH_MAX: 256;

export type IntegratorStatus = 'active' | 'onboarding' | 'removed';
export type IntegratorIdentifierType = 'email' | 'pn' | 'username';

export type KnownIntegrator = {
    id: number;
    key: string;
    name: string;
    description: string;
};

export declare const KNOWN_INTEGRATORS: Readonly<Record<number, KnownIntegrator>>;

export type InteropIntegrator = {
    id: number;
    name: string;
    key?: string;
    status: IntegratorStatus;
    icon?: string;
    identifierType?: IntegratorIdentifierType;
    optedIn: boolean;
    features: { groupMessaging: boolean };
};

export type InteropExternalUser = {
    externalId: string;
    integratorId: number;
};

export type InteropResolvedUser =
    | {
          jid: string;
          externalId: string;
          normalizedExternalId: string;
          integratorId: number;
          error?: undefined;
      }
    | {
          externalId: string;
          integratorId: number;
          error: { code: number; text: string };
          jid?: undefined;
      };

export type InteropReachabilitySettings = {
    enabled: boolean;
    rawEnabled?: string;
    users: { externalId: string; integratorId: number; jid: string }[];
} | null;

export type InteropInitOptions = {
    autoAcceptTOS?: boolean;
    autoOptIn?: boolean;
    /** Restrict opt-in to these ids; default = all active/onboarding. */
    integratorIds?: number[] | null;
};

export type InteropInitResult = {
    ok: boolean;
    integrators: InteropIntegrator[];
    optedIn: number[];
    errors: { step: string; error: unknown }[];
};

export declare const resolveIntegratorId: (input: number | string) => number | undefined;

export declare const makeInteropSocket: (config: SocketConfig) => ReturnType<typeof makeAIGroupsSocket> & {
    fetchIntegrators: () => Promise<InteropIntegrator[]>;
    acceptInteropTOS: () => Promise<void>;
    optInIntegrators: (integratorIds?: number[]) => Promise<void>;
    optOutIntegrators: (integratorIds?: number[]) => Promise<void>;
    resolveInteropUser: (externalId: string, integratorId: number | string) => Promise<InteropResolvedUser | null>;
    resolveInteropUsers: (users: InteropExternalUser[]) => Promise<InteropResolvedUser[]>;
    getReachabilitySettings: () => Promise<InteropReachabilitySettings>;
    setReachabilitySettings: (users: InteropExternalUser[], enabled?: boolean | string) => Promise<void>;
    blockInteropUser: (jid: string) => Promise<void>;
    unblockInteropUser: (jid: string) => Promise<void>;
    reportInteropSpam: (jid: string, spamFlow?: string) => Promise<void>;
    trustInteropContact: (jid: string) => Promise<void>;
    initInterop: (options?: InteropInitOptions) => Promise<InteropInitResult>;
    listOptedInIntegrators: () => Promise<InteropIntegrator[]>;
    resolveIntegratorId: typeof resolveIntegratorId;
    INTEGRATOR_BIRDYCHAT: typeof INTEGRATOR_BIRDYCHAT;
    INTEGRATOR_HAIKET: typeof INTEGRATOR_HAIKET;
    KNOWN_INTEGRATORS: typeof KNOWN_INTEGRATORS;
    INTEROP_BATCH_MAX: typeof INTEROP_BATCH_MAX;
};

export type InteropSocket = ReturnType<typeof makeInteropSocket>;
