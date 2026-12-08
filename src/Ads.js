// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Unchanged from upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
export function createExternalAdReply(data = {}) {
  return {
    title: data.title || '',
    body: data.body || '',
    mediaType: data.mediaType ?? 1,
    thumbnailUrl: data.thumbnailUrl || '',
    mediaUrl: data.mediaUrl || '',
    thumbnail: data.thumbnail || null,
    sourceType: data.sourceType || '',
    sourceId: data.sourceId || '',
    sourceUrl: data.sourceUrl || '',
    containsAutoReply: !!data.containsAutoReply,
    renderLargerThumbnail: !!data.renderLargerThumbnail,
    showAdAttribution: data.showAdAttribution ?? true,
    ctwaClid: data.ctwaClid || '',
    ref: data.ref || '',
    clickToWhatsappCall: !!data.clickToWhatsappCall,
    adContextPreviewDismissed: !!data.adContextPreviewDismissed,
    sourceApp: data.sourceApp || '',
    automatedGreetingMessageShown: !!data.automatedGreetingMessageShown,
    greetingMessageBody: data.greetingMessageBody || '',
    ctaPayload: data.ctaPayload || '',
    disableNudge: !!data.disableNudge,
    originalImageUrl: data.originalImageUrl || '',
    automatedGreetingMessageCtaType: data.automatedGreetingMessageCtaType || '',
    wtwaAdFormat: !!data.wtwaAdFormat,
    adType: data.adType ?? 0,
    wtwaWebsiteUrl: data.wtwaWebsiteUrl || '',
    adPreviewUrl: data.adPreviewUrl || '',
    ...data
  };
}

export function createAdReply(data = {}) {
  return {
    advertiserName: data.advertiserName || '',
    mediaType: data.mediaType ?? 1,
    jpegThumbnail: data.jpegThumbnail || null,
    caption: data.caption || '',
    ...data
  };
}
