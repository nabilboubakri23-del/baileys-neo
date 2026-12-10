// Noise certificate-chain regression coverage for Baileys-Neo (NABIL (NEO)).
import { ensureCrypto } from '../src/index.js'
import assert from 'node:assert/strict'
import { proto, verifyNoiseCertificateChain, Curve } from '../src/index.js'

await ensureCrypto()


const root = Curve.generateKeyPair()
const intermediate = Curve.generateKeyPair()
const server = Curve.generateKeyPair()
const attacker = Curve.generateKeyPair()

const encodeDetails = (serial, issuerSerial, key) => proto.CertChain.NoiseCertificate.Details.encode({
	serial,
	issuerSerial,
	key
}).finish()

const signedCertificate = (details, signer) => ({
	details,
	signature: Curve.sign(signer.private, details)
})

const intermediateDetails = encodeDetails(11, 7, intermediate.public)
const leafDetails = encodeDetails(12, 11, server.public)
const chain = () => proto.CertChain.encode({
	intermediate: signedCertificate(intermediateDetails, root),
	leaf: signedCertificate(leafDetails, intermediate)
}).finish()

const certificateRoot = { publicKey: root.public, serial: 7 }

verifyNoiseCertificateChain(chain(), server.public, certificateRoot)
console.log('ok valid Noise chain is accepted')

const invalidSignature = chain()
const decodedInvalidSignature = proto.CertChain.decode(invalidSignature)
decodedInvalidSignature.leaf.signature = Buffer.from(attacker.public)
assert.throws(
	() => verifyNoiseCertificateChain(proto.CertChain.encode(decodedInvalidSignature).finish(), server.public, certificateRoot),
	/noise certificate signature invalid/
)
console.log('ok invalid leaf signature is rejected')

assert.throws(
	() => verifyNoiseCertificateChain(chain(), attacker.public, certificateRoot),
	/noise leaf certificate key does not match the server static key/
)
console.log('ok leaf key not bound to the Noise server static key is rejected')

const wrongIssuer = proto.CertChain.encode({
	intermediate: signedCertificate(encodeDetails(11, 999, intermediate.public), root),
	leaf: signedCertificate(leafDetails, intermediate)
}).finish()
assert.throws(
	() => verifyNoiseCertificateChain(wrongIssuer, server.public, certificateRoot),
	/noise intermediate certificate was not issued by the root/
)
console.log('ok wrong root issuer is rejected')

const wrongRootSignature = proto.CertChain.encode({
	intermediate: signedCertificate(intermediateDetails, attacker),
	leaf: signedCertificate(leafDetails, intermediate)
}).finish()
assert.throws(
	() => verifyNoiseCertificateChain(wrongRootSignature, server.public, certificateRoot),
	/noise intermediate certificate signature invalid/
)
console.log('ok invalid root signature is rejected')

console.log('ALL PASS noise-certificate-security (NABIL (NEO))')
