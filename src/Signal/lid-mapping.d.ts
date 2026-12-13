// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { LIDMapping, SignalKeyStoreWithTransaction } from '../Types/index.js';
import type { ILogger } from '../Utils/logger.js';
/** Options of a PN to LID lookup. */
export interface LIDLookupOptions {
    /** Ask the server (USync) for mappings the store does not hold. Default true. */
    useUSync?: boolean;
}
export declare class LIDMappingStore {
    private readonly mappingCache;
    private readonly keys;
    private readonly logger;
    private pnToLIDFunc?;
    private readonly inflightLIDLookups;
    private readonly inflightPNLookups;
    constructor(keys: SignalKeyStoreWithTransaction, logger: ILogger, pnToLIDFunc?: (jids: string[]) => Promise<LIDMapping[] | undefined>);
    storeLIDPNMappings(pairs: LIDMapping[]): Promise<void>;
    /** `useUSync: false` reads the local store and cache only, never the server. */
    getLIDForPN(pn: string, options?: LIDLookupOptions): Promise<string | null>;
    /** `useUSync: false` reads the local store and cache only, never the server. */
    getLIDsForPNs(pns: string[], options?: LIDLookupOptions): Promise<LIDMapping[] | null>;
    private _getLIDsForPNsImpl;
    getPNForLID(lid: string): Promise<string | null>;
    getPNsForLIDs(lids: string[]): Promise<LIDMapping[] | null>;
    private _getPNsForLIDsImpl;
    /**
     * Close the cache and release resources
     */
    close(): void;
}
