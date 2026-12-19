// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { LRUCache } from '#vendor/lru-cache';
import { isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidDecode, jidEncode, jidNormalizedUser, WAJIDDomains } from '../WABinary/index.js';
import { isValidMappingJid } from '../WABinary/jid-utils.js';
const LID_CACHE_TTL = 3 * 24 * 60 * 60 * 1000; // 3 days
const PRIMARY_DEVICE = 0;
const encodeMappingJid = (user, server, device) => jidEncode(user, server, device > PRIMARY_DEVICE ? device : undefined);
const pnMappingKey = (pnUser, hosted) => hosted ? `${pnUser}@hosted` : pnUser;
const lidReverseMappingKey = (lidUser, hosted) => hosted ? `${lidUser}@hosted.lid_reverse` : `${lidUser}_reverse`;
const pnCacheKey = (pnUser, hosted) => `pn:${hosted ? 'hosted:' : ''}${pnUser}`;
const lidCacheKey = (lidUser, hosted) => `lid:${hosted ? 'hosted:' : ''}${lidUser}`;
export class LIDMappingStore {
    constructor(keys, logger, pnToLIDFunc) {
        this.mappingCache = new LRUCache({
            ttl: LID_CACHE_TTL,
            ttlAutopurge: true,
            updateAgeOnGet: true
        });
        this.inflightLIDLookups = new Map();
        this.inflightPNLookups = new Map();
        this.keys = keys;
        this.pnToLIDFunc = pnToLIDFunc;
        this.logger = logger;
    }
    async storeLIDPNMappings(pairs) {
        if (pairs.length === 0)
            return;
        const validatedPairs = [];
        for (const { lid, pn } of pairs) {
            const validJids = isValidMappingJid(lid) && isValidMappingJid(pn);
            const validNormalPair = (isLidUser(lid) && isPnUser(pn)) || (isPnUser(lid) && isLidUser(pn));
            const validHostedPair = (isHostedLidUser(lid) && isHostedPnUser(pn)) || (isHostedPnUser(lid) && isHostedLidUser(pn));
            if (!validJids || !(validNormalPair || validHostedPair)) {
                this.logger.warn(`Invalid LID-PN mapping: ${lid}, ${pn}`);
                continue;
            }
            const lidDecoded = jidDecode(lid);
            const pnDecoded = jidDecode(pn);
            if (!lidDecoded || !pnDecoded)
                continue;
            const hosted = isHostedPnUser(pn) === true;
            validatedPairs.push({ pnUser: pnDecoded.user, lidUser: lidDecoded.user, hosted });
        }
        if (validatedPairs.length === 0)
            return;
        const cacheMissSet = new Set();
        const existingMappings = new Map();
        for (const { pnUser, hosted } of validatedPairs) {
            const mappingKey = pnMappingKey(pnUser, hosted);
            const cached = this.mappingCache.get(pnCacheKey(pnUser, hosted));
            if (cached) {
                existingMappings.set(mappingKey, cached);
            }
            else {
                cacheMissSet.add(mappingKey);
            }
        }
        if (cacheMissSet.size > 0) {
            const cacheMisses = [...cacheMissSet];
            this.logger.trace(`Batch fetching ${cacheMisses.length} LID mappings from database`);
            const stored = await this.keys.get('lid-mapping', cacheMisses);
            for (const mappingKey of cacheMisses) {
                const existingLidUser = stored[mappingKey];
                if (existingLidUser) {
                    existingMappings.set(mappingKey, existingLidUser);
                    const pair = validatedPairs.find(({ pnUser, hosted }) => pnMappingKey(pnUser, hosted) === mappingKey);
                    this.mappingCache.set(pnCacheKey(pair.pnUser, pair.hosted), existingLidUser);
                    this.mappingCache.set(lidCacheKey(existingLidUser, pair.hosted), pair.pnUser);
                }
            }
        }
        const pairMap = {};
        for (const { pnUser, lidUser, hosted } of validatedPairs) {
            const mappingKey = pnMappingKey(pnUser, hosted);
            const existingLidUser = existingMappings.get(mappingKey);
            if (existingLidUser === lidUser) {
                this.logger.debug({ pnUser, lidUser }, 'LID mapping already exists, skipping');
                continue;
            }
            pairMap[mappingKey] = { pnUser, lidUser, hosted };
        }
        if (Object.keys(pairMap).length === 0)
            return;
        this.logger.trace({ pairMap }, `Storing ${Object.keys(pairMap).length} pn mappings`);
        const batchData = {};
        for (const { pnUser, lidUser, hosted } of Object.values(pairMap)) {
            batchData[pnMappingKey(pnUser, hosted)] = lidUser;
            batchData[lidReverseMappingKey(lidUser, hosted)] = pnUser;
        }
        await this.keys.transaction(async () => {
            await this.keys.set({ 'lid-mapping': batchData });
        }, 'lid-mapping');
        // Update cache after successful DB write
        for (const { pnUser, lidUser, hosted } of Object.values(pairMap)) {
            this.mappingCache.set(pnCacheKey(pnUser, hosted), lidUser);
            this.mappingCache.set(lidCacheKey(lidUser, hosted), pnUser);
        }
    }
    // Baileys-Neo (NABIL), upstream #2904/#3067: `{ useUSync: false }` answers from the store and
    // cache only, without asking the server for an unknown mapping
    async getLIDForPN(pn, options) {
        return (await this.getLIDsForPNs([pn], options))?.[0]?.lid || null;
    }
    async getLIDsForPNs(pns, options) {
        if (pns.length === 0)
            return null;
        const sortedPns = [...new Set(pns)].sort();
        const cacheKey = `${options?.useUSync === false ? 'local:' : 'lookup:'}${sortedPns.join(',')}`;
        const inflight = this.inflightLIDLookups.get(cacheKey);
        if (inflight) {
            this.logger.trace(`Coalescing getLIDsForPNs request for ${sortedPns.length} PNs`);
            return inflight;
        }
        const promise = this._getLIDsForPNsImpl(pns, options?.useUSync !== false);
        this.inflightLIDLookups.set(cacheKey, promise);
        try {
            return await promise;
        }
        finally {
            this.inflightLIDLookups.delete(cacheKey);
        }
    }
    async _getLIDsForPNsImpl(pns, useUSync = true) {
        const usyncFetch = {};
        const successfulPairs = {};
        const pending = [];
        const addResolvedPair = (pn, decoded, lidUser) => {
            const normalizedLidUser = lidUser.toString();
            if (!normalizedLidUser) {
                this.logger.warn(`Invalid or empty LID user for PN ${pn}: lidUser = "${lidUser}"`);
                return false;
            }
            // Push the PN device ID to the LID to maintain device separation
            const pnDevice = decoded.device !== undefined ? decoded.device : 0;
            const deviceSpecificLid = encodeMappingJid(normalizedLidUser, decoded.server === 'hosted' ? 'hosted.lid' : 'lid', pnDevice);
            this.logger.trace(`getLIDForPN: ${pn} → ${deviceSpecificLid} (user mapping with device ${pnDevice})`);
            successfulPairs[pn] = { lid: deviceSpecificLid, pn };
            return true;
        };
        for (const pn of pns) {
            if (!isValidMappingJid(pn) || (!isPnUser(pn) && !isHostedPnUser(pn)))
                continue;
            const decoded = jidDecode(pn);
            if (!decoded)
                continue;
            const pnUser = decoded.user;
            const hosted = decoded.server === 'hosted';
            const cached = this.mappingCache.get(pnCacheKey(pnUser, hosted));
            if (cached && typeof cached === 'string') {
                if (!addResolvedPair(pn, decoded, cached)) {
                    this.logger.warn(`Invalid entry for ${pn} (pair not resolved)`);
                    continue;
                }
                continue;
            }
            pending.push({ pn, pnUser, decoded, hosted });
        }
        if (pending.length) {
            const pnUsers = [...new Set(pending.map(item => pnMappingKey(item.pnUser, item.hosted)))];
            const stored = await this.keys.get('lid-mapping', pnUsers);
            for (const { pnUser, hosted } of pending) {
                const lidUser = stored[pnMappingKey(pnUser, hosted)];
                if (lidUser && typeof lidUser === 'string') {
                    this.mappingCache.set(pnCacheKey(pnUser, hosted), lidUser);
                    this.mappingCache.set(lidCacheKey(lidUser, hosted), pnUser);
                }
            }
            for (const { pn, pnUser, decoded, hosted } of pending) {
                const cached = this.mappingCache.get(pnCacheKey(pnUser, hosted));
                if (cached && typeof cached === 'string') {
                    if (!addResolvedPair(pn, decoded, cached)) {
                        this.logger.warn(`Invalid entry for ${pn} (pair not resolved)`);
                        continue;
                    }
                }
                else {
                    this.logger.trace(`No LID mapping found for PN user ${pnUser}; batch getting from USync`);
                    const device = decoded.device || 0;
                    let normalizedPn = jidNormalizedUser(pn);
                    if (isHostedPnUser(normalizedPn)) {
                        normalizedPn = `${pnUser}@s.whatsapp.net`;
                    }
                    const fetchEntry = { device, server: decoded.server };
                    if (!usyncFetch[normalizedPn]) {
                        usyncFetch[normalizedPn] = [fetchEntry];
                    }
                    else {
                        usyncFetch[normalizedPn]?.push(fetchEntry);
                    }
                }
            }
        }
        if (useUSync && Object.keys(usyncFetch).length > 0) {
            const result = await this.pnToLIDFunc?.(Object.keys(usyncFetch)); // this function already adds LIDs to mapping
            if (result && result.length > 0) {
                await this.storeLIDPNMappings(result);
                const hostedPairs = [];
                for (const pair of result) {
                    const pnDecoded = jidDecode(pair.pn);
                    const pnUser = pnDecoded?.user;
                    if (!pnUser)
                        continue;
                    const lidUser = jidDecode(pair.lid)?.user;
                    if (!lidUser)
                        continue;
                    const fetchEntries = usyncFetch[jidNormalizedUser(pair.pn)] || usyncFetch[pair.pn] || [];
                    for (const { device, server } of fetchEntries) {
                        const hosted = server === 'hosted';
                        const deviceSpecificLid = encodeMappingJid(lidUser, hosted ? 'hosted.lid' : 'lid', device);
                        this.logger.trace(`getLIDForPN: USYNC success for ${pair.pn} → ${deviceSpecificLid} (user mapping with device ${device})`);
                        const deviceSpecificPn = encodeMappingJid(pnUser, hosted ? 'hosted' : 's.whatsapp.net', device);
                        successfulPairs[deviceSpecificPn] = { lid: deviceSpecificLid, pn: deviceSpecificPn };
                        if (hosted) {
                            hostedPairs.push({ pn: `${pnUser}@hosted`, lid: `${lidUser}@hosted.lid` });
                        }
                    }
                }
                if (hostedPairs.length > 0) {
                    await this.storeLIDPNMappings(hostedPairs);
                }
            }
            else {
                this.logger.warn('USync fetch yielded no results for pending PNs');
            }
        }
        return Object.values(successfulPairs).length > 0 ? Object.values(successfulPairs) : null;
    }
    async getPNForLID(lid) {
        return (await this.getPNsForLIDs([lid]))?.[0]?.pn || null;
    }
    async getPNsForLIDs(lids) {
        if (lids.length === 0)
            return null;
        const sortedLids = [...new Set(lids)].sort();
        const cacheKey = sortedLids.join(',');
        const inflight = this.inflightPNLookups.get(cacheKey);
        if (inflight) {
            this.logger.trace(`Coalescing getPNsForLIDs request for ${sortedLids.length} LIDs`);
            return inflight;
        }
        const promise = this._getPNsForLIDsImpl(lids);
        this.inflightPNLookups.set(cacheKey, promise);
        try {
            return await promise;
        }
        finally {
            this.inflightPNLookups.delete(cacheKey);
        }
    }
    async _getPNsForLIDsImpl(lids) {
        const successfulPairs = {};
        const pending = [];
        const addResolvedPair = (lid, decoded, pnUser) => {
            if (!pnUser || typeof pnUser !== 'string') {
                return false;
            }
            const lidDevice = decoded.device !== undefined ? decoded.device : 0;
            const hosted = decoded.domainType === WAJIDDomains.HOSTED_LID;
            const pnJid = encodeMappingJid(pnUser, hosted ? 'hosted' : 's.whatsapp.net', lidDevice);
            this.logger.trace(`Found reverse mapping: ${lid} → ${pnJid}`);
            successfulPairs[lid] = { lid, pn: pnJid };
            return true;
        };
        for (const lid of lids) {
            if (!isValidMappingJid(lid) || (!isLidUser(lid) && !isHostedLidUser(lid)))
                continue;
            const decoded = jidDecode(lid);
            if (!decoded)
                continue;
            const lidUser = decoded.user;
            const hosted = decoded.domainType === WAJIDDomains.HOSTED_LID;
            const cached = this.mappingCache.get(lidCacheKey(lidUser, hosted));
            if (cached && typeof cached === 'string') {
                addResolvedPair(lid, decoded, cached);
                continue;
            }
            pending.push({ lid, lidUser, decoded, hosted });
        }
        if (pending.length) {
            const reverseKeys = [...new Set(pending.map(item => lidReverseMappingKey(item.lidUser, item.hosted)))];
            const stored = await this.keys.get('lid-mapping', reverseKeys);
            for (const { lid, lidUser, decoded, hosted } of pending) {
                let pnUser = this.mappingCache.get(lidCacheKey(lidUser, hosted));
                if (!pnUser || typeof pnUser !== 'string') {
                    pnUser = stored[lidReverseMappingKey(lidUser, hosted)];
                    if (pnUser && typeof pnUser === 'string') {
                        this.mappingCache.set(lidCacheKey(lidUser, hosted), pnUser);
                        this.mappingCache.set(pnCacheKey(pnUser, hosted), lidUser);
                    }
                }
                if (pnUser && typeof pnUser === 'string') {
                    addResolvedPair(lid, decoded, pnUser);
                }
                else {
                    this.logger.trace(`No reverse mapping found for LID user: ${lidUser}`);
                }
            }
        }
        return Object.values(successfulPairs).length ? Object.values(successfulPairs) : null;
    }
    /**
     * Close the cache and release resources
     */
    close() {
        this.mappingCache.clear();
    }
}
