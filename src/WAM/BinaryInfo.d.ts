// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { EventInputType } from './constants.js';
export declare class BinaryInfo {
    protocolVersion: number;
    sequence: number;
    events: EventInputType[];
    buffer: Buffer[];
    constructor(options?: Partial<BinaryInfo>);
}
