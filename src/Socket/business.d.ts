// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { makeMessagesRecvSocket } from './messages-recv.js';
import type { GetCatalogOptions, ProductCreate, ProductUpdate, SocketConfig, WAMediaUpload } from '../Types/index.js';
import type { UpdateBussinesProfileProps } from '../Types/Bussines.js';
import { type BinaryNode } from '../WABinary/index.js';
export declare const makeBusinessSocket: (config: SocketConfig) => ReturnType<typeof makeMessagesRecvSocket> & {
    logger: import("../Utils/logger.js").ILogger;
    getOrderDetails: (orderId: string, tokenBase64: string) => Promise<import("../index.js").OrderDetails>;
    getCatalog: ({ jid, limit, cursor }: GetCatalogOptions) => Promise<{
        products: import("../index.js").Product[];
        nextPageCursor: string | undefined;
    }>;
    getCollections: (jid?: string, limit?: number) => Promise<{
        collections: import("../index.js").CatalogCollection[];
    }>;
    productCreate: (create: ProductCreate) => Promise<import("../index.js").Product>;
    productDelete: (productIds: string[]) => Promise<{
        deleted: number;
    }>;
    productUpdate: (productId: string, update: ProductUpdate) => Promise<import("../index.js").Product>;
    updateBussinesProfile: (args: UpdateBussinesProfileProps) => Promise<BinaryNode>;
    updateCoverPhoto: (photo: WAMediaUpload) => Promise<number>;
    removeCoverPhoto: (id: string) => Promise<BinaryNode>;
};
