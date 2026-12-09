// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { Rift } from '../../Rift/index.js';
import { decrypt, encrypt } from './legacy-crypto.js';
import { SenderKeyMessage } from './sender-key-message.js';
import { SenderKeyName } from './sender-key-name.js';
import { SenderKeyRecord } from './sender-key-record.js';
import { SenderKeyState } from './sender-key-state.js';
export class GroupCipher {
    constructor(senderKeyStore, senderKeyName) {
        this.senderKeyStore = senderKeyStore;
        this.senderKeyName = senderKeyName;
    }
    async encrypt(paddedPlaintext) {
        const record = await this.senderKeyStore.loadSenderKey(this.senderKeyName);
        if (!record) {
            throw new Rift('SIGNAL_SESSION_MISSING', 'No SenderKeyRecord found for encryption', { operation: 'signalRepository.encryptGroupMessage' });
        }
        const senderKeyState = record.getSenderKeyState();
        if (!senderKeyState) {
            throw new Rift('SIGNAL_SESSION_MISSING', 'No session to encrypt message', { operation: 'signalRepository.encryptGroupMessage' });
        }
        const iteration = senderKeyState.getSenderChainKey().getIteration();
        const senderKey = this.getSenderKey(senderKeyState, iteration === 0 ? 0 : iteration + 1);
        const ciphertext = await this.getCipherText(senderKey.getIv(), senderKey.getCipherKey(), paddedPlaintext);
        const senderKeyMessage = new SenderKeyMessage(senderKeyState.getKeyId(), senderKey.getIteration(), ciphertext, senderKeyState.getSigningKeyPrivate());
        await this.senderKeyStore.storeSenderKey(this.senderKeyName, record);
        return senderKeyMessage.serialize();
    }
    async decrypt(senderKeyMessageBytes) {
        const record = await this.senderKeyStore.loadSenderKey(this.senderKeyName);
        if (!record) {
            throw new Rift('SIGNAL_SESSION_MISSING', 'No SenderKeyRecord found for decryption', { operation: 'signalRepository.decryptGroupMessage' });
        }
        const senderKeyMessage = new SenderKeyMessage(null, null, null, null, senderKeyMessageBytes);
        const senderKeyState = record.getSenderKeyState(senderKeyMessage.getKeyId());
        if (!senderKeyState) {
            throw new Rift('SIGNAL_SESSION_MISSING', 'No session found to decrypt message', { operation: 'signalRepository.decryptGroupMessage' });
        }
        senderKeyMessage.verifySignature(senderKeyState.getSigningKeyPublic());
        const senderKey = this.getSenderKey(senderKeyState, senderKeyMessage.getIteration());
        const plaintext = await this.getPlainText(senderKey.getIv(), senderKey.getCipherKey(), senderKeyMessage.getCipherText());
        await this.senderKeyStore.storeSenderKey(this.senderKeyName, record);
        return plaintext;
    }
    getSenderKey(senderKeyState, iteration) {
        let senderChainKey = senderKeyState.getSenderChainKey();
        if (senderChainKey.getIteration() > iteration) {
            if (senderKeyState.hasSenderMessageKey(iteration)) {
                const messageKey = senderKeyState.removeSenderMessageKey(iteration);
                if (!messageKey) {
                    throw new Rift('SIGNAL_SESSION_MISSING', 'No sender message key found for iteration', { operation: 'signalRepository.decryptGroupMessage' });
                }
                return messageKey;
            }
            throw new Rift('SIGNAL_INVALID_MESSAGE', `Received message with old counter: ${senderChainKey.getIteration()}, ${iteration}`, { operation: 'signalRepository.decryptGroupMessage' });
        }
        if (iteration - senderChainKey.getIteration() > 2000) {
            throw new Rift('SIGNAL_INVALID_MESSAGE', 'Over 2000 messages into the future!', { operation: 'signalRepository.decryptGroupMessage' });
        }
        while (senderChainKey.getIteration() < iteration) {
            senderKeyState.addSenderMessageKey(senderChainKey.getSenderMessageKey());
            senderChainKey = senderChainKey.getNext();
        }
        senderKeyState.setSenderChainKey(senderChainKey.getNext());
        return senderChainKey.getSenderMessageKey();
    }
    async getPlainText(iv, key, ciphertext) {
        try {
            return decrypt(key, ciphertext, iv);
        }
        catch (e) {
            throw new Rift('SIGNAL_INVALID_MESSAGE', 'InvalidMessageException', { operation: 'signalRepository.decryptGroupMessage' });
        }
    }
    async getCipherText(iv, key, plaintext) {
        try {
            return encrypt(key, plaintext, iv);
        }
        catch (e) {
            throw new Rift('SIGNAL_INVALID_MESSAGE', 'InvalidMessageException', { operation: 'signalRepository.encryptGroupMessage' });
        }
    }
}
