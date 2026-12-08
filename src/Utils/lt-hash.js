// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
// Baileys-Neo (NABIL): LTHash runs on node:crypto (src/Core)
import { LTHashAntiTampering } from '../Core/index.js';
/**
 * LT Hash is a summation based hash algorithm that maintains the integrity of a piece of data
 * over a series of mutations. You can add/remove mutations and it'll return a hash equal to
 * if the same series of mutations was made sequentially.
 */
export const LT_HASH_ANTI_TAMPERING = new LTHashAntiTampering();
