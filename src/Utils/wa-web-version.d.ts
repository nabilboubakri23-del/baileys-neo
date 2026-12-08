// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
export declare function requestWaWebVersion(options?: RequestInit): Promise<{
    response: Response;
    version?: [number, number, number];
}>;
