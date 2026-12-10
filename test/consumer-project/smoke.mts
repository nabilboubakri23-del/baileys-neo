// Author: NABIL (NEO). Phase 3.7 standalone consumer declaration contract.
import makeWASocket, { proto as publicProto, useMultiFileAuthState } from 'baileys-neo'
import { proto as waProto } from 'baileys-neo/WAProto'
import { proto as explicitWaProto } from 'baileys-neo/WAProto/index.js'
import * as sourceSubpath from 'baileys-neo/src/index.js'

const socketFactory: typeof makeWASocket = makeWASocket
const authStateFactory: typeof useMultiFileAuthState = useMultiFileAuthState
const rootEncoder: typeof publicProto.WebMessageInfo.encode = publicProto.WebMessageInfo.encode
const subpathDecoder: typeof waProto.WebMessageInfo.decode = waProto.WebMessageInfo.decode
const explicitSubpathDecoder: typeof explicitWaProto.WebMessageInfo.decode = explicitWaProto.WebMessageInfo.decode
const sourceFactory: typeof sourceSubpath.makeWASocket = sourceSubpath.makeWASocket

void socketFactory
void authStateFactory
void rootEncoder
void subpathDecoder
void explicitSubpathDecoder
void sourceFactory
