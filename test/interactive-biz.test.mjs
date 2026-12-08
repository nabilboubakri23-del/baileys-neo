// Biz node type for outgoing interactive messages, carousels included (NABIL).
import assert from 'node:assert/strict'
import { getAdditionalNode } from '../src/WABinary/index.js'
import { getCarouselCardsWithoutMedia, getInteractiveBizType } from '../src/Utils/index.js'

const ok = (name) => console.log(`ok ${name}`)
const quickReply = { name: 'quick_reply', buttonParamsJson: '{}' }
const card = { header: { title: 'A' }, body: { text: 'a' }, nativeFlowMessage: { buttons: [quickReply] } }

// carousel, as sendMessage builds it (inside viewOnceMessage): native flow biz node
const carousel = { viewOnceMessage: { message: { interactiveMessage: { body: { text: 'x' }, carouselMessage: { cards: [card, card], messageVersion: 1 } } } } }
assert.equal(getInteractiveBizType(carousel), 'interactive')
const [biz] = getAdditionalNode(getInteractiveBizType(carousel))
const interactive = biz.content.find(node => node.tag === 'interactive')
assert.deepEqual(interactive.attrs, { type: 'native_flow', v: '1' })
assert.equal(interactive.content[0].attrs.name, 'mixed')
ok('carousel: <biz><interactive type=native_flow><native_flow name=mixed/>')

// carousel without a wrapper, and with a payment flow button on its cards
assert.equal(getInteractiveBizType({ interactiveMessage: { carouselMessage: { cards: [] } } }), 'interactive')
const payCard = { ...card, nativeFlowMessage: { buttons: [{ name: 'review_and_pay', buttonParamsJson: '{}' }] } }
assert.equal(getInteractiveBizType({ interactiveMessage: { carouselMessage: { cards: [payCard] } } }), 'order_details')
ok('carousel: unwrapped, and payment flow names')

// unchanged behaviour for the other types
assert.equal(getInteractiveBizType({ viewOnceMessage: { message: { interactiveMessage: { nativeFlowMessage: { buttons: [quickReply] } } } } }), 'interactive')
assert.equal(getInteractiveBizType({ templateMessage: { interactiveMessageTemplate: { nativeFlowMessage: { buttons: [] } } } }), 'interactive')
assert.equal(getInteractiveBizType({ listMessage: {} }), 'list')
assert.equal(getInteractiveBizType({ buttonsMessage: {} }), 'buttons')
assert.equal(getInteractiveBizType({ extendedTextMessage: { text: 'hi' } }), null)
assert.equal(getInteractiveBizType({ interactiveMessage: { nativeFlowMessage: { buttons: [{ name: 'constructor' }] } } }), 'interactive')
ok('native flow, template, list, buttons, plain text; inherited names ignored')

// cards without an image or video header (shown as an empty bubble on Android)
assert.deepEqual(getCarouselCardsWithoutMedia([
    { header: { title: 'A' } },
    { header: { imageMessage: { url: 'https://example.com/a.jpg' } } },
    { header: { videoMessage: { url: 'https://example.com/b.mp4' } } },
    {},
    null
]), [0, 3, 4])
assert.deepEqual(getCarouselCardsWithoutMedia(undefined), [])
ok('carousel cards without media are reported by index')

console.log('ALL PASS interactive-biz')
